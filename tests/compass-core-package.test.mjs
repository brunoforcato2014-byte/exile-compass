import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { openPackageStore, packagesForXml } from '../experimental/compass-core/package-loader.js';

function archive(name, content) {
  const data = Buffer.from(content);
  const header = Buffer.alloc(512);
  header.write(name);
  header.write(data.length.toString(8).padStart(11, '0') + '\0', 124);
  const padding = Buffer.alloc((512 - data.length % 512) % 512);
  return gzipSync(Buffer.concat([header, data, padding, Buffer.alloc(1024)]));
}

test('package cache verifies integrity, repairs corruption and invalidates versions', async () => {
  const bytes = archive('src/Data/example.lua', 'return 42');
  const manifest = { version: 'one', packages: { game: { path: 'game.tar.gz', sha256: createHash('sha256').update(bytes).digest('hex') } } };
  const buckets = new Map();
  const oldCaches = globalThis.caches;
  globalThis.caches = {
    async keys() { return [...buckets.keys()]; },
    async delete(name) { return buckets.delete(name); },
    async open(name) {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const bucket = buckets.get(name);
      return { async match(url) { return bucket.get(url)?.clone(); },
        async put(url, response) { bucket.set(url, response.clone()); },
        async delete(url) { return bucket.delete(url); } };
    },
  };
  let downloads = 0;
  const fetcher = async () => { downloads++; return new Response(bytes); };
  const files = new Map();
  const runtime = { FS: { mkdirTree() {}, writeFile(path, data) { files.set(path, Buffer.from(data).toString()); } } };
  try {
    const first = await openPackageStore(manifest, 'http://localhost/', fetcher);
    assert.equal((await first.load(runtime, 'game')).fromCache, false);
    assert.equal(files.get('/pob/src/Data/example.lua'), 'return 42');
    const second = await openPackageStore(manifest, 'http://localhost/', fetcher);
    assert.equal((await second.load(runtime, 'game')).fromCache, true);
    assert.equal(downloads, 1);
    buckets.get('compass-core-vone').set('http://localhost/game.tar.gz', new Response('corrupted'));
    const third = await openPackageStore(manifest, 'http://localhost/', fetcher);
    assert.equal((await third.load(runtime, 'game')).fromCache, false);
    assert.equal(downloads, 2);
    await openPackageStore({ ...manifest, version: 'two' }, 'http://localhost/', fetcher);
    assert.equal(buckets.has('compass-core-vone'), false);
  } finally { globalThis.caches = oldCaches; }
});

test('XML package selection includes all referenced tree versions and Timeless families', () => {
  const selected = packagesForXml('<Spec treeVersion="3_29"/><Spec treeVersion="3_30"/>Lethal Pride', {});
  assert.deepEqual(selected.sort(), ['timeless-LethalPride', 'tree-3_29', 'tree-3_30']);
});

test('quota failure still permits calculation and cache clear is available', async () => {
  const bytes = archive('src/Data/example.lua', 'return 7');
  const manifest = { version: 'quota', packages: { game: { path: 'game.tar.gz', sha256: createHash('sha256').update(bytes).digest('hex') } } };
  const original = globalThis.caches;
  let cleared = false;
  globalThis.caches = {
    async keys() { return []; },
    async delete() { cleared = true; return true; },
    async open() { return { async match() {}, async put() { throw new Error('QuotaExceededError'); } }; },
  };
  try {
    const store = await openPackageStore(manifest, 'http://localhost/', async () => new Response(bytes));
    const files = [];
    await store.load({ FS: { mkdirTree() {}, writeFile(path) { files.push(path); } } }, 'game');
    assert.deepEqual(files, ['/pob/src/Data/example.lua']);
    assert.equal(await store.clearCache(), true);
    assert.equal(cleared, true);
  } finally { globalThis.caches = original; }
});
