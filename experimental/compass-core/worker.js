let runtime;
let queue = Promise.resolve();
const artifactBase = '/compass-core-build/dist/';

async function initialize() {
  if (runtime) return { ready: true, reused: true };
  const started = performance.now();
  const { default: createRuntime } = await import(`${artifactBase}compass.mjs`);
  runtime = await createRuntime({ locateFile: name => `${artifactBase}${name}` });
  const status = runtime._compass_initialize();
  if (status !== 0) throw new Error(`PoB initialization failed: ${status}`);
  runtime.calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
  const assets = performance.getEntriesByType('resource')
    .filter(entry => /compass\.(data|wasm)$/.test(entry.name))
    .map(entry => ({ name: entry.name.split('/').at(-1), durationMs: entry.duration,
      transferSize: entry.transferSize, decodedBodySize: entry.decodedBodySize }));
  return { ready: true, reused: false, initializeMs: performance.now() - started, assets };
}

async function handle(message) {
  if (message.type === 'initialize') return initialize();
  if (message.type === 'calculate') {
    const initialization = await initialize();
    const started = performance.now();
    const result = JSON.parse(runtime.calculate(JSON.stringify(message.request)));
    if (result.error) throw new Error(result.error);
    return { result, ...initialization, calculateMs: performance.now() - started };
  }
  if (message.type === 'dispose') {
    runtime?._compass_dispose();
    runtime = undefined;
    return { disposed: true };
  }
  throw new Error(`Unknown operation: ${message.type}`);
}

self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try { self.postMessage({ id: data.id, ok: true, ...await handle(data) }); }
    catch (error) { self.postMessage({ id: data.id, ok: false, error: String(error) }); }
  });
};
