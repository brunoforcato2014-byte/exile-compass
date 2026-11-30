import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
test('JSON engine adapter is kept separate from PoB sources', () => {
  assert.equal(existsSync('src/engine/calculate-json.lua'), true);
  assert.equal(existsSync('src/engine/runner.ts'), true);
});
