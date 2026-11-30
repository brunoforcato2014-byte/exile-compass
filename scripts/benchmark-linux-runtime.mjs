import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { importBuild } from '../src/builds/importer.ts';
import { runCalculation, shutdownEngine } from '../src/engine/runner.ts';

const a = readFileSync(new URL('../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const b = importBuild(readFileSync(new URL('../tests/fixtures/second-build-code.txt', import.meta.url), 'utf8'), 'pob-code').rawXml;
const root = process.env.POB_ROOT;
if (!root) throw new Error('Set POB_ROOT for the reference runner');
const common = { docker: process.env.DOCKER ?? 'docker', pobRoot: root, cacheEnabled: false, maxConcurrent: 1, timeoutMs: 120000 };
const referenceImage = process.env.POB_BASE_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest';
const embeddedImage = process.env.POB_LINUX_IMAGE ?? 'exile-compass-engine:linux';
const scenarios = [
  { mode: 'run', image: referenceImage },
  { mode: 'image-run', image: embeddedImage },
  { mode: 'image-exec', image: embeddedImage },
];
const rows = [];
const baseline = new Map();
try {
  for (const scenario of scenarios) for (const [build, xml] of [['A', a], ['B', b]]) for (let sample = 1; sample <= 3; sample++) {
    const start = performance.now();
    const request = { xml };
    const result = await runCalculation(request, { ...common, ...scenario });
    const key = `${build}-${sample}`;
    if (scenario.mode === 'run') baseline.set(key, result.metrics);
    const reference = baseline.get(key);
    const differing = Object.keys({ ...reference, ...result.metrics }).filter(name => reference?.[name] !== result.metrics[name]);
    const row = { kind: 'baseline', mode: scenario.mode, build, sample, elapsedMs: performance.now() - start, timings: result.timings, metricCount: Object.keys(result.metrics).length, differing, metrics: result.metrics };
    rows.push(row);
    console.log(JSON.stringify({ ...row, differing: differing.slice(0, 10), differingCount: differing.length, metrics: { CombinedDPS: result.metrics.CombinedDPS, FullDPS: result.metrics.FullDPS } }));
    writeFileSync('benchmark-linux-runtime-results.json', JSON.stringify(rows, null, 2));
    if (differing.length) throw new Error(`${scenario.mode} ${key}: ${differing.length} metrics differ from bind mount`);
  }
  for (const [variation, request] of [['combat', { xml: a, combat: { conditionOnConsecratedGround: true } }], ['customMods', { xml: a, customMods: '+10 to maximum Life' }]]) {
    let reference;
    for (const scenario of scenarios) {
      const start = performance.now();
      const result = await runCalculation(request, { ...common, ...scenario });
      if (scenario.mode === 'run') reference = result.metrics;
      const differing = Object.keys({ ...reference, ...result.metrics }).filter(name => reference?.[name] !== result.metrics[name]);
      const row = { kind: 'variation', variation, mode: scenario.mode, elapsedMs: performance.now() - start, timings: result.timings, metricCount: Object.keys(result.metrics).length, differing, metrics: result.metrics };
      rows.push(row);
      console.log(JSON.stringify({ ...row, differing: differing.slice(0, 10), differingCount: differing.length, metrics: { CombinedDPS: result.metrics.CombinedDPS, FullDPS: result.metrics.FullDPS } }));
      writeFileSync('benchmark-linux-runtime-results.json', JSON.stringify(rows, null, 2));
      if (differing.length) throw new Error(`${scenario.mode} ${variation}: ${differing.length} metrics differ from bind mount`);
    }
  }
} finally { await shutdownEngine(); }
