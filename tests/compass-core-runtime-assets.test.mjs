import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadRuntimeAssets } from '../experimental/compass-core/runtime-assets.js';

test('generated runtime assets are verified before use', async () => {
  const bytes = new TextEncoder().encode('runtime');
  const entry = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const manifest = { runtime: Object.fromEntries(
    ['compass.mjs', 'compass.wasm', 'compass.data'].map(name => [name, entry])) };
  const load = fetcher => loadRuntimeAssets(manifest, 'http://localhost/', fetcher);
  assert.equal(Object.keys(await load(async () => new Response(bytes))).length, 3);
  await assert.rejects(load(async () => new Response('runtimf')), /SHA-256 mismatch/);
});
