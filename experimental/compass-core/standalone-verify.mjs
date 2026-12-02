import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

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
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Overview' }).click();
  await page.locator('.loadout').waitFor();
  assert.equal(await page.locator('.inventory app-equipment-slot').count(), 6);
  assert.equal(await page.locator('.accessory-grid app-equipment-slot').count(), 4);
  assert.equal(await page.locator('.flask-grid app-equipment-slot').count(), 5);
  assert.equal(await page.locator('app-gem-group .main-skill').count(), 1);
  const equippedSlot = page.locator('.inventory app-equipment-slot .occupied').first();
  await equippedSlot.focus();
  const tooltip = await page.locator('.item-tooltip').boundingBox();
  assert.ok(tooltip && tooltip.x >= 0 && tooltip.x + tooltip.width <= 1280);
  await equippedSlot.evaluate(element => element.blur());
  await page.screenshot({ path: join(process.env.TEMP || '.', 'exile-loadout-a.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.equipment-panel').evaluate(element => element.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: join(process.env.TEMP || '.', 'exile-loadout-mobile.png') });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const mobileSlot = page.locator('.flask-grid app-equipment-slot .occupied').last();
  await mobileSlot.focus();
  const mobileTooltip = await page.locator('.item-tooltip').boundingBox();
  assert.ok(mobileTooltip && mobileTooltip.x >= 0 && mobileTooltip.x + mobileTooltip.width <= 390);
  assert.ok(mobileTooltip.y >= 0 && mobileTooltip.y + mobileTooltip.height <= 844);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Builds' }).click();
  await confirm(1, b, '155,700,202');
  assert.equal(await page.locator('.library-row').count(), 2);
  await page.locator('.library-row').nth(1).getByRole('button', { name: 'Set Current' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Overview' }).click();
  assert.match(await page.locator('app-gem-group .main-skill').innerText(), /Cyclone of Tumult/);
  assert.equal(await page.locator('.inventory app-equipment-slot').count(), 6);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Builds' }).click();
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
