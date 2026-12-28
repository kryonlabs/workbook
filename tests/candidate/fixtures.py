"""Embed only the four made-up reference documents described in workbook-evidence.md."""
from cached_fixture import cached_fixture
import hashlib
import gzip
import os
from pathlib import Path

data_home = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share')
SAMPLES = Path(os.environ.get('WORKBOOK_SAMPLES') or data_home / 'harmony/plan-reference/reference/workbook-engine/samples')
FILES = [
    ('linux', 'linux.gnumeric', '4202f35bbd432bd0d8dd997a736f7a3388adf6068e804dbbe2ff58a4ea6882d6'),
    ('werkzeug', 'werkzeug.gnumeric', '9232dd1981ed5689b5ea9c432a07efc39fe68f4846e4caebb1a20ca1ce269bd8'),
    ('android', 'android.gnumeric', '6fc5b2763220f70e88e15f5dcd105cf8d4a60a699e074f022047138606da4440'),
    ('browser', 'browser.gnumeric', '6fc5b2763220f70e88e15f5dcd105cf8d4a60a699e074f022047138606da4440'),
]
Path('build').mkdir(exist_ok=True)
lines = []
for symbol, name, digest in FILES:
    with (SAMPLES / 'gnumeric' / name).open('rb') as sample:
        data = sample.read(65537)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f'Unexpected reference file {name}')
    xml = gzip.decompress(data)
    if any(marker in xml for marker in (b'gnm:Version', b'ziran-lang.org/spreadsheet/', b'ResultInputs=', b'ArrayResult')):
        raise ValueError(f'Unexpected writer metadata in {name}')
    lines.append(f'export const {symbol} = {list(data)};\n')
    if symbol == 'werkzeug':
        Path('build/incoming.gnumeric').write_bytes(data)
Path('build/fixtures.ts').write_text(''.join(lines))

# Use Spreadsheet's shared synthetic pivot fixture with a separate source sheet.
import io
import sys
import zipfile
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'ziran/ziran/modules/spreadsheet/tests'))
import pivots

seed = io.BytesIO()
pivots.write_book(seed, True, 'present', source_sheet='Inputs')
with zipfile.ZipFile(seed) as source, io.BytesIO() as out:
    with zipfile.ZipFile(out, 'w', compression=zipfile.ZIP_DEFLATED) as package:
        for item in source.namelist():
            package.writestr(zipfile.ZipInfo(item), source.read(item), zipfile.ZIP_DEFLATED)
    with Path('build/fixtures.ts').open('a') as module:
        module.write(f'export const pivot = {list(out.getvalue())};\n')

# Exercise the sparse conditional rule through the real browser transfer path.
import hostile
with zipfile.ZipFile('build/rule-with-areas.xlsx', 'w', compression=zipfile.ZIP_DEFLATED) as package:
    for name, content in hostile.XLSX['rule-with-areas'].items():
        package.writestr(name, content)

with Path('build/fixtures.ts').open('a') as module:
    module.write(f'export const cached = {list(cached_fixture())};\n')

from excel_extensions import fixture, wrapped_rules, custom_rules
waterfall = io.BytesIO()
fixture(waterfall, '<drawing r:id="r1"/>', 'live')
missing = io.BytesIO()
fixture(missing, '<drawing r:id="r1"/>', 'cached')
with Path('build/fixtures.ts').open('a') as module:
    module.write(f'export const missingSource = {list(missing.getvalue())};\n')
    module.write(f'export const extendedRules = {list(wrapped_rules())};\n')
    module.write(f'export const waterfall = {list(waterfall.getvalue())};\n')

with Path('build/fixtures.ts').open('a') as module:
    for name in ['histogram', 'aggregate', 'treemap', 'cachedTree', 'clearMap', 'noMap', 'regionMap', 'customIcons']:
        data = io.BytesIO()
        if name == 'customIcons':
            fixture(data, custom_rules())
        else:
            fixture(data, '<drawing r:id="r1"/>', name)
        module.write(f'export const {name} = {list(data.getvalue())};\n')
