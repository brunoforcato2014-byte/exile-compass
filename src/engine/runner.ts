import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import { importBuild } from '../builds/importer.js';
import { resolveBuildVariant } from '../builds/variants.js';
import type { CalculationRequest, CalculationResult, CalculationTimings } from '../contracts/engine.js';

export interface EngineExecutor {
  identity: string;
  execute(request: CalculationRequest, options: EngineOptions): Promise<CalculationResult>;
  shutdown?(): Promise<void>;
}
export interface EngineProbe {
  inspectImage(options: EngineOptions): Promise<string>;
  fingerprintSources(root: string): Promise<string>;
}
export interface DockerIO {
  command(args: string[], input?: string, onMarker?: (stage: string) => void, signal?: AbortSignal): Promise<string>;
  remove(name: string): Promise<void>;
}
export type EngineOptions = {
  docker: string; pobRoot: string; image: string; timeoutMs?: number; maxOutputBytes?: number;
  maxConcurrent?: number; mode?: 'run' | 'exec' | 'image-run' | 'image-exec'; cacheEnabled?: boolean;
  cacheMaxEntries?: number; cacheMaxBytes?: number; engineIdentity?: string; executor?: EngineExecutor;
  engineProbe?: EngineProbe; identityTtlMs?: number; dockerIO?: DockerIO; cleanupTimeoutMs?: number;
};
const adapterPath = fileURLToPath(new URL('./calculate-json.lua', import.meta.url));
const adapterDir = dirname(adapterPath);
const luaPath = './?.lua;./?/init.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua';
const cache = new Map<string, { value: CalculationResult; bytes: number }>();
const pending = new Map<string, Promise<CalculationResult>>();
let cacheBytes = 0;
const stats = { hits: 0, misses: 0, deduplicated: 0, executions: 0, cleanupFailures: 0 };
export function getEngineStats() { return { ...stats, entries: cache.size, bytes: cacheBytes }; }
export function clearCalculationCache() { invalidateEngineIdentity(); pending.clear(); stats.hits = stats.misses = stats.deduplicated = stats.executions = stats.cleanupFailures = 0; }
let identityGeneration = 0;
type ResolvedIdentity = { key: string; imageId: string; generation: number };
const identities = new Map<string, { value?: ResolvedIdentity; expiresAt: number; pending?: Promise<ResolvedIdentity> }>();
export function invalidateEngineIdentity(): void {
  identityGeneration++;
  identities.clear();
  cache.clear();
  cacheBytes = 0;
}
const clone = <T>(value: T): T => structuredClone(value);
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  return JSON.stringify(value);
}
const execFileAsync = promisify(execFile);
export async function fingerprintSources(root: string): Promise<string> {
  const digest = createHash('sha256');
  const relevant = new Set(['.lua', '.json', '.xml', '.txt', '.dat', '.csv']);
  async function walk(path: string): Promise<void> {
    const entries = await readdir(path, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await walk(child);
      else if (entry.isFile() && (relevant.has(extname(entry.name).toLowerCase()) || (/[/\\]Data[/\\]TimelessJewelData[/\\]/i.test(child) && /\.(zip|zip\.part\d+|bin)$/i.test(entry.name)))) {
        digest.update(child);
        const stream = createReadStream(child);
        for await (const chunk of stream) digest.update(chunk);
      }
    }
  }
  await walk(join(root, 'src'));
  await walk(join(root, 'runtime', 'lua'));
  return digest.digest('hex');
}
const defaultProbe: EngineProbe = {
  async inspectImage(options) {
    const { stdout } = await execFileAsync(options.docker, ['image', 'inspect', options.image, '--format', '{{.Id}}'], { encoding: 'utf8', timeout: 15_000, windowsHide: true });
    const id = stdout.trim();
    if (!id.startsWith('sha256:')) throw new Error('Docker returned an invalid image ID');
    return id;
  },
  fingerprintSources,
};
async function identity(options: EngineOptions): Promise<ResolvedIdentity> {
  if (options.engineIdentity) return { key: hash(stable([options.engineIdentity, identityGeneration])), imageId: options.image, generation: identityGeneration };
  const embedded = options.mode === 'image-run' || options.mode === 'image-exec';
  const config = stable([options.docker, options.image, embedded ? 'embedded' : options.pobRoot, embedded ? 'embedded' : adapterDir]);
  let entry = identities.get(config);
  if (entry?.value && performance.now() < entry.expiresAt) return entry.value;
  if (entry?.pending) return entry.pending;
  entry = { expiresAt: 0 };
  identities.set(config, entry);
  const generation = identityGeneration;
  const current = entry;
  current.pending = (async () => {
    const probe = options.engineProbe ?? defaultProbe;
    const imageId = await probe.inspectImage(options);
    const [sources, adapter] = embedded ? [undefined, undefined] : await Promise.all([probe.fingerprintSources(options.pobRoot), readFile(adapterPath)]);
    const value = { imageId, key: hash(stable(embedded ? [imageId, generation] : [imageId, sources, hash(adapter!), options.pobRoot, generation])), generation };
    if (generation === identityGeneration && identities.get(config) === current) {
      current.value = value;
      current.expiresAt = performance.now() + Math.max(0, options.identityTtlMs ?? 30_000);
    }
    return value;
  })().finally(() => { current.pending = undefined; });
  return current.pending;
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
function attachMetadata(result: CalculationResult, request: CalculationRequest, started: number, queueMs: number, variantMs: number, identityMs: number, cacheStatus: CalculationTimings['cache']): CalculationResult {
  const sourceTiming = cacheStatus === 'hit' ? {} : result.timings;
  return { ...clone(result), name: request.name ?? 'Exile Compass', requestedMods: request.customMods ?? '', selection: clone(request.selections), timings: { ...sourceTiming, queueMs, variantMs, identityMs, totalMs: performance.now() - started, cache: cacheStatus } };
}
export async function runCalculation(request: CalculationRequest, options: EngineOptions): Promise<CalculationResult> {
  const started = performance.now();
  let effective = request;
  let effectiveSelection: CalculationRequest['selections'];
  if (request.selections || /<PathOfBuilding(?:\s|>)/.test(request.xml.slice(0, 500))) {
    const build = importBuild(request.xml, 'xml');
    const resolved = resolveBuildVariant(build, request.selections ?? build.selection);
    effectiveSelection = resolved.selection;
    effective = { ...request, xml: resolved.xml, selections: effectiveSelection };
  }
  const variantMs = performance.now() - started;
  const executor = options.executor ?? (options.mode === 'exec' ? reusableExecutor : options.mode === 'image-run' ? imageRunExecutor : options.mode === 'image-exec' ? reusableImageExecutor : runExecutor);
  const identityStarted = performance.now();
  const motor = await identity(options);
  const identityMs = performance.now() - identityStarted;
  const key = hash(stable({ xml: effective.xml, selections: effectiveSelection ?? request.selections, combat: request.combat, customMods: request.customMods ?? '', identity: motor.key, executor: executor.identity }));
  if (options.cacheEnabled !== false) {
    const hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); stats.hits++; return attachMetadata(hit.value, request, started, 0, variantMs, identityMs, 'hit'); }
    const running = pending.get(key);
    if (running) { stats.deduplicated++; return attachMetadata(await running, request, started, 0, variantMs, identityMs, 'deduplicated'); }
  }
  stats.misses++;
  const work = (async () => {
    const queuedAt = performance.now();
    await acquire(Math.max(1, options.maxConcurrent ?? 2));
    const queueMs = performance.now() - queuedAt;
    try {
      stats.executions++;
      const result = await executor.execute({ ...effective, name: 'Exile Compass' }, { ...options, image: motor.imageId, engineIdentity: motor.key });
      result.timings = { ...result.timings, queueMs, variantMs, identityMs, totalMs: performance.now() - started };
      if (options.cacheEnabled !== false && motor.generation === identityGeneration) {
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
  try { const result = await work; return attachMetadata(result, request, started, result.timings?.queueMs ?? 0, variantMs, identityMs, 'miss'); }
  finally { if (pending.get(key) === work) pending.delete(key); }
}
function dockerCommand(options: EngineOptions, args: string[], input?: string, onMarker?: (stage: string) => void, signal?: AbortSignal): Promise<string> {
  if (options.dockerIO) return options.dockerIO.command(args, input, onMarker, signal);
  return new Promise((resolve, reject) => {
    const child = spawn(options.docker, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, signal, killSignal: 'SIGKILL' });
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
async function removeContainer(options: EngineOptions, name: string): Promise<void> {
  const timeoutMs = Math.max(1, options.cleanupTimeoutMs ?? 5_000);
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let child: ReturnType<typeof spawn> | undefined;
  const removal = options.dockerIO ? options.dockerIO.remove(name) : new Promise<void>((resolve, reject) => {
    child = spawn(options.docker, ['rm', '-f', name], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-500); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`docker rm exited ${code}: ${stderr.trim()}`)));
  });
  try {
    await Promise.race([removal, new Promise<never>((_, reject) => {
      deadline = setTimeout(() => { child?.kill('SIGKILL'); reject(new Error(`docker rm timed out after ${timeoutMs}ms`)); }, timeoutMs);
    })]);
  } finally { if (deadline) clearTimeout(deadline); }
}
async function removeRunContainer(options: EngineOptions, name: string): Promise<void> {
  for (const delay of [0, 250, 1000, 2000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    try { await removeContainer(options, name); return; }
    catch (error) {
      if (!/No such container/i.test(String(error))) throw error;
    }
  }
}
async function calculateDocker(request: CalculationRequest, options: EngineOptions, args: string[], container?: string, startupMs?: number, signal?: AbortSignal): Promise<CalculationResult> {
  const start = performance.now();
  const markers = new Map<string, number>();
  try {
    const output = await dockerCommand(options, args, JSON.stringify(request), stage => { if (!markers.has(stage)) markers.set(stage, performance.now()); }, signal);
    const result = JSON.parse(output) as CalculationResult;
    if (!result || typeof result.metrics !== 'object' || result.engine?.source !== 'path-of-building') throw new Error('PoB engine returned malformed JSON');
    const loaded = markers.get('wrapper'), build = markers.get('build'), calculated = markers.get('calculation');
    const timings: CalculationTimings = { queueMs: 0, variantMs: 0, totalMs: performance.now() - start,
      dockerStartupMs: startupMs, luaAndWrapperMs: loaded === undefined ? undefined : loaded - start,
      buildLoadMs: loaded === undefined || build === undefined ? undefined : build - loaded,
      calculationMs: build === undefined || calculated === undefined ? undefined : calculated - build,
      note: container ? 'Container startup measured separately; docker exec launch, LuaJIT and wrapper startup are combined.' : 'Docker startup, LuaJIT startup and wrapper loading are combined.' };
    return { ...result, timings };
  } catch (error) { throw error; }
}
const runExecutor: EngineExecutor = { identity: 'docker-run-v1', async execute(request, options) {
  const name = `exile-compass-${randomUUID()}`;
  const args = ['run', '--rm', '--name', name, '-i', '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`, '-v', `${options.pobRoot}:/pob:ro`, '-v', `${adapterDir}:/adapter:ro`, '-w', '/pob/src', options.image, 'luajit', '/adapter/calculate-json.lua'];
  try { return await calculateDocker(request, options, args); }
  catch (error) { try { await removeRunContainer(options, name); } catch { stats.cleanupFailures++; } throw error; }
} };
const imageRunExecutor: EngineExecutor = { identity: 'docker-image-run-v1', async execute(request, options) {
  const name = `exile-compass-${randomUUID()}`;
  const args = ['run', '--rm', '--name', name, '-i', '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`, '-w', '/pob/src', options.image, 'luajit', '/adapter/calculate-json.lua'];
  try { return await calculateDocker(request, options, args); }
  catch (error) { try { await removeRunContainer(options, name); } catch { stats.cleanupFailures++; } throw error; }
} };
type ContainerState = { name: string; identity: string; options: EngineOptions; controller: AbortController; retiring?: Promise<void> };
export function createReusableDockerExecutor(embedded = false): EngineExecutor {
  let containerState: ContainerState | undefined;
  let starting: Promise<ContainerState> | undefined;
  let stopping: Promise<void> | undefined;
  let closing = false;
  async function retire(state: ContainerState): Promise<void> {
    if (state.retiring) return state.retiring;
    if (containerState === state) containerState = undefined;
    state.controller.abort(new Error('Shared PoB container reset; concurrent calculations may fail'));
    state.retiring = (async () => {
      try { await removeContainer(state.options, state.name); }
      catch { stats.cleanupFailures++; }
    })();
    return state.retiring;
  }
  async function ensureContainer(options: EngineOptions): Promise<{ state: ContainerState; startupMs: number }> {
    if (closing) throw new Error('PoB engine is shutting down');
    const id = embedded ? `${options.docker}|${options.image}|${options.engineIdentity ?? ''}` : `${options.docker}|${options.image}|${options.pobRoot}|${adapterDir}|${options.engineIdentity ?? ''}`;
    if (containerState?.identity === id && !containerState.controller.signal.aborted) return { state: containerState, startupMs: 0 };
    if (starting) { await starting.catch(() => undefined); return ensureContainer(options); }
    const started = performance.now();
    const current = containerState;
    starting = (async () => {
      if (current) await retire(current);
      if (closing) throw new Error('PoB engine is shutting down');
      const name = `exile-compass-worker-${randomUUID()}`;
      try {
        await dockerCommand(options, ['run', '-d', '--name', name, '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`, ...(embedded ? [] : ['-v', `${options.pobRoot}:/pob:ro`, '-v', `${adapterDir}:/adapter:ro`]), '-w', '/pob/src', options.image, 'sh', '-c', 'while :; do sleep 3600; done']);
        if (closing) throw new Error('PoB engine is shutting down');
        const state: ContainerState = { name, identity: id, options, controller: new AbortController() };
        containerState = state;
        return state;
      } catch (error) {
        try { await removeContainer(options, name); } catch { stats.cleanupFailures++; }
        throw error;
      }
    })();
    const task = starting;
    try { return { state: await task, startupMs: performance.now() - started }; }
    finally { if (starting === task) starting = undefined; }
  }
  return { identity: embedded ? 'docker-image-exec-v1' : 'docker-exec-v2', async execute(request, options) {
    const { state, startupMs } = await ensureContainer(options);
    try {
      const result = await calculateDocker(request, options, ['exec', '-i', state.name, 'luajit', '/adapter/calculate-json.lua'], state.name, startupMs, state.controller.signal);
      if (state.controller.signal.aborted) throw state.controller.signal.reason;
      return result;
    } catch (error) {
      await retire(state);
      throw error;
    }
  }, shutdown() {
    if (stopping) return stopping;
    closing = true;
    stopping = (async () => {
      if (starting) await starting.catch(() => undefined);
      if (containerState) await retire(containerState);
    })();
    return stopping;
  } };
}
const reusableExecutor = createReusableDockerExecutor();
const reusableImageExecutor = createReusableDockerExecutor(true);
export async function shutdownEngine(): Promise<void> { await Promise.all([reusableExecutor.shutdown?.(), reusableImageExecutor.shutdown?.()]); }
process.once('beforeExit', () => { void shutdownEngine(); });
