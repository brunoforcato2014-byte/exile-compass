import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { importBuild } from '../src/builds/importer.ts';
import { runCalculation, getEngineStats, shutdownEngine } from '../src/engine/runner.ts';

const first = readFileSync(new URL('../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const second = importBuild(readFileSync(new URL('../tests/fixtures/second-build-code.txt', import.meta.url), 'utf8'), 'pob-code').rawXml;
const options = { docker: process.env.DOCKER ?? 'docker', pobRoot: process.env.POB_ROOT ?? 'D:/PathOfBuilding-dev/PathOfBuilding-dev', image: process.env.POB_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest', mode: process.env.POB_RUNNER_MODE ?? 'run', cacheEnabled: process.env.POB_BENCH_NO_CACHE !== '1', maxConcurrent: 1 };
for (const [label, xml] of [['cold A', first], ['repeat A', first], ['build B', second], ['return A', first]]) {
  const start = performance.now();
  try {
    const result = await runCalculation({ xml, name: label }, options);
    console.log(JSON.stringify({ label, elapsedMs: Math.round(performance.now() - start), timings: result.timings, metrics: { CombinedDPS: result.metrics.CombinedDPS, FullDPS: result.metrics.FullDPS, Life: result.metrics.Life, TotalEHP: result.metrics.TotalEHP, MaximumHitTaken: result.metrics.MaximumHitTaken }, cache: getEngineStats() }));
  } catch (error) { console.error(`${label}: ${error}`); process.exitCode = 1; break; }
}
await shutdownEngine();
