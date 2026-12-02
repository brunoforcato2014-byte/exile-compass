import { readDownload } from './runtime-assets.js';

const prefix = 'compass-core-v';

export async function openPackageStore(manifest, base, fetcher = fetch, progress = () => {}) {
  const cacheName = `${prefix}${manifest.version}`;
  let cache;
  try {
    cache = await caches.open(cacheName);
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
  } catch { cache = undefined; }
  const loaded = new Set();

  async function download(id) {
    const entry = manifest.packages[id];
    if (!entry) throw new Error(`PoB package unavailable: ${id}`);
    const url = new URL(entry.path, base).href;
    let response = await cache?.match(url);
    let fromCache = Boolean(response);
    let bytes;
    if (response) {
      bytes = new Uint8Array(await response.arrayBuffer());
      if (await sha256(bytes) !== entry.sha256) {
        await cache.delete(url);
        response = undefined;
        fromCache = false;
      }
    }
    if (!response) {
      response = await fetcher(url);
      if (!response.ok) throw new Error(`Package ${id}: HTTP ${response.status}`);
      bytes = await readDownload(response, (loaded, total) => progress(id, loaded, total));
      if (await sha256(bytes) !== entry.sha256) throw new Error(`Package ${id}: SHA-256 mismatch`);
      try { await cache?.put(url, new Response(bytes)); } catch { /* quota: use downloaded copy */ }
    }
    return { bytes, fromCache };
  }

  async function load(runtime, id) {
    if (loaded.has(id)) return { id, reused: true, bytes: 0 };
    const { bytes, fromCache } = await download(id);
    const count = await extractTarGzip(bytes, runtime.FS);
    loaded.add(id);
    return { id, reused: false, fromCache, bytes: bytes.byteLength, files: count };
  }

  async function clearCache() {
    if (typeof caches === 'undefined') return false;
    return caches.delete(cacheName);
  }

  return { load, clearCache, loaded };
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
}

async function extractTarGzip(bytes, fs) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let current = new Uint8Array();
  let offset = 0;
  async function take(size) {
    const output = new Uint8Array(size);
    let filled = 0;
    while (filled < size) {
      if (offset === current.length) {
        const next = await reader.read();
        if (next.done) throw new Error('Truncated PoB archive');
        current = next.value;
        offset = 0;
      }
      const count = Math.min(size - filled, current.length - offset);
      output.set(current.subarray(offset, offset + count), filled);
      offset += count;
      filled += count;
    }
    return output;
  }
  const decoder = new TextDecoder();
  let files = 0;
  while (true) {
    const header = await take(512);
    if (header.every(byte => byte === 0)) break;
    const name = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '');
    const size = parseInt(decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim(), 8);
    if (!Number.isSafeInteger(size) || !name.startsWith('src/') && !name.startsWith('runtime/')) throw new Error('Invalid PoB archive entry');
    if (name.split('/').includes('..')) throw new Error('Unsafe PoB archive path');
    const path = `/pob/${name}`;
    fs.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    fs.writeFile(path, await take(size));
    files++;
    const padding = (512 - size % 512) % 512;
    if (padding) await take(padding);
  }
  return files;
}

export function packagesForXml(xml, manifest) {
  const ids = new Set();
  for (const match of xml.matchAll(/treeVersion="([0-9]+_[0-9]+(?:_ruthless)?)"/g)) ids.add(`tree-${match[1]}`);
  const names = {
    'Lethal Pride': 'LethalPride', 'Brutal Restraint': 'BrutalRestraint',
    'Glorious Vanity': 'GloriousVanity', 'Elegant Hubris': 'ElegantHubris',
    'Militant Faith': 'MilitantFaith', 'Heroic Tragedy': 'HeroicTragedy',
    Amanamu: 'AbyssAmanamu', Kurgal: 'AbyssKurgal', Tecrod: 'AbyssTecrod',
    Ulaman: 'AbyssUlaman', Zorath: 'AbyssZorath',
  };
  for (const [display, family] of Object.entries(names)) {
    if (xml.includes(display)) ids.add(`timeless-${family}`);
  }
  if (/Timeless Jewel/i.test(xml) && ![...ids].some(id => id.startsWith('timeless-'))) {
    for (const id of Object.keys(manifest.packages)) if (id.startsWith('timeless-')) ids.add(id);
  }
  return [...ids];
}
