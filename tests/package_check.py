"""Offline checks for Workbook's guest package and pinned test engines."""
import hashlib
import json
from pathlib import Path
import subprocess
import tomllib


ROOT = Path(__file__).resolve().parents[1]


def check_lock(folder, guest):
    project = tomllib.loads((folder / 'ziran.toml').read_text())
    lock = json.loads((folder / 'ziran.lock').read_text())
    packages = lock['packages']
    if project['dependencies'] != lock['dependencies']:
        raise ValueError(f'{folder}: stale direct dependencies')
    for name, commit in project['dependencies'].items():
        if packages[name]['commit'] != commit:
            raise ValueError(f'{folder}: wrong direct pin for {name}')
    for name, commit in guest['dependencies'].items():
        if folder != ROOT and name not in packages:
            continue
        if packages[name]['commit'] != commit:
            raise ValueError(f'{folder}: guest pin mismatch for {name}')
    if 'ziran/spreadsheet' not in packages:
        raise ValueError(f'{folder}: missing spreadsheet engine')
    edges = 0
    for name, package in packages.items():
        if package.get('local'):
            raise ValueError(f'{folder}: unpinned package {name}')
        raw = subprocess.check_output(['git', '-C', folder / package['source'],
                                       'show', package['commit'] + ':zx-package.json'])
        manifest = json.loads(raw)
        if manifest['name'] != name or hashlib.sha256(raw).hexdigest() != package['manifest_sha256']:
            raise ValueError(f'{folder}: manifest mismatch for {name}')
        deps = manifest.get('dependencies', {})
        if deps != {key: dep['commit'] for key, dep in package['dependencies'].items()}:
            raise ValueError(f'{folder}: stale dependencies for {name}')
        for dep, commit in deps.items():
            if packages[dep]['commit'] != commit:
                raise ValueError(f'{folder}: conflicting pin for {name} -> {dep}')
        edges += len(deps)
    print(f'{folder.relative_to(ROOT)}: {len(packages)} pinned manifests, {edges} edges')


if __name__ == '__main__':
    guest = json.loads((ROOT / 'zx-package.json').read_text())
    app = tomllib.loads((ROOT / 'ziran.toml').read_text())
    entry = guest['entries']['guest']['source']
    if entry != app['entries']['guest'] or 'ziran/spreadsheet' not in guest['dependencies']:
        raise ValueError('Guest entry or engine dependency mismatch')
    for path in [entry, *guest['assets']]:
        if not (ROOT / path).is_file():
            raise ValueError(f'Missing package file {path}')
    subprocess.run(['git', '-C', ROOT, 'ls-files', '--error-unmatch', '--',
                    entry, *guest['assets']], check=True, stdout=subprocess.DEVNULL)
    for folder in (ROOT, ROOT / 'tests', ROOT / 'tests/candidate'):
        check_lock(folder, guest)
