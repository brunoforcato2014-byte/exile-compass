import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire('D:/Meu/compass-core-build/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const calculations = [];
context.on('request', request => {
  if (new URL(request.url()).pathname === '/api/calculations') calculations.push(request.url());
});
const a = readFileSync(new URL('../../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const b = readFileSync(new URL('../../tests/fixtures/second-build-code.txt', import.meta.url), 'utf8').trim();
const started = performance.now();

async function importAndCalculate(index, xml, expected) {
  const panel = page.locator('.build-panel').nth(index);
  await panel.locator('textarea').fill(xml, { timeout: 120_000 });
  await panel.getByRole('button', { name: 'Import build' }).click();
  await panel.getByRole('button', { name: 'Finish & Calculate' }).waitFor({ timeout: 30_000 });
  assert.equal(await panel.getByText('Draft', { exact: true }).count(), 1);
  if (index === 1) await page.evaluate(() => {
    window.__compassTicks = 0;
    window.__compassTimer = setInterval(() => window.__compassTicks++, 50);
  });
  await panel.getByRole('button', { name: 'Finish & Calculate' }).click();
  await panel.getByText('Calculated', { exact: true }).waitFor({ timeout: 120_000 });
  if (index === 1) {
    const ticks = await page.evaluate(() => {
      clearInterval(window.__compassTimer);
      return window.__compassTicks;
    });
    assert.ok(ticks > 10, `Main thread made only ${ticks} timer ticks`);
    console.log(JSON.stringify({ targetMainThreadTicks: ticks }));
  }
  const text = await panel.locator('.panel-metrics').innerText();
  assert.match(text, new RegExp(expected));
  assert.match(await panel.locator('.engine-origin').innerText(), /Browser · Compass Core.*legacy/);
  console.log(JSON.stringify({ role: index ? 'target' : 'current', metrics: text, elapsedMs: performance.now() - started }));
}

try {
  await page.goto('http://localhost:4201/settings');
  await page.getByLabel('Calculation engine').selectOption('browser');
  assert.equal(await page.getByLabel('Calculation engine').inputValue(), 'browser');
  await page.goto('http://localhost:4201/builds');
  await importAndCalculate(0, a, '939,664');
  await importAndCalculate(1, b, '155,700,202');
  assert.equal(await page.locator('.library-row').count(), 2);
  const target = page.locator('.build-panel').nth(1);
  await target.getByRole('button', { name: 'Edit Build' }).click();
  for (const label of ['Item Set', 'Skill Set', 'Passive Tree', 'Config Set']) {
    await target.getByLabel(label).selectOption('1');
  }
  await target.getByRole('button', { name: 'Apply & Calculate' }).click();
  await target.getByText('Calculated', { exact: true }).waitFor({ timeout: 120_000 });
  assert.match(await target.locator('.panel-metrics').innerText(), /Combined DPS\s+6\b/);
  assert.equal(await page.locator('.library-row').count(), 3);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Calculation engine').selectOption('server');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Builds' }).click();
  assert.equal(await page.locator('.library-row').count(), 3);
  assert.equal(await page.locator('.build-panel').nth(0).getByText('Draft', { exact: true }).count(), 1);
  assert.deepEqual(calculations, []);
  console.log(JSON.stringify({ result: 'passed', apiCalculationRequests: calculations.length,
    configurations: await page.locator('.library-row').count(), modeAfterSwitch: 'server' }));
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Calculation engine').selectOption('browser');
  await page.reload();
  assert.equal(await page.getByLabel('Calculation engine').inputValue(), 'browser');
  console.log(JSON.stringify({ persistedModeAfterReload: 'browser' }));
  const warmStart = performance.now();
  await page.getByRole('button', { name: 'Initialize / Retry' }).click();
  await page.getByText('Ready', { exact: true }).waitFor({ timeout: 120_000 });
  assert.deepEqual(calculations, []);
  console.log(JSON.stringify({ warmInitializationMs: performance.now() - warmStart }));
} finally {
  await browser.close();
}
