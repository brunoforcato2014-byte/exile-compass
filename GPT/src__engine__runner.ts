import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { importBuild } from '../builds/importer.js';
import { resolveBuildVariant } from '../builds/variants.js';
import type { CalculationRequest, CalculationResult, CalculationTimings } from '../contracts/engine.js';

export interface EngineExecutor {
  identity: string;
  execute(request: CalculationRequest, options: EngineOptions): Promise<CalculationResult>;
  shutdown?(): Promise<void>;
}
export type EngineOptions = {
  docker: string; pobRoot: string; image: string; timeoutMs?: number; maxOutputBytes?: number;
  maxConcurrent?: number; mode?: 'run' | 'exec'; cacheEnabled?: boolean;
  cacheMaxEntries?: number; cacheMaxBytes?: number; engineIdentity?: string; executor?: EngineExecutor;
};
const adapterPath = fileURLToPath(new URL('./calculate-json.lua', import.meta.url));
const adapterDir = dirname(adapterPath);
const luaPath = './?.lua;./?/init.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua';
const cache = new Map<string, { value: CalculationResult; bytes: number }>();
const pending = new Map<string, Promise<CalculationResult>>();
let cacheBytes = 0;
const stats = { hits: 0, misses: 0, deduplicated: 0, executions: 0 };
export function getEngineStats() { return { ...stats, entries: cache.size, bytes: cacheBytes }; }
export function clearCalculationCache() { cache.clear(); pending.clear(); cacheBytes = 0; stats.hits = stats.misses = stats.deduplicated = stats.executions = 0; }
const clone = <T>(value: T): T => structuredClone(value);
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  return JSON.stringify(value);
}
function sourceIdentity(root: string): string {
  const parts: string[] = [];
  for (const base of ['src', 'runtime/lua']) {
    const walk = (path: string) => {
      try { for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory()) walk(child);
        else if (entry.isFile()) { const s = statSync(child); parts.push(`${child}:${s.size}:${s.mtimeMs}`); }
      } } catch { parts.push(`${path}:missing`); }
    };
    walk(join(root, base));
  }
  return hash(parts.join('|'));
}
function identity(options: EngineOptions): string {
  if (options.engineIdentity) return options.engineIdentity;
  const imageId = execFileSync(options.docker, ['image', 'inspect', options.image, '--format', '{{.Id}}'], { encoding: 'utf8', timeout: 5_000, windowsHide: true }).trim();
  return hash([imageId, options.pobRoot, sourceIdentity(options.pobRoot), hash(readFileSync(adapterPath)), options.executor?.identity ?? options.mode ?? 'run'].join('|'));
}
let active = 0;
const waiters: Array<{ limit: number; resolve: () => void }> = [];
async function acquire(limit: number): Promise<void> {
  if (active < limit && waiters.length === 0) { active++; return; }
  await new Promise<void>(resolve => waiters.push({ limit, resolve }));
}
function release() {
  active--;
  const next = waiters.findIndex(waiter => active < waiter.limit);
  if (next !== -1) { active++; waiters.splice(next, 1)[0].resolve(); }
}
function attachMetadata(result: CalculationResult, request: CalculationRequest, started: number, queueMs: number, variantMs: number, cacheStatus: CalculationTimings['cache']): CalculationResult {
  const sourceTiming = cacheStatus === 'hit' ? {} : result.timings;
  return { ...clone(result), name: request.name ?? 'Exile Compass', requestedMods: request.customMods ?? '', selection: clone(request.selections), timings: { ...sourceTiming, queueMs, variantMs, totalMs: performance.now() - started, cache: cacheStatus } };
}
export async function runCalculation(request: CalculationRequest, options: EngineOptions): Promise<CalculationResult> {
  const started = performance.now();
  let effective = request;
  if (request.selections) {
    const build = importBuild(request.xml, 'xml');
    effective = { ...request, xml: resolveBuildVariant(build, request.selections).xml };
  }
  const variantMs = performance.now() - started;
  const executor = options.executor ?? (options.mode === 'exec' ? reusableExecutor : runExecutor);
  const key = hash(stable({ xml: effective.xml, selections: request.selections, combat: request.combat, customMods: request.customMods ?? '', identity: identity(options), executor: executor.identity }));
  if (options.cacheEnabled !== false) {
    const hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); stats.hits++; return attachMetadata(hit.value, request, started, 0, variantMs, 'hit'); }
    const running = pending.get(key);
    if (running) { stats.deduplicated++; return attachMetadata(await running, request, started, 0, variantMs, 'deduplicated'); }
  }
  stats.misses++;
  const work = (async () => {
    const queuedAt = performance.now();
    await acquire(Math.max(1, options.maxConcurrent ?? 2));
    const queueMs = performance.now() - queuedAt;
    try {
      stats.executions++;
      const result = await executor.execute({ ...effective, name: 'Exile Compass' }, options);
      result.timings = { ...result.timings, queueMs, variantMs, totalMs: performance.now() - started };
      if (options.cacheEnabled !== false) {
        const stored = clone(result);
        const bytes = Buffer.byteLength(JSON.stringify(stored));
        const maxBytes = options.cacheMaxBytes ?? 64 * 1024 * 1024;
        const maxEntries = options.cacheMaxEntries ?? 64;
        if (bytes <= maxBytes && maxEntries > 0) {
          cache.set(key, { value: stored, bytes }); cacheBytes += bytes;
          while (cache.size > maxEntries || cacheBytes > maxBytes) { const oldest = cache.keys().next().value!; cacheBytes -= cache.get(oldest)!.bytes; cache.delete(oldest); }
        }
      }
      return result;
    } finally { release(); }
  })();
  if (options.cacheEnabled !== false) pending.set(key, work);
  try { const result = await work; return attachMetadata(result, request, started, result.timings?.queueMs ?? 0, variantMs, 'miss'); }
  finally { if (pending.get(key) === work) pending.delete(key); }
}
function dockerCommand(options: EngineOptions, args: string[], input?: string, onMarker?: (stage: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(options.docker, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '', stderr = '', stdoutBytes = 0, stderrBytes = 0, settled = false;
    const max = options.maxOutputBytes ?? 5_000_000;
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(new Error(`PoB engine timed out after ${options.timeoutMs ?? 120_000}ms`)); }, options.timeoutMs ?? 120_000);
    const finish = (error?: Error) => { if (settled) return; settled = true; clearTimeout(timer); if (error) reject(error); else resolve(stdout); };
    child.stdout.on('data', (chunk: Buffer) => { stdoutBytes += chunk.length; if (stdoutBytes > max) { child.kill('SIGKILL'); finish(new Error('PoB engine output exceeds size limit')); } else stdout += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { stderrBytes += chunk.length; if (stderrBytes > max) { child.kill('SIGKILL'); finish(new Error('PoB engine stderr exceeds size limit')); } else { stderr += chunk.toString(); for (const match of stderr.matchAll(/EC_TIMING:(\w+)/g)) onMarker?.(match[1]); stderr = stderr.slice(-4000); } });
    child.on('error', error => finish(error));
    child.on('close', (code, signal) => { if (settled) return; if (code !== 0) finish(new Error(`PoB engine exited ${code}${signal ? ` (${signal})` : ''}: ${stderr.trim().slice(-2000)}`)); else finish(); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}
function removeContainer(options: EngineOptions, name: string): Promise<void> { return new Promise(resolve => { const child = spawn(options.docker, ['rm', '-f', name], { stdio: 'ignore', windowsHide: true }); child.on('error', () => resolve()); child.on('close', () => resolve()); }); }
async function calculateDocker(request: CalculationRequest, options: EngineOptions, args: string[], container?: string, startupMs?: number): Promise<CalculationResult> {
  const start = performance.now();
  const markers = new Map<string, number>();
  try {
    const output = await dockerCommand(options, args, JSON.stringify(request), stage => { if (!markers.has(stage)) markers.set(stage, performance.now()); });
    const result = JSON.parse(output) as CalculationResult;
    if (!result || typeof result.metrics !== 'object' || result.engine?.source !== 'path-of-building') throw new Error('PoB engine returned malformed JSON');
    const loaded = markers.get('wrapper'), build = markers.get('build'), calculated = markers.get('calculation');
    const timings: CalculationTimings = { queueMs: 0, variantMs: 0, totalMs: performance.now() - start,
      dockerStartupMs: startupMs, luaAndWrapperMs: loaded === undefined ? undefined : loaded - start,
      buildLoadMs: loaded === undefined || build === undefined ? undefined : build - loaded,
      calculationMs: build === undefined || calculated === undefined ? undefined : calculated - build,
      note: container ? 'Container startup measured separately; docker exec launch, LuaJIT and wrapper startup are combined.' : 'Docker startup, LuaJIT startup and wrapper loading are combined.' };
    return { ...result, timings };
  } catch (error) { if (container) await removeContainer(options, container); throw error; }
}
const runExecutor: EngineExecutor = { identity: 'docker-run-v1', async execute(request, options) {
  const name = `exile-compass-${randomUUID()}`;
  const args = ['run', '--rm', '--name', name, '-i', '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`, '-v', `${options.pobRoot}:/pob:ro`, '-v', `${adapterDir}:/adapter:ro`, '-w', '/pob/src', options.image, 'luajit', '/adapter/calculate-json.lua'];
  try { return await calculateDocker(request, options, args); }
  catch (error) { await removeContainer(options, name); throw error; }
} };
let containerState: { name: string; identity: string; options: EngineOptions } | undefined;
let starting: Promise<{ name: string; identity: string; options: EngineOptions }> | undefined;
async function ensureContainer(options: EngineOptions) {
  const id = `${options.docker}|${options.image}|${options.pobRoot}|${adapterDir}`;
  if (containerState?.identity === id) return { state: containerState, startupMs: 0 };
  if (!starting) starting = (async () => {
    if (containerState) { await removeContainer(containerState.options, containerState.name); containerState = undefined; }
    const name = `exile-compass-worker-${randomUUID()}`;
    try {
      await dockerCommand(options, ['run', '-d', '--name', name, '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`, '-v', `${options.pobRoot}:/pob:ro`, '-v', `${adapterDir}:/adapter:ro`, '-w', '/pob/src', options.image, 'sh', '-c', 'while :; do sleep 3600; done']);
      containerState = { name, identity: id, options }; return containerState;
    } catch (error) { await removeContainer(options, name); throw error; }
  })().finally(() => { starting = undefined; });
  const start = performance.now();
  return { state: await starting, startupMs: performance.now() - start };
}
const reusableExecutor: EngineExecutor = { identity: 'docker-exec-v1', async execute(request, options) {
  const { state, startupMs } = await ensureContainer(options);
  try { return await calculateDocker(request, options, ['exec', '-i', state.name, 'luajit', '/adapter/calculate-json.lua'], state.name, startupMs); }
  catch (error) { if (containerState?.name === state.name) containerState = undefined; throw error; }
}, async shutdown() { if (containerState) { await removeContainer(containerState.options, containerState.name); containerState = undefined; } } };
export async function shutdownEngine(): Promise<void> { await reusableExecutor.shutdown?.(); }
process.once('beforeExit', () => { void shutdownEngine(); });
