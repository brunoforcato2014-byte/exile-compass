import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { requireCompassRelease } from '../frontend/scripts/release.mjs';
import { createStandaloneHandler } from './standalone-server.mjs';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'frontend/dist/frontend/browser');
let release;
try { release = requireCompassRelease(); }
catch (cause) { console.error(cause.message); process.exit(1); }
const { version, fileCount } = release;
console.log(`Compass Core release ${version} available (${fileCount} artifacts).`);
const build = spawnSync('npm', ['run', 'build:standalone', '--prefix', resolve(root, 'frontend')], {
  cwd: root, stdio: 'inherit', shell: process.platform === 'win32',
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status || 1);

const port = Number(process.env.STANDALONE_PORT || 4202);
createServer(createStandaloneHandler(output)).listen(port, () => console.log(`Standalone Angular ready at http://localhost:${port}/ (no API or Docker).`));
