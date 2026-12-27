"""Run Spreadsheet's synthetic hostile corpus in the locked candidate on ZX and web."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

sdk = Path('../../../../ziran/ziran').resolve()
compiler = Path(os.environ.get('ZIRAN_COMPILER', sdk / 'ziran'))
tests = sdk / 'modules/spreadsheet/tests'
sys.path.insert(0, str(tests))
import hostile


def run(*command):
    result = subprocess.run(command, check=True, timeout=300, stdout=subprocess.PIPE, text=True)
    print(result.stdout, end='', flush=True)
    return result.stdout.splitlines()


def decisions(lines, cases):
    expected = [path.name for path in cases]
    if [line for line in lines if line in expected] != expected:
        raise ValueError('Incomplete or reordered corpus')
    refused = {line.split(' ', 2)[1] for line in lines if line.startswith('Refused ')}
    counts = {'opened': len(expected) - len(refused), 'refused': len(refused)}
    if not refused.issubset(expected) or not any(
            line.startswith('{"opened"') and json.loads(line) == counts for line in lines):
        raise ValueError('Missing or inconsistent corpus totals')
    return refused


Path('build/web').mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as folder:
    cases = hostile.write(Path(folder))
    with Path('build/limits-inputs.ts').open('w') as out:
        out.write('export const cases = [\n')
        for path in cases:
            # Bounded source literals keep the same compressed input on both targets.
            encoded = path.read_bytes().hex()
            chunks = [encoded[i:i + 8192] for i in range(0, len(encoded), 8192)]
            out.write(f'  {{ name: "{path.name}", parts: {chunks} }},\n')
        out.write('];\n')
print(f'Checking {len(cases)} inputs per engine', flush=True)
run(compiler, 'build', 'benchmarks/limits.ts', '--target', 'zx', '-o', 'build/limits.zx')
zx = decisions(run(compiler, 'run', 'build/limits.zx'), cases)
run(compiler, 'build', 'build/limits.zx', '--target', 'web', '-o', 'build/web/limits')
web = decisions(run('node', tests / 'browser.ts', 'build/web/limits'), cases)
if zx != web:
    raise ValueError(f'Only ZX refused {sorted(zx - web)}, only Chromium refused {sorted(web - zx)}')
print(f'ZX and Chromium agreed on {len(cases)} open or refuse decisions')
