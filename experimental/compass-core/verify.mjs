import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runCalculation, shutdownEngine } from '../../src/engine/runner.ts';

const dist = process.env.COMPASS_DIST ?? 'D:/Meu/compass-core-build/dist';
const { default: createRuntime } = await import(pathToFileURL(join(dist, 'compass.mjs')));
const runtime = await createRuntime({ locateFile: name => join(dist, name) });
if (runtime._compass_initialize() !== 0) throw new Error('WASM initialization failed');
const calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
const a = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const b = readFileSync(join(dist, 'second.xml'), 'utf8');
const cases = [
  ['A', { xml: a }], ['B', { xml: b }], ['A2', { xml: a }],
  ['mods', { xml: a, customMods: '+10 to maximum Life' }],
  ['combat', { xml: a, combat: { conditionOnConsecratedGround: true } }],
];
try {
  for (const [name, request] of cases) {
    const wasm = JSON.parse(calculate(JSON.stringify({ ...request, name })));
    if (wasm.error) throw new Error(`${name}: ${wasm.error}`);
    const docker = await runCalculation({ ...request, name }, {
      docker: 'docker', pobRoot: 'D:/Meu/compass-core-build/pob',
      image: 'exile-compass-engine:linux', mode: 'image-run', cacheEnabled: false,
    });
    const keys = [...new Set([...Object.keys(wasm.metrics), ...Object.keys(docker.metrics)])].sort();
    const differences = keys.filter(key => wasm.metrics[key] !== docker.metrics[key]);
    console.log(JSON.stringify({ name, wasmCount: Object.keys(wasm.metrics).length,
      dockerCount: Object.keys(docker.metrics).length, differenceCount: differences.length,
      differences: differences.map(key => ({ key, wasm: wasm.metrics[key], docker: docker.metrics[key] })),
      CombinedDPS: [wasm.metrics.CombinedDPS, docker.metrics.CombinedDPS],
      FullDPS: [wasm.metrics.FullDPS, docker.metrics.FullDPS] }));
  }
} finally {
  runtime._compass_dispose();
  await shutdownEngine();
}
