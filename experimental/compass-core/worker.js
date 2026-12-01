import { openPackageStore, packagesForXml } from './package-loader.js';
import { loadRuntimeAssets } from './runtime-assets.js';

let runtime;
let ready = false;
let manifest;
let store;
let distributionBase;
let queue = Promise.resolve();
const defaultBase = '/compass-core-build/dist/';

function progress(id, phase, details = {}) {
  self.postMessage({ id, type: 'progress', phase, ...details });
}

async function locateDistribution(assetBase) {
  const root = new URL(assetBase || defaultBase, self.location.href);
  if (!root.pathname.endsWith('/')) root.pathname += '/';
  if (!assetBase || root.pathname.endsWith('/dist/')) return { base: root, expectedVersion: undefined };
  const pointer = await fetch(new URL('latest.json', root), { cache: 'no-store' });
  if (!pointer.ok) throw new Error(`Compass Core pointer HTTP ${pointer.status}`);
  const { version } = await pointer.json();
  if (!/^[a-f0-9]{20}$/.test(version)) throw new Error('Invalid Compass Core release version');
  return { base: new URL(`${version}/`, root), expectedVersion: version };
}

async function initialize(id, assetBase) {
  if (ready) return { ready: true, reused: true, distributionVersion: manifest.version };
  const started = performance.now();
  const bootstrapPackages = [];
  if (!runtime) {
    try {
      progress(id, 'downloading-runtime');
      const release = await locateDistribution(assetBase);
      distributionBase = release.base;
      const response = await fetch(new URL('manifest.json', distributionBase), { cache: 'no-store' });
      if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
      manifest = await response.json();
      if (manifest.schema !== 1 || !manifest.version ||
          release.expectedVersion && manifest.version !== release.expectedVersion) throw new Error('Invalid PoB manifest version');
      const assets = await loadRuntimeAssets(manifest, distributionBase, fetch,
        (name, loadedBytes, totalBytes) => progress(id, 'downloading-runtime', { asset: name, loadedBytes, totalBytes }));
      const moduleUrl = URL.createObjectURL(new Blob([assets['compass.mjs']], { type: 'text/javascript' }));
      let createRuntime;
      try { ({ default: createRuntime } = await import(moduleUrl)); }
      finally { URL.revokeObjectURL(moduleUrl); }
      let wasmBytes = assets['compass.wasm'];
      let dataBuffer = assets['compass.data'].buffer;
      runtime = await createRuntime({
        locateFile: name => new URL(name, distributionBase).href,
        getPreloadedPackage: () => dataBuffer,
        instantiateWasm: (imports, success) =>
          WebAssembly.instantiate(wasmBytes, imports).then(({ instance }) => success(instance)),
      });
      wasmBytes = undefined;
      dataBuffer = undefined;
      store = await openPackageStore(manifest, distributionBase, fetch,
        (name, loadedBytes, totalBytes) => progress(id, 'loading-game-data', { asset: name, loadedBytes, totalBytes }));
      progress(id, 'loading-game-data');
      bootstrapPackages.push(await store.load(runtime, 'game'));
      bootstrapPackages.push(await store.load(runtime, `tree-${manifest.defaultTree}`));
    } catch (error) {
      runtime?._compass_dispose();
      runtime = undefined;
      store = undefined;
      manifest = undefined;
      distributionBase = undefined;
      throw error;
    }
  }
  progress(id, 'initializing-engine');
  const status = runtime._compass_initialize();
  if (status !== 0) {
    const detail = runtime.cwrap('compass_last_error', 'string', [])();
    runtime._compass_dispose();
    runtime = undefined;
    store = undefined;
    throw new Error(`PoB initialization failed (${status}): ${detail}`);
  }
  ready = true;
  runtime.calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
  progress(id, 'ready');
  return { ready: true, reused: false, distributionVersion: manifest.version,
    initializeMs: performance.now() - started, bootstrapPackages,
    wasmMemoryBytes: runtime._compass_memory_bytes?.() ?? null,
    luaMemoryBytes: runtime._compass_lua_memory_bytes?.() ?? null };
}

async function handle(message) {
  if (message.type === 'initialize') return initialize(message.id, message.assetBase);
  if (message.type === 'calculate') {
    const initialization = await initialize(message.id, message.assetBase);
    const packages = [];
    for (const packageId of packagesForXml(message.request.xml, manifest)) {
      progress(message.id, 'loading-game-data');
      packages.push(await store.load(runtime, packageId));
    }
    progress(message.id, 'calculating');
    const started = performance.now();
    const result = JSON.parse(runtime.calculate(JSON.stringify(message.request)));
    if (result.error) { ready = false; throw new Error(result.error); }
    return { result, ...initialization, packages, calculateMs: performance.now() - started,
      wasmMemoryBytes: runtime._compass_memory_bytes?.() ?? null,
      luaMemoryBytes: runtime._compass_lua_memory_bytes?.() ?? null };
  }
  if (message.type === 'dispose') {
    runtime?._compass_dispose();
    runtime = undefined;
    ready = false;
    store = undefined;
    manifest = undefined;
    return { disposed: true };
  }
  if (message.type === 'clearCache') {
    if (store) return { cleared: await store.clearCache() };
    const release = await locateDistribution(message.assetBase);
    const response = await fetch(new URL('manifest.json', release.base), { cache: 'no-store' });
    if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
    const current = await response.json();
    return { cleared: typeof caches !== 'undefined' && await caches.delete(`compass-core-v${current.version}`) };
  }
  throw new Error(`Unknown operation: ${message.type}`);
}

self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try { self.postMessage({ id: data.id, ok: true, ...await handle(data) }); }
    catch (error) {
      progress(data.id, 'error', { message: String(error) });
      self.postMessage({ id: data.id, ok: false, error: String(error) });
    }
  });
};
