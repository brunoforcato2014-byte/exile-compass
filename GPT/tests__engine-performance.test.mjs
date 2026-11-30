import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runCalculation, getEngineStats, clearCalculationCache } from '../src/engine/runner.ts';

const xml = readFileSync(new URL('./fixtures/simple.xml', import.meta.url), 'utf8');
function setup(delay = 0) {
  clearCalculationCache();
  let calls = 0;
  const options = { docker: 'test', pobRoot: 'test', image: 'test', engineIdentity: 'test-v1', executor: { identity: 'fake', async execute(request) { calls++; if (delay) await new Promise(resolve => setTimeout(resolve, delay)); return { name: request.name ?? 'Exile Compass', metrics: { CombinedDPS: 10, FullDPS: 20, Life: 30 }, requestedMods: request.customMods ?? '', engine: { source: 'path-of-building', version: 'test' } }; } } };
  return { options, calls: () => calls };
}
test('cache reuses equivalent requests and preserves descriptive names and isolated metrics', async () => {
  const { options, calls } = setup();
  const a = await runCalculation({ xml, name: 'A' }, options);
  a.metrics.Life = 0;
  const b = await runCalculation({ xml, name: 'B' }, options);
  assert.equal(calls(), 1);
  assert.equal(b.name, 'B');
  assert.equal(b.metrics.Life, 30);
  assert.equal(getEngineStats().hits, 1);
});
test('cache misses for calculation inputs and engine identity', async () => {
  const { options, calls } = setup();
  const requests = [{ xml }, { xml: xml + ' ' }, { xml, customMods: '+10 to Life' }, { xml, combat: { enemyLevel: 90 } }];
  for (const request of requests) await runCalculation(request, options);
  await runCalculation({ xml }, { ...options, engineIdentity: 'test-v2' });
  assert.equal(calls(), 5);
});
test('simultaneous identical requests share one execution', async () => {
  const { options, calls } = setup(20);
  await Promise.all(Array.from({ length: 8 }, (_, i) => runCalculation({ xml, name: String(i) }, options)));
  assert.equal(calls(), 1);
  assert.equal(getEngineStats().deduplicated, 7);
});
test('failed executions are removed from pending cache', async () => {
  clearCalculationCache();
  let calls = 0;
  const options = { docker: 'test', pobRoot: 'test', image: 'test', engineIdentity: 'test-v1', executor: { identity: 'fail-once', async execute() { if (++calls === 1) throw new Error('failed'); return { name: 'ok', metrics: {}, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } }; } } };
  await assert.rejects(runCalculation({ xml }, options), /failed/);
  await runCalculation({ xml }, options);
  assert.equal(calls, 2);
});
test('queue enforces the concurrency limit', async () => {
  clearCalculationCache();
  let active = 0, peak = 0;
  const options = { docker: 'test', pobRoot: 'test', image: 'test', engineIdentity: 'test', maxConcurrent: 2, cacheEnabled: false, executor: { identity: 'bounded', async execute() {
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 15));
    active--;
    return { name: 'ok', metrics: {}, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } };
  } } };
  await Promise.all(Array.from({ length: 7 }, (_, i) => runCalculation({ xml: xml + i }, options)));
  assert.equal(peak, 2);
});
test('LRU evicts the oldest result', async () => {
  const { options, calls } = setup();
  options.cacheMaxEntries = 2;
  await runCalculation({ xml: 'A' }, options);
  await runCalculation({ xml: 'B' }, options);
  await runCalculation({ xml: 'A' }, options);
  await runCalculation({ xml: 'C' }, options);
  await runCalculation({ xml: 'B' }, options);
  assert.equal(calls(), 4);
});
test('selected variants have distinct cache entries', async () => {
  const { options, calls } = setup();
  const withVariants = xml.replace(/<\/ItemSet>\s*<TradeSearchWeights\/>/, '</ItemSet><ItemSet id="2" title="Other"><Slot itemId="2" name="Body Armour"/></ItemSet><TradeSearchWeights/>');
  const base = { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' };
  await runCalculation({ xml: withVariants, selections: base }, options);
  await runCalculation({ xml: withVariants, selections: { ...base, itemSet: '2' } }, options);
  assert.equal(calls(), 2);
});
test('memory limit prevents caching oversized results', async () => {
  const { options, calls } = setup();
  options.cacheMaxBytes = 1;
  await runCalculation({ xml }, options);
  await runCalculation({ xml }, options);
  assert.equal(calls(), 2);
  assert.equal(getEngineStats().entries, 0);
});
