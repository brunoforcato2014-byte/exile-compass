import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { openPackageStore, packagesForXml } from './package-loader.js';

export async function loadNodeRuntime(dist) {
  const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
  const { default: createRuntime } = await import(pathToFileURL(join(dist, 'compass.mjs')));
  const runtime = await createRuntime({ locateFile: name => join(dist, name) });
  const base = pathToFileURL(`${dist.replaceAll('\\', '/')}/`);
  const store = await openPackageStore(manifest, base, async url =>
    new Response(readFileSync(fileURLToPath(url)), { status: 200 }));
  await store.load(runtime, 'game');
  await store.load(runtime, `tree-${manifest.defaultTree}`);
  if (runtime._compass_initialize() !== 0) throw new Error('WASM initialization failed');
  return { runtime, async prepare(xml) {
    for (const id of packagesForXml(xml, manifest)) await store.load(runtime, id);
  } };
}
