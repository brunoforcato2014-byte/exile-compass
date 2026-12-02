import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const destination = resolve(root, 'frontend/public/compass-core');
mkdirSync(destination, { recursive: true });
for (const name of ['worker.js', 'package-loader.js', 'runtime-assets.js', 'variants.js']) {
  copyFileSync(resolve(root, 'experimental/compass-core', name), resolve(destination, name));
}
