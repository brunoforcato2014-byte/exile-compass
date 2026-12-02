import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';

export function requireCompassRelease() {
  const releases = resolve(process.env.COMPASS_CORE_RELEASES || 'D:/Meu/compass-core-build/releases');
  try {
    const pointer = JSON.parse(readFileSync(resolve(releases, 'latest.json'), 'utf8'));
    const version = pointer.version;
    if (typeof version !== 'string' || !/^[a-f0-9]{20}$/.test(version)) throw new Error('latest.json has no valid version');
    const directory = resolve(releases, version);
    const manifest = JSON.parse(readFileSync(resolve(directory, 'manifest.json'), 'utf8'));
    if (manifest.version !== version) throw new Error('manifest version differs from latest.json');
    const files = [
      ...Object.entries(manifest.runtime || {}).map(([path, details]) => [path, details.bytes]),
      ...Object.values(manifest.packages || {}).map(details => [details.path, details.compressedBytes]),
    ];
    if (!files.length || !manifest.runtime?.['compass.wasm'] || !manifest.packages?.game)
      throw new Error('manifest is missing the WASM runtime or essential game data');
    for (const [path, bytes] of files) {
      const fullPath = resolve(directory, path);
      if (!fullPath.startsWith(directory + sep) || !existsSync(fullPath) || statSync(fullPath).size !== bytes)
        throw new Error(`missing or incomplete artifact: ${path}`);
    }
    return { releases, directory, version, fileCount: files.length };
  } catch (cause) {
    throw new Error(`Compass Core WASM release unavailable in ${releases}. Build the experimental runtime first (experimental/compass-core/README.md), or set COMPASS_CORE_RELEASES. Detail: ${cause.message}`);
  }
}
