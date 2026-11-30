import { readFileSync } from 'node:fs';
import { loadNodeRuntime } from './load-node.mjs';
import { runTimelessReference } from './timeless-reference.mjs';
import { runCalculation, shutdownEngine } from '../../src/engine/runner.ts';

const b = readFileSync('D:/Meu/compass-core-build/dist/second.xml', 'utf8');
const { runtime, prepare } = await loadNodeRuntime('D:/Meu/compass-core-build/dist');
const calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
try {
  await prepare(b);
  const request = { xml: b, name: 'B', accurateTimeless: true };
  const wasm = JSON.parse(calculate(JSON.stringify(request)));
  if (wasm.error) throw new Error(wasm.error);
  const corrected = await runTimelessReference(request);
  const legacy = await runCalculation({ xml: b, name: 'B' }, {
    docker: 'docker', pobRoot: 'D:/Meu/compass-core-build/pob',
    image: 'exile-compass-engine:linux', mode: 'image-run', cacheEnabled: false,
  });
  const keys = [...new Set([...Object.keys(wasm.metrics), ...Object.keys(corrected.metrics)])];
  const mismatch = keys.filter(key => wasm.metrics[key] !== corrected.metrics[key]);
  const corrections = keys.filter(key => corrected.metrics[key] !== legacy.metrics[key]);
  console.log(JSON.stringify({ keys: keys.length, wasmVsCorrectedDifferences: mismatch,
    correctedVsLegacyDifferences: corrections,
    CombinedDPS: [wasm.metrics.CombinedDPS, corrected.metrics.CombinedDPS, legacy.metrics.CombinedDPS],
    FullDPS: [wasm.metrics.FullDPS, corrected.metrics.FullDPS, legacy.metrics.FullDPS] }));
  if (mismatch.length) process.exitCode = 1;
} finally {
  runtime._compass_dispose();
  await shutdownEngine();
}
