import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, rmSync, copyFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = process.env.POB_ROOT;
if (!root) throw new Error('Set POB_ROOT to the local Path of Building checkout');
const docker = process.env.DOCKER ?? 'docker';
const base = process.env.POB_BASE_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest';
const tag = process.env.POB_LINUX_IMAGE ?? 'exile-compass-engine:linux';
const baseId = execFileSync(docker, ['image', 'inspect', base, '--format', '{{.Id}}'], { encoding: 'utf8' }).trim();
const pinnedBase = `exile-compass-base:${baseId.slice(7, 19)}`;
execFileSync(docker, ['tag', baseId, pinnedBase]);
for (const path of ['src/HeadlessWrapper.lua', 'runtime/lua/dkjson.lua']) statSync(join(root, path));
const stage = mkdtempSync(join(tmpdir(), 'exile-compass-engine-'));
const excluded = new Set(['.git', 'node_modules', '.env', 'settings', 'user', 'cache']);
const included = /\.(lua|json|jsonc|xml|txt|dat|csv)$/i;
try {
  for (const path of ['src', 'runtime/lua']) {
    const destination = join(stage, 'pob', path);
    mkdirSync(destination, { recursive: true });
    cpSync(join(root, path), destination, { recursive: true, filter: source => {
      const name = source.split(/[\\/]/).at(-1)?.toLowerCase();
      return !excluded.has(name) && (statSync(source).isDirectory() || included.test(source) || (/[/\\]Data[/\\]TimelessJewelData[/\\]/i.test(source) && /\.(zip|zip\.part\d+|bin)$/i.test(source)));
    } });
  }
  mkdirSync(join(stage, 'adapter'), { recursive: true });
  copyFileSync(new URL('../src/engine/calculate-json.lua', import.meta.url), join(stage, 'adapter/calculate-json.lua'));
  const file = fileURLToPath(new URL('../docker/engine-linux-runtime.Dockerfile', import.meta.url));
  const result = spawnSync(docker, ['build', '-f', file, '--build-arg', `BASE_IMAGE=${pinnedBase}`, '-t', tag, stage], { stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) throw new Error(`Docker build failed: ${result.status ?? result.error}`);
  console.log(JSON.stringify({ tag, baseId, imageId: execFileSync(docker, ['image', 'inspect', tag, '--format', '{{.Id}}'], { encoding: 'utf8' }).trim() }));
} finally { rmSync(stage, { recursive: true, force: true }); }
