import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { importBuild } from '../../src/builds/importer.ts';
import { resolveBuildVariant } from '../../src/builds/variants.ts';
import { runCalculation, shutdownEngine } from '../../src/engine/runner.ts';

const require = createRequire('D:/Meu/compass-core-build/package.json');
const { chromium } = require('playwright-core');
const executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext();
let page = await context.newPage();
const requests = [];
context.on('request', request => requests.push({ method: request.method(), path: new URL(request.url()).pathname }));
const url = 'http://localhost:8765/exile-compass/experimental/compass-core/index.html';
await page.goto(url);
const a = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const b = readFileSync('D:/Meu/compass-core-build/dist/second.xml', 'utf8');

async function calculate(input) {
  return page.evaluate(async request => {
    if (!window.compassClient) {
      const { CompassClient } = await import('/exile-compass/experimental/compass-core/client.js');
      window.compassClient = new CompassClient({ timeoutMs: 120_000 });
    }
    return window.compassClient.call('calculate', { request });
  }, input);
}

let differences = 0;
const references = new Map();
async function compare(name, input, repeats = 1) {
  let docker = references.get(name);
  if (!docker) {
    docker = await runCalculation({ ...input, name }, {
      docker: 'docker', pobRoot: 'D:/Meu/compass-core-build/pob',
      image: 'exile-compass-engine:linux', mode: 'image-run', cacheEnabled: false,
    });
    references.set(name, docker);
  }
  for (let sample = 1; sample <= repeats; sample++) {
    const browserResult = await calculate({ ...input, name });
    assert.equal(browserResult.result.engine.accuracy, 'legacy');
    const metricKeys = [...new Set([...Object.keys(browserResult.result.metrics), ...Object.keys(docker.metrics)])];
    const different = metricKeys.filter(key => browserResult.result.metrics[key] !== docker.metrics[key]);
    differences += different.length;
    console.log(JSON.stringify({ name, sample, metrics: metricKeys.length, differences: different,
      CombinedDPS: browserResult.result.metrics.CombinedDPS, FullDPS: browserResult.result.metrics.FullDPS,
      initializeMs: browserResult.initializeMs, calculateMs: browserResult.calculateMs,
      wasmMemoryBytes: browserResult.wasmMemoryBytes, luaMemoryBytes: browserResult.luaMemoryBytes,
      assets: browserResult.assets, bootstrapPackages: browserResult.bootstrapPackages,
      packages: browserResult.packages }));
  }
}
try {
  await page.evaluate(async () => { for (const key of await caches.keys()) if (key.startsWith('compass-core-v')) await caches.delete(key); });
  const cases = [['A', { xml: a }], ['B', { xml: b }], ['A2', { xml: a }],
    ['mods', { xml: a, customMods: '+10 to maximum Life' }],
    ['combat', { xml: a, combat: { conditionOnConsecratedGround: true } }]];
  for (const [name, input] of process.argv.includes('--smoke') ? cases.slice(0, 1) : cases) {
    await compare(name, input, process.argv.includes('--smoke') ? 1 : name === 'A' || name === 'B' ? 3 : 1);
  }
  if (!process.argv.includes('--smoke')) {
    const invalid = await page.evaluate(async () => {
      try { await window.compassClient.call('calculate', { request: { xml: null } }); return false; }
      catch { return true; }
    });
    assert.equal(invalid, true);
    await compare('recovered', { xml: a });
    const build = importBuild(b, 'xml');
    for (const [name, selection] of [
      ['variant1', { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' }],
      ['variant2', { itemSet: '2', skillSet: '2', passiveTree: '11', configSet: '2' }],
    ]) {
      const browserXml = await page.evaluate(async ({ xml, selected }) => {
        const { resolveVariantXml } = await import('/exile-compass/experimental/compass-core/variants.js');
        return resolveVariantXml(xml, selected).xml;
      }, { xml: b, selected: selection });
      const referenceXml = resolveBuildVariant(build, selection).xml;
      const docker = await runCalculation({ xml: referenceXml, name }, {
        docker: 'docker', pobRoot: 'D:/Meu/compass-core-build/pob',
        image: 'exile-compass-engine:linux', mode: 'image-run', cacheEnabled: false,
      });
      references.set(name, docker);
      await compare(name, { xml: browserXml });
    }
    await page.evaluate(() => window.compassClient.restart());
    await compare('restart', { xml: a });
    await page.close();
    page = await context.newPage();
    await page.goto(url);
    await compare('warm-session', { xml: a });
    const cleared = await page.evaluate(() => window.compassClient.call('clearCache'));
    assert.equal(cleared.cleared, true);
    await page.evaluate(() => window.compassClient.restart());
    let interrupted = false;
    await page.route('**/packs/game.tar.gz', async route => {
      if (!interrupted) { interrupted = true; await route.fulfill({ status: 503, body: 'interrupted' }); }
      else await route.continue();
    });
    const rejected = await page.evaluate(async () => {
      try { await window.compassClient.call('initialize'); return false; }
      catch { return true; }
    });
    assert.equal(interrupted, true);
    assert.equal(rejected, true);
    await page.unrouteAll();
    await compare('retry-after-download', { xml: a });
  }
  assert.equal(differences, 0);
  assert.equal(requests.filter(request => request.path === '/api/calculations').length, 0);
  console.log(JSON.stringify({ httpRequests: requests.length, calculationEndpointRequests: 0 }));
} finally {
  await shutdownEngine();
  await browser.close();
}
