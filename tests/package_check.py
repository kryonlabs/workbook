"""Offline checks for Workbook's guest package and pinned test engines."""
import hashlib
import json
import os
import re
from pathlib import Path
import subprocess
import tomllib


ROOT = Path(__file__).resolve().parents[1]


def check_lock(folder, guest):
    project = tomllib.loads((folder / 'ziran.toml').read_text())
    lock = json.loads((folder / 'ziran.lock').read_text())
    packages = lock['packages']
    if lock.get('sources') or project.get('sources'):
        raise ValueError(f'{folder}: registry lock required')
    cache = Path(os.environ.get('XDG_CACHE_HOME') or Path.home() / '.cache')
    key = hashlib.sha256(os.fsencode(folder.resolve())).hexdigest()
    stamp = (folder / 'modules/.ziran-installed').read_text().strip()
    if not re.fullmatch('[0-9a-f]{64}', stamp):
        raise ValueError(f'{folder}: invalid install stamp')
    snapshot = cache / 'ziran/projects' / key / 'packages' / stamp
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
        if package.get('local') or package.get('source'):
            raise ValueError(f'{folder}: expected registry package {name}')
        raw = (snapshot / name / 'manifest.json').read_bytes()
        manifest = json.loads(raw)
        if (manifest['name'] != name or manifest['commit'] != package['commit'] or
                hashlib.sha256(raw).hexdigest() != package['manifest_sha256']):
            raise ValueError(f'{folder}: manifest mismatch for {name}')
        if 'build' in package and manifest['toolchain']['commit'] != package['build']:
            raise ValueError(f'{folder}: toolchain mismatch for {name}')
        deps = manifest.get('dependencies', {})
        if deps != package['dependencies']:
            raise ValueError(f'{folder}: stale dependencies for {name}')
        for dep, pin in deps.items():
            if (packages[dep]['commit'] != pin['commit'] or
                    'build' in pin and packages[dep].get('build') != pin['build']):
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
