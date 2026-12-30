"""Generate test inputs without reading saved user documents."""
from cached_fixture import cached_fixture
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from synthetic_workbooks import gnumeric

Path('build').mkdir(exist_ok=True)
lines = []
for symbol in ('linux', 'werkzeug', 'android', 'browser'):
    data = gnumeric(symbol)
    lines.append(f'export const {symbol} = {list(data)};\n')
    if symbol == 'werkzeug':
        Path('build/incoming.gnumeric').write_bytes(data)
Path('build/fixtures.ts').write_text(''.join(lines))

# Use Spreadsheet's shared synthetic pivot fixture with a separate source sheet.
import io
import zipfile
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'ziran/ziran/modules/spreadsheet/tests'))
import pivots
import pivot_layouts

with io.BytesIO() as report:
    pivot_layouts.write_report(report, tabular=True)
    with Path('build/fixtures.ts').open('a') as module:
        module.write(f'export const tabularPivot = {list(report.getvalue())};\n')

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
    for name in ['histogram', 'aggregate', 'treemap', 'cachedTree', 'liveTree', 'unevenTree', 'clearMap', 'noMap', 'regionMap', 'customIcons']:
        data = io.BytesIO()
        if name == 'customIcons':
            fixture(data, custom_rules())
        else:
            fixture(data, '<drawing r:id="r1"/>', name)
        module.write(f'export const {name} = {list(data.getvalue())};\n')

from tables import write as write_table
with Path('build/fixtures.ts').open('a') as module:
    for preset in ('Light11', 'Medium9'):
        table = io.BytesIO()
        write_table(table, style='TableStyle' + preset)
        module.write(f'export const table{preset} = {list(table.getvalue())};\n')

# A third level with sparse parents, quoted text and a trailing gap.
seed = io.BytesIO()
fixture(seed, '<drawing r:id="r1"/>', 'cachedTree')
with zipfile.ZipFile(seed) as source, io.BytesIO() as out:
    with zipfile.ZipFile(out, 'w', compression=zipfile.ZIP_DEFLATED) as package:
        for item in source.namelist():
            data = source.read(item)
            if item == 'xl/charts/c.xml':
                data = data.replace(b'</strDim>', b'<lvl ptCount="3"><pt idx="0">A &amp; B</pt>'
                                    b'<pt idx="1">&quot;Q&quot;</pt></lvl></strDim>')
            package.writestr(item, data)
    with Path('build/fixtures.ts').open('a') as module:
        module.write(f'export const deepTree = {list(out.getvalue())};\n')
