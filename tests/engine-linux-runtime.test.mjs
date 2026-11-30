import test from 'node:test';
import assert from 'node:assert/strict';
import { runCalculation, clearCalculationCache, createReusableDockerExecutor } from '../src/engine/runner.ts';

const xml = '<Build />';
const result = JSON.stringify({ name: 'ok', metrics: { CombinedDPS: 1, FullDPS: 2 }, requestedMods: '', engine: { source: 'path-of-building', version: 'test' } });
test('image-run uses embedded files and image ID without host fingerprint', async () => {
  clearCalculationCache();
  let image = 'sha256:first', fingerprints = 0, commands = 0;
  const argsSeen = [];
  const options = { docker: 'docker', pobRoot: 'missing', image: 'engine:linux', mode: 'image-run', identityTtlMs: 0,
    engineProbe: { async inspectImage() { return image; }, async fingerprintSources() { fingerprints++; throw new Error('host read'); } },
    dockerIO: { async command(args) { commands++; argsSeen.push(args); return result; }, async remove() {} } };
  await runCalculation({ xml }, options);
  await runCalculation({ xml }, options);
  assert.equal(commands, 1);
  image = 'sha256:second';
  await runCalculation({ xml }, options);
  assert.equal(commands, 2);
  assert.equal(fingerprints, 0);
  for (const args of argsSeen) { assert.ok(!args.includes('-v')); assert.ok(args.includes('/adapter/calculate-json.lua')); assert.ok(args.includes(image) || args.includes('sha256:first')); }
});
test('image-exec creates a mount-free container and preserves execution limits', async () => {
  clearCalculationCache();
  const seen = [];
  const executor = createReusableDockerExecutor(true);
  const options = { docker: 'docker', pobRoot: 'missing', image: 'engine:linux', mode: 'image-exec', engineIdentity: 'test', executor, timeoutMs: 1234, maxOutputBytes: 5678, maxConcurrent: 1,
    dockerIO: { async command(args) { seen.push(args); return args[0] === 'run' ? 'container' : result; }, async remove() {} } };
  try { await runCalculation({ xml }, options); }
  finally { await executor.shutdown(); }
  assert.ok(!seen[0].includes('-v'));
  assert.deepEqual(seen.map(args => args[0]), ['run', 'exec']);
  assert.equal(options.timeoutMs, 1234);
  assert.equal(options.maxOutputBytes, 5678);
});
