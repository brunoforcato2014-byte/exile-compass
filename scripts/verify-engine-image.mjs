import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.env.POB_ROOT;
if (!root) throw new Error('Set POB_ROOT to the reference Path of Building checkout');
const docker = process.env.DOCKER ?? 'docker';
const base = process.env.POB_BASE_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest';
const image = process.env.POB_LINUX_IMAGE ?? 'exile-compass-engine:linux';
const inspect = name => JSON.parse(execFileSync(docker, ['image', 'inspect', name], { encoding: 'utf8', maxBuffer: 10_000_000 }))[0];
const baseInfo = inspect(base), imageInfo = inspect(image);
const baseLayers = baseInfo.RootFS.Layers;
if (baseLayers.some((layer, i) => imageInfo.RootFS.Layers[i] !== layer)) throw new Error('Image does not preserve the reference base layers');
const expected = new Map();
const excluded = new Set(['.git', 'node_modules', '.env', 'settings', 'user', 'cache']);
const included = /\.(lua|json|jsonc|xml|txt|dat|csv)$/i;
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function walk(path) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const file = join(path, entry.name);
    if (excluded.has(entry.name.toLowerCase())) continue;
    if (entry.isDirectory()) await walk(file);
    else if (entry.isFile() && (included.test(file) || (/[/\\]Data[/\\]TimelessJewelData[/\\]/i.test(file) && /\.(zip|zip\.part\d+|bin)$/i.test(file)))) expected.set(`/pob/${relative(root, file).split(sep).join('/')}`, await digest(file));
  }
}
await walk(join(root, 'src'));
await walk(join(root, 'runtime', 'lua'));
expected.set('/adapter/calculate-json.lua', await digest(new URL('../src/engine/calculate-json.lua', import.meta.url)));
const output = execFileSync(docker, ['run', '--rm', '--entrypoint', 'sh', image, '-c', 'find /pob/src /pob/runtime/lua /adapter -type f -print0 | xargs -0 sha256sum'], { encoding: 'utf8', maxBuffer: 20_000_000, timeout: 120_000 });
const actual = new Map(output.trim().split(/\r?\n/).map(line => [line.slice(66), line.slice(0, 64)]));
const differences = [];
for (const [path, hash] of expected) if (actual.get(path) !== hash) differences.push(path);
for (const path of actual.keys()) if (!expected.has(path)) differences.push(`unexpected: ${path}`);
if (differences.length) throw new Error(`Image content differs at ${differences.length} paths: ${differences.slice(0, 12).join(', ')}`);
console.log(JSON.stringify({ baseId: baseInfo.Id, imageId: imageInfo.Id, imageSizeBytes: imageInfo.Size, verifiedFiles: expected.size, verifiedTimelessFiles: [...expected.keys()].filter(path => path.includes('/TimelessJewelData/')).length }));
