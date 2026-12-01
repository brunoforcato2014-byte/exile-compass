"""Partition the pinned PoB snapshot without discarding any calculation data."""
import gzip
import hashlib
import json
import shutil
import sys
import tarfile
from pathlib import Path

work = Path(sys.argv[1]).resolve()
source = work / 'pob'
stage = work / 'stage'
dist = work / 'dist'
packs = dist / 'packs'
if stage.parent != work or not (source / 'src' / 'HeadlessWrapper.lua').is_file():
    raise SystemExit('Unsafe or incomplete work directory')


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def family(name):
    if '.zip' in name:
        return name.split('.zip', 1)[0]
    return name.removesuffix('.bin')


def tree_key(name):
    return tuple(int(part) for part in name.split('_') if part.isdigit())


if len(sys.argv) > 2 and sys.argv[2] == 'finalize':
    manifest = json.loads((dist / 'manifest.json').read_text())
    manifest.pop('version', None)
    for name in ('compass.mjs', 'compass.wasm', 'compass.data'):
        path = dist / name
        manifest['runtime'][name] = {'bytes': path.stat().st_size, 'sha256': digest(path)}
    manifest['version'] = hashlib.sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()[:20]
    (dist / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    releases = work / 'releases'
    releases.mkdir(exist_ok=True)
    release = releases / manifest['version']
    if not release.exists():
        temporary = releases / (manifest['version'] + '.tmp')
        if temporary.exists():
            shutil.rmtree(temporary)
        temporary.mkdir()
        (temporary / 'packs').mkdir()
        for artifact in [dist / name for name in manifest['runtime']]:
            shutil.copyfile(artifact, temporary / artifact.name)
        for entry in manifest['packages'].values():
            artifact = dist / entry['path']
            shutil.copyfile(artifact, temporary / entry['path'])
        shutil.copyfile(dist / 'manifest.json', temporary / 'manifest.json')
        temporary.rename(release)
    for name, expected in list(manifest['runtime'].items()) + [
        (entry['path'], entry) for entry in manifest['packages'].values()
    ]:
        if digest(release / name) != expected['sha256']:
            raise SystemExit(f'Corrupt immutable release: {name}')
    pointer = releases / 'latest.json.tmp'
    pointer.write_text(json.dumps({'version': manifest['version']}))
    pointer.replace(releases / 'latest.json')
    print(json.dumps({'version': manifest['version'], 'runtime': manifest['runtime']}))
    raise SystemExit(0)

if stage.exists():
    shutil.rmtree(stage)
stage.mkdir(parents=True)
packs.mkdir(parents=True, exist_ok=True)
groups = {'game': []}
for path in sorted(source.rglob('*')):
    if not path.is_file():
        continue
    relative = path.relative_to(source).as_posix()
    if relative.startswith('src/TreeData/'):
        parts = relative.split('/')
        group = 'tree-' + parts[2] if path.name in ('tree.lua', 'sprites.lua') and len(parts) > 3 else None
    elif relative.startswith('src/Data/TimelessJewelData/'):
        name = path.name
        group = 'game' if name.endswith('.lua') else 'timeless-' + family(name)
    elif relative.startswith('src/Data/'):
        group = 'game'
    else:
        group = None
    if group is None:
        destination = stage / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)
        continue
    groups.setdefault(group, []).append((path, relative))

packages = {}
for group, files in sorted(groups.items()):
    archive = packs / f'{group}.tar.gz'
    uncompressed = 0
    with archive.open('wb') as output:
        with gzip.GzipFile(fileobj=output, mode='wb', filename='', mtime=0, compresslevel=6) as zipped:
            with tarfile.open(fileobj=zipped, mode='w|') as tar:
                for path, relative in files:
                    info = tarfile.TarInfo(relative)
                    info.size = path.stat().st_size
                    info.mode = 0o644
                    info.mtime = 0
                    with path.open('rb') as content:
                        tar.addfile(info, content)
                    uncompressed += info.size
    packages[group] = {'path': f'packs/{archive.name}', 'sha256': digest(archive),
                       'compressedBytes': archive.stat().st_size, 'uncompressedBytes': uncompressed,
                       'files': len(files)}

trees = [name[5:] for name in packages if name.startswith('tree-')]
manifest = {'schema': 1, 'defaultTree': max(trees, key=tree_key),
            'packages': packages, 'runtime': {}}
(dist / 'manifest.json').write_text(json.dumps(manifest, indent=2))
print(json.dumps({'defaultTree': manifest['defaultTree'], 'packages': packages}))
