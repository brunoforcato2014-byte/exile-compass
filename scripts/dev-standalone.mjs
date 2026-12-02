import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { requireCompassRelease } from '../frontend/scripts/release.mjs';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'frontend/dist/frontend/browser');
let release;
try { release = requireCompassRelease(); }
catch (cause) { console.error(cause.message); process.exit(1); }
const { version, fileCount } = release;
console.log(`Compass Core release ${version} available (${fileCount} artifacts).`);
const build = spawnSync('npm', ['run', 'build:standalone', '--prefix', resolve(root, 'frontend')], {
  cwd: root, stdio: 'inherit', shell: process.platform === 'win32',
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status || 1);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.data': 'application/octet-stream', '.gz': 'application/gzip', '.ico': 'image/x-icon' };
const port = Number(process.env.STANDALONE_PORT || 4202);
createServer((request, response) => {
  const pathname = new URL(request.url || '/', 'http://localhost').pathname;
  let file = resolve(output, '.' + decodeURIComponent(pathname));
  if (!file.startsWith(output + sep) && file !== output) { response.writeHead(403).end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (pathname.includes('.')) { response.writeHead(404).end(); return; }
    file = resolve(output, 'index.html');
  }
  response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(response);
}).listen(port, () => console.log(`Standalone Angular ready at http://localhost:${port}/ (no API or Docker).`));
