import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStandaloneHandler } from '../scripts/standalone-server.mjs';

test('standalone server never serves index HTML as an API response and always enables local mode', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'exile-standalone-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>App</title>');
  writeFileSync(join(dir, 'runtime-config.js'), 'globalThis.__EXILE_COMPASS_STANDALONE__ = false;');
  const server = createServer(createStandaloneHandler(dir));
  await new Promise(resolve => server.listen(0, resolve));
  try {
    const base = `http://localhost:${server.address().port}`;
    const api = await fetch(`${base}/api/builds/import`, { method: 'POST', body: '{}' });
    assert.equal(api.status, 404);
    assert.match(api.headers.get('content-type'), /application\/json/);
    assert.equal((await api.json()).error, 'API unavailable in standalone mode');
    const config = await fetch(`${base}/runtime-config.js`);
    assert.match(await config.text(), /__EXILE_COMPASS_STANDALONE__ = true/);
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
