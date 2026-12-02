import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire('D:/Meu/compass-core-build/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const apiRequests = [];
const started = performance.now();
await page.route('**/api/**', route => route.abort('failed'));
page.on('request', request => {
  if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url());
});
const a = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const b = readFileSync(new URL('../../tests/fixtures/second-build-code.txt', import.meta.url), 'utf8').trim();

async function confirm(index, input, expected) {
  const panel = page.locator('.build-panel').nth(index);
  await panel.locator('textarea').fill(input);
  await panel.getByRole('button', { name: 'Import build' }).click();
  await panel.getByRole('button', { name: 'Finish & Calculate' }).waitFor({ timeout: 30_000 });
  await panel.getByRole('button', { name: 'Finish & Calculate' }).click();
  await panel.getByText('Calculated', { exact: true }).waitFor({ timeout: 180_000 });
  const metrics = await panel.locator('.panel-metrics').innerText();
  assert.match(metrics, new RegExp(expected));
  assert.match(await panel.locator('.engine-origin').innerText(), /Browser · Compass Core.*legacy/);
  console.log(JSON.stringify({ role: index ? 'target' : 'current', metrics, elapsedMs: Math.round(performance.now() - started) }));
}

try {
  await page.goto('http://localhost:4202/');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Builds' }).click();
  assert.equal(await page.getByText('Standalone Browser').count(), 1);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' }).click();
  assert.equal(await page.getByLabel('Calculation engine').inputValue(), 'browser');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Builds' }).click();
  await confirm(0, a, '939,664');
  await confirm(1, b, '155,700,202');
  assert.equal(await page.locator('.library-row').count(), 2);
  const target = page.locator('.build-panel').nth(1);
  await target.getByRole('button', { name: 'Edit Build' }).click();
  for (const label of ['Item Set', 'Skill Set', 'Passive Tree', 'Config Set'])
    await target.getByLabel(label).selectOption('1');
  await target.getByRole('button', { name: 'Apply & Calculate' }).click();
  await target.getByText('Calculated', { exact: true }).waitFor({ timeout: 180_000 });
  assert.match(await target.locator('.panel-metrics').innerText(), /Combined DPS\s+6\b/);
  assert.equal(await page.locator('.library-row').count(), 3);
  assert.deepEqual(apiRequests, []);
  console.log(JSON.stringify({ result: 'passed', apiRequests: apiRequests.length,
    savedConfigurations: await page.locator('.library-row').count(), elapsedMs: Math.round(performance.now() - started) }));
} finally { await browser.close(); }
