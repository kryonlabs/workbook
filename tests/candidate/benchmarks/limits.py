"""Run Spreadsheet's synthetic hostile corpus in the locked candidate on ZX and web."""
from pathlib import Path
import subprocess
import sys
import tempfile

sdk = Path('../../../../ziran').resolve()
tests = sdk / 'modules/spreadsheet/tests'
sys.path.insert(0, str(tests))
import hostile


def run(*command):
    subprocess.run(command, check=True, timeout=300)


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
run(sdk / 'ziran', 'build', 'benchmarks/limits.ts', '--target', 'zx', '-o', 'build/limits.zx')
run(sdk / 'ziran', 'run', 'build/limits.zx')
run(sdk / 'ziran', 'build', 'build/limits.zx', '--target', 'web', '-o', 'build/web/limits')
run('node', tests / 'browser.ts', 'build/web/limits')
