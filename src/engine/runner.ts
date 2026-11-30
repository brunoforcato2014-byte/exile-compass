import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { importBuild } from '../builds/importer.js';
import { resolveBuildVariant } from '../builds/variants.js';
import type { CalculationRequest, CalculationResult } from '../contracts/engine.js';

export type EngineOptions = {
  docker: string;
  pobRoot: string;
  image: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxConcurrent?: number;
};

let active = 0;
const waiters: Array<() => void> = [];

async function acquire(limit: number): Promise<void> {
  if (active < limit) { active++; return; }
  await new Promise<void>(resolve => waiters.push(resolve));
  active++;
}
function release(): void { active--; waiters.shift()?.(); }

export async function runCalculation(request: CalculationRequest, options: EngineOptions): Promise<CalculationResult> {
  await acquire(options.maxConcurrent ?? 2);
  try {
    let effective = request;
    if (request.selections) {
      const build = importBuild(request.xml, 'xml');
      effective = { ...request, xml: resolveBuildVariant(build, request.selections).xml };
    }
    return await execute(effective, options);
  } finally {
    release();
  }
}

function execute(request: CalculationRequest, options: EngineOptions): Promise<CalculationResult> {
  return new Promise((resolve, reject) => {
    const container = `exile-compass-${randomUUID()}`;
    const luaPath = './?.lua;./?/init.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua';
    const args = [
      'run', '--rm', '--name', container, '-i',
      '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`,
      '-v', `${options.pobRoot}:/pob:ro`, '-v', `${process.cwd()}/src/engine:/adapter:ro`,
      '-w', '/pob/src', options.image, 'luajit', '/adapter/calculate-json.lua',
    ];
    const child = spawn(options.docker, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let bytes = 0;
    let settled = false;
    const timeoutMs = options.timeoutMs ?? 120_000;
    const maxOutput = options.maxOutputBytes ?? 5_000_000;
    const cleanup = () => {
      const rm = spawn(options.docker, ['rm', '-f', container], { stdio: 'ignore', windowsHide: true });
      rm.on('error', () => undefined);
    };
    const finish = (error?: Error, result?: CalculationResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(result!);
    };
    child.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxOutput) { child.kill('SIGKILL'); cleanup(); finish(new Error('PoB engine output exceeds size limit')); return; }
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on('error', error => finish(error));
    child.on('close', (code, signal) => {
      if (settled) return;
      if (code !== 0) { finish(new Error(`PoB engine exited ${code}${signal ? ` (${signal})` : ''}: ${stderr.trim().slice(-2000)}`)); return; }
      try { const result = JSON.parse(stdout) as CalculationResult; result.selection = request.selections; finish(undefined, result); }
      catch { finish(new Error(`PoB engine returned invalid JSON: ${stdout.slice(-500)}`)); }
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      cleanup();
      finish(new Error(`PoB engine timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdin.end(JSON.stringify(request));
  });
}

