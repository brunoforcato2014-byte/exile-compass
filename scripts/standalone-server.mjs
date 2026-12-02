import { createReadStream, existsSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.data': 'application/octet-stream', '.gz': 'application/gzip', '.ico': 'image/x-icon',
  '.png': 'image/png', '.jpeg': 'image/jpeg' };

export function createStandaloneHandler(output) {
  return (request, response) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/runtime-config.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
      response.end('globalThis.__EXILE_COMPASS_STANDALONE__ = true;\n');
      return;
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      response.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ error: 'API unavailable in standalone mode' }));
      return;
    }
    let file;
    try { file = resolve(output, '.' + decodeURIComponent(pathname)); }
    catch { response.writeHead(400).end(); return; }
    if (!file.startsWith(output + sep) && file !== output) { response.writeHead(403).end(); return; }
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (pathname.includes('.')) { response.writeHead(404).end(); return; }
      file = resolve(output, 'index.html');
    }
    response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    createReadStream(file).pipe(response);
  };
}
