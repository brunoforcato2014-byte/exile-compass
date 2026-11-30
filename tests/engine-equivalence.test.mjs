import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { importBuild } from '../src/builds/importer.ts';
import { runCalculation, shutdownEngine } from '../src/engine/runner.ts';

test('real PoB: docker exec agrees with docker run through A, B, A and recovers after container loss', { skip: !process.env.RUN_POB_INTEGRATION, timeout: 500_000 }, async () => {
  const a = readFileSync(new URL('./fixtures/simple.xml', import.meta.url), 'utf8');
  const b = importBuild(readFileSync(new URL('./fixtures/second-build-code.txt', import.meta.url), 'utf8'), 'pob-code').rawXml;
  const common = { docker: process.env.DOCKER ?? 'docker', pobRoot: process.env.POB_ROOT ?? 'D:/PathOfBuilding-dev/PathOfBuilding-dev', image: process.env.POB_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest', cacheEnabled: false, maxConcurrent: 1 };
  try {
    const referenceA = await runCalculation({ xml: a }, { ...common, mode: 'run' });
    const referenceB = await runCalculation({ xml: b }, { ...common, mode: 'run' });
    const optimized = [];
    for (const xml of [a, b, a]) optimized.push(await runCalculation({ xml }, { ...common, mode: 'exec' }));
    for (const [actual, expected] of [[optimized[0], referenceA], [optimized[1], referenceB], [optimized[2], referenceA]]) {
      assert.deepEqual(actual.metrics, expected.metrics);
      for (const key of ['CombinedDPS', 'FullDPS', 'Life', 'TotalEHP']) assert.equal(actual.metrics[key], expected.metrics[key], key);
    }
    const id = execFileSync(common.docker, ['ps', '-q', '--filter', 'name=exile-compass-worker-'], { encoding: 'utf8' }).trim().split(/\s+/)[0];
    assert.ok(id);
    execFileSync(common.docker, ['kill', id]);
    await assert.rejects(runCalculation({ xml: a }, { ...common, mode: 'exec' }));
    const recovered = await runCalculation({ xml: a }, { ...common, mode: 'exec' });
    assert.deepEqual(recovered.metrics, referenceA.metrics);
  } finally { await shutdownEngine(); }
});

test('real PoB: timeout stops an individual calculation', { skip: !process.env.RUN_POB_INTEGRATION, timeout: 30_000 }, async () => {
  const xml = readFileSync(new URL('./fixtures/simple.xml', import.meta.url), 'utf8');
  const options = { docker: process.env.DOCKER ?? 'docker', pobRoot: process.env.POB_ROOT ?? 'D:/PathOfBuilding-dev/PathOfBuilding-dev', image: process.env.POB_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest', mode: 'run', cacheEnabled: false, timeoutMs: 1 };
  await assert.rejects(runCalculation({ xml }, options), /timed out/);
});
