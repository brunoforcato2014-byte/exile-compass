import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { requireCompassRelease } from './release.mjs';

const root = resolve(import.meta.dirname, '../..');
const output = resolve(root, 'frontend/dist/frontend/browser');
const { releases, version } = requireCompassRelease();
const destination = resolve(output, 'compass-core-build/releases');
mkdirSync(destination, { recursive: true });
cpSync(resolve(releases, version), resolve(destination, version), { recursive: true, force: true });
cpSync(resolve(releases, 'latest.json'), resolve(destination, 'latest.json'));
writeFileSync(resolve(output, 'runtime-config.js'), 'globalThis.__EXILE_COMPASS_STANDALONE__ = true;\n');
console.log(`Standalone static output: ${output} (Compass Core ${version})`);
