import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importBuild } from '../src/builds/importer.ts';
import { runCalculation, shutdownEngine } from '../src/engine/runner.ts';

test('real PoB: embedded run and exec preserve full metrics through A, B, A and combat variation', { skip: !process.env.RUN_POB_LINUX_INTEGRATION, timeout: 900_000 }, async () => {
  const a = readFileSync(new URL('./fixtures/simple.xml', import.meta.url), 'utf8');
  const b = importBuild(readFileSync(new URL('./fixtures/second-build-code.txt', import.meta.url), 'utf8'), 'pob-code').rawXml;
  const common = { docker: process.env.DOCKER ?? 'docker', pobRoot: process.env.POB_ROOT, cacheEnabled: false, maxConcurrent: 1 };
  assert.ok(common.pobRoot, 'POB_ROOT is required');
  try {
    for (const request of [{ xml: a }, { xml: b }, { xml: a }, { xml: a, combat: { conditionOnConsecratedGround: true } }, { xml: a, customMods: '+10 to maximum Life' }]) {
      const reference = await runCalculation(request, { ...common, image: process.env.POB_BASE_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest', mode: 'run' });
      for (const mode of ['image-run', 'image-exec']) {
        const actual = await runCalculation(request, { ...common, image: process.env.POB_LINUX_IMAGE ?? 'exile-compass-engine:linux', mode });
        assert.deepEqual(Object.keys(actual.metrics).sort(), Object.keys(reference.metrics).sort(), `${mode} metric keys`);
        for (const key of Object.keys(reference.metrics)) assert.ok(actual.metrics[key] === reference.metrics[key], `${mode} ${key}`);
        assert.equal(actual.metrics.CombinedDPS, reference.metrics.CombinedDPS);
        assert.equal(actual.metrics.FullDPS, reference.metrics.FullDPS);
      }
    }
  } finally { await shutdownEngine(); }
});
