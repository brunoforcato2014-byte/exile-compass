import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runCalculation, getEngineStats, clearCalculationCache, invalidateEngineIdentity, createReusableDockerExecutor } from '../src/engine/runner.ts';
import { importBuild } from '../src/builds/importer.ts';
import { resolveBuildVariant } from '../src/builds/variants.ts';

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
  const requests = [{ xml }, { xml: xml.replace('level="86"', 'level="87"') }, { xml, customMods: '+10 to Life' }, { xml, combat: { enemyLevel: 90 } }];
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
  await Promise.all(Array.from({ length: 7 }, (_, i) => runCalculation({ xml: xml.replace('level="86"', `level="${86 + i}"`) }, options)));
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
test('cache hit reuses probed identity without inspecting Docker again', async () => {
  const { options, calls } = setup();
  delete options.engineIdentity;
  let inspections = 0;
  options.engineProbe = { async inspectImage() { inspections++; return 'sha256:first'; }, async fingerprintSources() { return 'sources'; } };
  await runCalculation({ xml }, options);
  await runCalculation({ xml }, options);
  assert.equal(inspections, 1);
  assert.equal(calls(), 1);
});
test('explicit invalidation observes a changed image and misses the old cache', async () => {
  const { options, calls } = setup();
  delete options.engineIdentity;
  let image = 'sha256:first', inspections = 0;
  options.engineProbe = { async inspectImage() { inspections++; return image; }, async fingerprintSources() { return 'sources'; } };
  await runCalculation({ xml }, options);
  image = 'sha256:second';
  await runCalculation({ xml }, options);
  assert.equal(calls(), 1);
  invalidateEngineIdentity();
  await runCalculation({ xml }, options);
  assert.equal(inspections, 2);
  assert.equal(calls(), 2);
});
const fakeResult = JSON.stringify({ name: 'test', metrics: { Life: 1 }, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } });
test('concurrent exec calculations start one container and shutdown removes it once', async () => {
  clearCalculationCache();
  let starts = 0, executes = 0, removes = 0;
  const executor = createReusableDockerExecutor();
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor, cacheEnabled: false, dockerIO: {
    async command(args) { if (args[0] === 'run') { starts++; await new Promise(resolve => setTimeout(resolve, 10)); return 'container'; } executes++; return fakeResult; },
    async remove() { removes++; },
  } };
  await Promise.all([runCalculation({ xml: 'A' }, options), runCalculation({ xml: 'B' }, options)]);
  await executor.shutdown();
  assert.deepEqual([starts, executes, removes], [1, 2, 1]);
});
test('cleanup timeout releases the calculation and allows the next generation', async () => {
  clearCalculationCache();
  let starts = 0;
  const executor = createReusableDockerExecutor();
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor, cacheEnabled: false, cleanupTimeoutMs: 10, dockerIO: {
    async command(args) { if (args[0] === 'run') { starts++; return 'container'; } if (starts === 1) throw new Error('exec failed'); return fakeResult; },
    async remove() { return new Promise(() => {}); },
  } };
  await assert.rejects(runCalculation({ xml: 'A' }, options), /exec failed/);
  await runCalculation({ xml: 'B' }, options);
  assert.equal(starts, 2);
  assert.equal(getEngineStats().cleanupFailures, 1);
  await executor.shutdown();
});
test('cleanup command failure does not replace the calculation error', async () => {
  clearCalculationCache();
  const executor = createReusableDockerExecutor();
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor, cacheEnabled: false, dockerIO: {
    async command(args) { if (args[0] === 'run') return 'container'; throw new Error('calculation failed'); },
    async remove() { throw new Error('docker rm failed'); },
  } };
  await assert.rejects(runCalculation({ xml }, options), /calculation failed/);
  assert.equal(getEngineStats().cleanupFailures, 1);
  await executor.shutdown();
});
test('shutdown during startup prevents a late exec or container recreation', async () => {
  clearCalculationCache();
  let releaseStart, started;
  const began = new Promise(resolve => { started = resolve; });
  const executor = createReusableDockerExecutor();
  let executes = 0, removes = 0;
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor, cacheEnabled: false, dockerIO: {
    async command(args) { if (args[0] === 'run') { started(); await new Promise(resolve => { releaseStart = resolve; }); return 'container'; } executes++; return fakeResult; },
    async remove() { removes++; },
  } };
  const calculation = runCalculation({ xml }, options);
  await began;
  const shutdown = executor.shutdown();
  releaseStart();
  await assert.rejects(calculation, /shutting down/);
  await shutdown;
  await assert.rejects(runCalculation({ xml: 'B' }, options), /shutting down/);
  assert.deepEqual([executes, removes], [0, 1]);
});
test('changed image ID recreates the container and pins each run to that ID', async () => {
  clearCalculationCache();
  let image = 'sha256:first';
  const startedImages = [];
  const executor = createReusableDockerExecutor();
  const options = { docker: 'test', image: 'mutable:tag', pobRoot: 'root', identityTtlMs: 0, executor, cacheEnabled: false,
    engineProbe: { async inspectImage() { return image; }, async fingerprintSources() { return 'source'; } },
    dockerIO: { async command(args) { if (args[0] === 'run') { startedImages.push(args[args.indexOf('-w') + 2]); return 'container'; } return fakeResult; }, async remove() {} } };
  await runCalculation({ xml: 'A' }, options);
  image = 'sha256:second';
  await runCalculation({ xml: 'B' }, options);
  await executor.shutdown();
  assert.deepEqual(startedImages, ['sha256:first', 'sha256:second']);
});
test('shared container reset fails other active calculations without retry', async () => {
  clearCalculationCache();
  let executions = 0, removes = 0;
  const executor = createReusableDockerExecutor();
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor, cacheEnabled: false, maxConcurrent: 2, dockerIO: {
    async command(args, input, marker, signal) {
      if (args[0] === 'run') return 'container';
      executions++;
      if (executions === 1) return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      throw new Error('container failed');
    },
    async remove() { removes++; },
  } };
  const results = await Promise.allSettled([runCalculation({ xml: 'A' }, options), runCalculation({ xml: 'B' }, options)]);
  assert.deepEqual(results.map(result => result.status), ['rejected', 'rejected']);
  assert.equal(executions, 2);
  assert.equal(removes, 1);
  await executor.shutdown();
});
test('docker run cleanup retries when the container appears after the first removal', async () => {
  clearCalculationCache();
  let removals = 0;
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', mode: 'run', cacheEnabled: false, dockerIO: {
    async command() { throw new Error('calculation timed out'); },
    async remove() { if (++removals === 1) throw new Error('No such container'); },
  } };
  await assert.rejects(runCalculation({ xml }, options), /calculation timed out/);
  assert.equal(removals, 2);
});
test('expired identity is revalidated once and its wait is measured', async () => {
  clearCalculationCache();
  const { options } = setup();
  delete options.engineIdentity;
  options.identityTtlMs = 0;
  let inspections = 0;
  options.engineProbe = { async inspectImage() { inspections++; await new Promise(resolve => setTimeout(resolve, 8)); return 'sha256:fixed'; }, async fingerprintSources() { return 'source'; } };
  const first = await runCalculation({ xml }, options);
  const second = await runCalculation({ xml }, options);
  assert.equal(inspections, 2);
  assert.ok(first.timings.identityMs >= 8);
  assert.ok(second.timings.identityMs >= 8);
});
test('invalidation during execution returns to caller without repopulating old cache', async () => {
  clearCalculationCache();
  let finish, calls = 0;
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor: { identity: 'delayed', async execute() {
    calls++;
    if (calls === 1) await new Promise(resolve => { finish = resolve; });
    return { name: 'ok', metrics: { Life: calls }, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } };
  } } };
  const old = runCalculation({ xml }, options);
  await new Promise(resolve => setTimeout(resolve, 0));
  invalidateEngineIdentity();
  finish();
  assert.equal((await old).metrics.Life, 1);
  assert.equal(getEngineStats().entries, 0);
  await runCalculation({ xml }, options);
  assert.equal(calls, 2);
});
test('direct, selected and config alias requests share equivalent resolved build', async () => {
  clearCalculationCache();
  let calls = 0;
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor: { identity: 'equivalence', async execute() {
    calls++;
    return { name: 'ok', metrics: { Life: 1 }, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } };
  } } };
  const selection = { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' };
  await runCalculation({ xml, name: 'direct' }, options);
  await runCalculation({ xml, selections: selection, name: 'comparison' }, options);
  const alias = await runCalculation({ xml, selections: { itemSet: '1', skillSet: '1', passiveTree: '1', config: '1' }, name: 'simulation' }, options);
  assert.equal(calls, 1);
  assert.equal(alias.name, 'simulation');
});
test('pre-resolved XML from comparison or simulation reuses the direct calculation', async () => {
  clearCalculationCache();
  let calls = 0;
  const options = { docker: 'test', image: 'image', pobRoot: 'root', engineIdentity: 'v1', executor: { identity: 'equivalence-xml', async execute() {
    calls++;
    return { name: 'ok', metrics: {}, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } };
  } } };
  const imported = importBuild(xml, 'xml');
  const resolved = resolveBuildVariant(imported, imported.selection);
  await runCalculation({ xml }, options);
  await runCalculation({ xml: resolved.xml, selections: resolved.selection }, options);
  assert.equal(calls, 1);
});
