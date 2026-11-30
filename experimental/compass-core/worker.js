import { openPackageStore, packagesForXml } from './package-loader.js';
import { loadRuntimeAssets } from './runtime-assets.js';

let runtime;
let ready = false;
let manifest;
let store;
let queue = Promise.resolve();
const artifactBase = '/compass-core-build/dist/';

async function initialize() {
  if (ready) return { ready: true, reused: true };
  const started = performance.now();
  const fresh = !runtime;
  const bootstrapPackages = [];
  if (fresh) {
    try {
      const response = await fetch(`${artifactBase}manifest.json`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
      manifest = await response.json();
      if (manifest.schema !== 1 || !manifest.version) throw new Error('Invalid PoB manifest');
      const assets = await loadRuntimeAssets(manifest, new URL(artifactBase, self.location.href));
      const { default: createRuntime } = await import(`${artifactBase}compass.mjs`);
      let wasmBytes = assets['compass.wasm'];
      let dataBuffer = assets['compass.data'].buffer;
      runtime = await createRuntime({
        locateFile: name => `${artifactBase}${name}`,
        getPreloadedPackage: () => dataBuffer,
        instantiateWasm: (imports, success) =>
          WebAssembly.instantiate(wasmBytes, imports).then(({ instance }) => success(instance)),
      });
      wasmBytes = undefined;
      dataBuffer = undefined;
      store = await openPackageStore(manifest, new URL(artifactBase, self.location.href));
      bootstrapPackages.push(await store.load(runtime, 'game'));
      bootstrapPackages.push(await store.load(runtime, `tree-${manifest.defaultTree}`));
    } catch (error) {
      runtime?._compass_dispose();
      runtime = undefined;
      store = undefined;
      manifest = undefined;
      throw error;
    }
  }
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
  const assets = performance.getEntriesByType('resource')
    .filter(entry => /compass\.(data|wasm)$/.test(entry.name))
    .map(entry => ({ name: entry.name.split('/').at(-1), durationMs: entry.duration,
      transferSize: entry.transferSize, decodedBodySize: entry.decodedBodySize }));
  return { ready: true, reused: false, initializeMs: performance.now() - started,
    wasmMemoryBytes: runtime._compass_memory_bytes?.() ?? null, bootstrapPackages, assets };
}

async function handle(message) {
  if (message.type === 'initialize') return initialize();
  if (message.type === 'calculate') {
    const initialization = await initialize();
    const packages = [];
    for (const id of packagesForXml(message.request.xml, manifest)) packages.push(await store.load(runtime, id));
    const started = performance.now();
    const result = JSON.parse(runtime.calculate(JSON.stringify(message.request)));
    if (result.error) { ready = false; throw new Error(result.error); }
    return { result, ...initialization, packages, calculateMs: performance.now() - started,
      wasmMemoryBytes: runtime._compass_memory_bytes?.() ?? null };
  }
  if (message.type === 'dispose') {
    runtime?._compass_dispose();
    runtime = undefined;
    ready = false;
    store = undefined;
    return { disposed: true };
  }
  if (message.type === 'clearCache') {
    if (store) return { cleared: await store.clearCache() };
    const response = await fetch(`${artifactBase}manifest.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
    const current = await response.json();
    return { cleared: typeof caches !== 'undefined' && await caches.delete(`compass-core-v${current.version}`) };
  }
  throw new Error(`Unknown operation: ${message.type}`);
}

self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try { self.postMessage({ id: data.id, ok: true, ...await handle(data) }); }
    catch (error) { self.postMessage({ id: data.id, ok: false, error: String(error) }); }
  });
};
