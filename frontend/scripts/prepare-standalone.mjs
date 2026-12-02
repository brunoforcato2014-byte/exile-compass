import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const output = resolve(root, 'frontend/dist/frontend/browser');
const releases = resolve(process.env.COMPASS_CORE_RELEASES || 'D:/Meu/compass-core-build/releases');
const pointer = JSON.parse(readFileSync(resolve(releases, 'latest.json'), 'utf8'));
const version = pointer.version;
if (!/^[a-f0-9]{20}$/.test(version) || !existsSync(resolve(releases, version, 'manifest.json')))
  throw new Error('A valid versioned Compass Core release is required');
const destination = resolve(output, 'compass-core-build/releases');
mkdirSync(destination, { recursive: true });
cpSync(resolve(releases, version), resolve(destination, version), { recursive: true, force: true });
cpSync(resolve(releases, 'latest.json'), resolve(destination, 'latest.json'));
writeFileSync(resolve(output, 'runtime-config.js'), 'globalThis.__EXILE_COMPASS_STANDALONE__ = true;\n');
console.log(`Standalone static output: ${output} (Compass Core ${version})`);
