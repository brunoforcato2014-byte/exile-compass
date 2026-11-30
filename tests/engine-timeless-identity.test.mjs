import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fingerprintSources } from '../src/engine/runner.ts';

test('bind mount fingerprint changes when a Timeless Jewel archive part changes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pob-fingerprint-'));
  try {
    const jewelDir = join(root, 'src', 'Data', 'TimelessJewelData');
    await mkdir(jewelDir, { recursive: true });
    await mkdir(join(root, 'runtime', 'lua'), { recursive: true });
    const part = join(jewelDir, 'AbyssAmanamu.zip.part0');
    await writeFile(part, 'first');
    const before = await fingerprintSources(root);
    await writeFile(part, 'other');
    const after = await fingerprintSources(root);
    assert.notEqual(after, before);
  } finally { await rm(root, { recursive: true, force: true }); }
});
