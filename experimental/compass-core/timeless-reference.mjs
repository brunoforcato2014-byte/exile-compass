import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url)).replaceAll('\\', '/');
const luaPath = './?.lua;./?/init.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua';

export async function runTimelessReference(request) {
  const child = spawn('docker', ['run', '--rm', '-i', '-e', 'POB_ROOT=/pob', '-e', `LUA_PATH=${luaPath}`,
    '-v', `${root}:/compass:ro`, '-w', '/pob/src', 'exile-compass-engine:linux',
    'luajit', '/compass/timeless-reference.lua'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  child.stdin.end(JSON.stringify(request));
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  if (code !== 0) throw new Error(`Corrected LuaJIT reference exited ${code}: ${stderr.slice(-1000)}`);
  return JSON.parse(stdout);
}
