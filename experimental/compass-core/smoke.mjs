import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = process.env.COMPASS_DIST ?? 'D:/Meu/compass-core-build/dist';
const { default: createRuntime } = await import(pathToFileURL(join(dist, 'compass.mjs')));
const started = performance.now();
const runtime = await createRuntime({ locateFile: name => join(dist, name) });
const status = runtime._compass_initialize();
console.error(JSON.stringify({ stage: 'initialize', status, ms: performance.now() - started }));
if (status !== 0) process.exit(1);
const calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
const xml = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const result = calculate(JSON.stringify({ xml, name: 'simple.xml' }));
writeFileSync(join(dist, 'simple-result.json'), result);
const parsed = JSON.parse(result);
console.log(JSON.stringify({ stage: 'calculate', bytes: result.length,
  metricCount: Object.keys(parsed.metrics ?? {}).length,
  CombinedDPS: parsed.metrics?.CombinedDPS, FullDPS: parsed.metrics?.FullDPS,
  error: parsed.error }));
runtime._compass_dispose();
