import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadNodeRuntime } from './load-node.mjs';

const dist = process.env.COMPASS_DIST ?? 'D:/Meu/compass-core-build/dist';
const started = performance.now();
const { runtime, prepare } = await loadNodeRuntime(dist);
console.error(JSON.stringify({ stage: 'initialize', status: 0, ms: performance.now() - started }));
const calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
const xml = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
await prepare(xml);
const result = calculate(JSON.stringify({ xml, name: 'simple.xml' }));
writeFileSync(join(dist, 'simple-result.json'), result);
const parsed = JSON.parse(result);
console.log(JSON.stringify({ stage: 'calculate', bytes: result.length,
  metricCount: Object.keys(parsed.metrics ?? {}).length,
  CombinedDPS: parsed.metrics?.CombinedDPS, FullDPS: parsed.metrics?.FullDPS,
  error: parsed.error }));
runtime._compass_dispose();
