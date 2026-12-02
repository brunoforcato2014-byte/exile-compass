import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadNodeRuntime } from './load-node.mjs';

const dist = process.env.COMPASS_DIST ?? 'D:/Meu/compass-core-build/dist';
const { runtime, prepare } = await loadNodeRuntime(dist);
const calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
const stackBefore = runtime._compass_stack_depth();
const bad = JSON.parse(calculate(JSON.stringify({ xml: null, name: '"invalid"' })));
assert.match(bad.error, /input.xml is required/);
assert.equal(runtime._compass_stack_depth(), stackBefore);
const xml = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
await prepare(xml);
const good = JSON.parse(calculate(JSON.stringify({ xml, name: 'recovered' })));
assert.equal(Object.keys(good.metrics).length, 636);
assert.equal(good.metrics.CombinedDPS, 939663.9933699);
runtime._compass_dispose();
console.log(JSON.stringify({ invalidRejected: true, validAfterFailure: true, metrics: Object.keys(good.metrics).length }));
