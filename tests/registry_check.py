"""Read-only preflight for switching Workbook from source to registry pins."""
from pathlib import Path
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1] / 'ziran/ziran/tools/packages'))
import manifest
import registry
import zxpm


def check_dependencies(client, pins):
    missing = []
    for name, pin in sorted(pins.items()):
        owner, package = name.split('/')
        commit, build = manifest.split_version(pin)
        version = zxpm.pinned_version(client, owner, package, commit, build)
        row = client.latest_row(owner, package)
        if row and client.row_version(row) == version:
            client.pinned_manifest_bytes(owner, package, row)
            continue
        data = client.get_file(owner, package, version, 'manifest.json')
        if data is None:
            missing.append(f'{name}@{version}')
            continue
        publication = client.parse_manifest(data, name)
        conflict = zxpm.version_manifest_conflict(version, publication, name)
        if conflict:
            raise ValueError(f'{name}: {conflict}')
    return missing


if __name__ == '__main__':
    pins = tomllib.loads((ROOT / 'ziran.toml').read_text())['dependencies']
    missing = check_dependencies(registry.Registry(), pins)
    if missing:
        print('Unresolved direct registry pins:', *missing, sep='\n', flush=True)
        sys.exit(f'{len(missing)} of {len(pins)} direct pins unavailable')
    print(f'All {len(pins)} direct registry manifests resolved')
