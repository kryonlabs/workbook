"""Embed only the four made-up reference documents described in workbook-evidence.md."""
import hashlib
import json
from pathlib import Path

SAMPLES = Path.home() / 'plans/reference/workbook-engine/samples'
FILES = [
    ('linux', 'linux-workbook.gnumeric', '4d9a3645da3623b86038919c473b8b9c8637f4a8d8234a098502669323bf2952'),
    ('old', 'werkzeug-0.4.7-workbook.gnumeric', '0f444098395287c92fca248138ec55463287f7de0b70e898ab41adfcd4c9c6be'),
    ('android', 'android-workbook.json', '13b2d99a85415b55363f41d7af92ef7d9572029adcda42e45e996bbb531c866a'),
    ('browser', 'browser-localstorage.json', 'e5b57750fdd0f57dbdc51baa7a2808e36fd3a42b6cf3a53b5d9919cb50f3a31d'),
]
lines = []
for symbol, name, digest in FILES:
    with (SAMPLES / name).open('rb') as sample:
        data = sample.read(65537)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f'Unexpected reference file {name}')
    value = json.dumps(data.decode(), ensure_ascii=False) if name.endswith('.json') else str(list(data))
    lines.append(f'export const {symbol} = {value};\n')
Path('build').mkdir(exist_ok=True)
Path('build/fixtures.ts').write_text(''.join(lines))

# Use Spreadsheet's shared synthetic pivot fixture with a separate source sheet.
import io
import sys
import zipfile
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'ziran/modules/spreadsheet/tests'))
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

# Tiny synthetic unsupported-function and dependent-value fixture.
cache = (Path(pivots.__file__).parent / 'cases/kept.xlsx').read_bytes()
if hashlib.sha256(cache).hexdigest() != '6a4bfcc03519992e89ab1637b9ea490e10483824b7df38de01422b06a4f16075':
    raise ValueError('Unexpected cached workbook')
# PDURATION now calculates. Use a deliberately unknown function so that 77
# can only have come from the file, then invalidate it by changing A1.
with zipfile.ZipFile(io.BytesIO(cache)) as source, io.BytesIO() as out:
    with zipfile.ZipFile(out, 'w', compression=zipfile.ZIP_DEFLATED) as package:
        for item in source.namelist():
            data = source.read(item).replace(b'PDURATION(0.025,A1,A2)*0+77', b'SYNTHETICMISSING(A1)')
            package.writestr(zipfile.ZipInfo(item), data, zipfile.ZIP_DEFLATED)
    with Path('build/fixtures.ts').open('a') as module:
        module.write(f'export const cached = {list(out.getvalue())};\n')
