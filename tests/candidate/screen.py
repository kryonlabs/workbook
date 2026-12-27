"""Run inside Ziran tools/private-app only. Keep all launches in one private home."""
import csv
import gzip
from xml.etree import ElementTree
import tempfile
from pathlib import Path
import sys
import os
import subprocess
import time

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
command = ['build/screen']
if sys.argv[1:] == ['--zx']:
    os.environ['XDG_CACHE_HOME'] = str(Path('build/test-cache').resolve())
    os.environ['ZIRAN_ROOT'] = str(Path('../../../../ziran/ziran').resolve())
    command = ['../../../../ziran/ziran/build/ziran-compile', 'run', 'build/screen.zx']


def keys(*args):
    return subprocess.check_output(['xdotool', *args], timeout=20, text=True).strip()


def pick(window, save, path=None):
    keys('windowfocus', '--sync', window)
    keys('key', '--delay', '70', 'ctrl+s' if save else 'ctrl+o')
    title = 'Save a copy' if save else 'Open workbook'
    chooser = keys('search', '--onlyvisible', '--sync', '--name', '^' + title + '$').splitlines()[0]
    keys('windowfocus', '--sync', chooser)
    time.sleep(0.35)
    if path:
        if save:
            keys('key', 'ctrl+a')
            keys('type', '--delay', '20', str(path))
        else:
            # The private home contains just the incoming workbook.
            keys('key', 'alt+Home')
            time.sleep(0.6)
            keys('key', 'Home')
        time.sleep(0.4)
        keys('key', 'Return')
    else:
        keys('key', 'Escape')
    for _ in range(80):
        if subprocess.run(['xdotool', 'getwindowname', chooser], capture_output=True, timeout=2).returncode:
            time.sleep(0.45)
            return
        time.sleep(0.1)
    raise RuntimeError('Picker stayed open')


def transfers(window):
    source = Path.home() / 'incoming.gnumeric'
    destination = Path.home() / 'chosen.gnumeric'
    content = Path('build/incoming.gnumeric').read_bytes()
    source.write_bytes(content)
    pick(window, False)
    pick(window, False, source)
    keys('windowfocus', '--sync', window)
    keys('key', '--delay', '80', '3', '2', 'Return')
    pick(window, True)
    assert not destination.exists()
    pick(window, True, destination)
    for _ in range(40):
        if destination.exists():
            break
        time.sleep(0.1)
    assert source.read_bytes() == content
    xml = gzip.decompress(destination.read_bytes())
    assert b'gnm:Version' not in xml and b'ziran-lang.org/spreadsheet/' not in xml
    cells = ElementTree.fromstring(xml).findall('.//{http://www.gnumeric.org/v10.dtd}Cell')
    assert [cell.text for cell in cells] == ['32', '=A1*2', 'hello']
    print('GTK open, edit, save, cancellation and unchanged source passed')
    keys('windowfocus', '--sync', window)
    keys('key', '--delay', '70', 'ctrl+p')
    dialog = keys('search', '--onlyvisible', '--sync', '--name', '^Print$').splitlines()[0]
    keys('windowfocus', '--sync', dialog)
    keys('key', 'Escape')
    time.sleep(0.5)
    assert subprocess.run(['xdotool', 'getwindowname', dialog], capture_output=True).returncode
    print('GTK print dialog opened and cancelled')


def preview():
    for title in ('Open workbook', 'Save a copy'):
        chooser = keys('search', '--onlyvisible', '--sync', '--name', '^' + title + '$').splitlines()[0]
        keys('windowfocus', '--sync', chooser)
        time.sleep(0.45)
        keys('key', 'Escape')
    for _ in range(80):
        if output.exists() and '666' in output.read_text():
            break
        time.sleep(0.15)
    assert '333' in output.read_text() and '666' in output.read_text()
    print('GTK preview PDF contains the pending edit and recalculated total')


def library():
    paths = [path for key in ('ZX_NAMESPACE_ROOT', 'XDG_DATA_HOME')
             for path in Path(os.environ[key]).rglob('acceptance.xlsx')]
    assert len(paths) == 1, paths
    return paths[0].parent


def exchange():
    # Run the installed converter on the exact synthetic files that Workbook
    # wrote. Replace only the private acceptance copies, between processes.
    folder = library()
    with tempfile.TemporaryDirectory() as temp:
        for stem in ('werkzeug', 'linux', 'android', 'browser'):
            name = stem + '.gnumeric'
            expected = '642hello' if stem == 'werkzeug' else 'BreadMilk'
            source = folder / name
            edited = Path(temp) / name
            table = edited.with_suffix('.csv')
            subprocess.run(['ssconvert', '--set', 'A8==A2&A3', '--recalc', source, edited],
                           check=True, timeout=15)
            subprocess.run(['ssconvert', '--recalc', edited, table], check=True, timeout=15)
            with table.open(newline='') as stream:
                rows = list(csv.reader(stream))
            assert rows[7][0] == expected, rows[7][0]
            if name == 'linux.gnumeric':
                assert rows[4][3] == '21.45' and rows[5][1] == '=IF(D5>20,"yes","no")', rows[:6]
            source.write_bytes(edited.read_bytes())
    (folder / 'test-gnumeric').touch()
    print('Gnumeric reopened, recalculated and edited four private saves')


for stage in ('saved', 'restarted', 'dialogs'):
    if stage == 'dialogs':
        (library() / 'test-dialogs').touch()
        # Read the actual GTK preview PDF without submitting a print job.
        output = Path.home() / 'preview.txt'
        settings = Path(os.environ['XDG_CONFIG_HOME']) / 'gtk-3.0'
        settings.mkdir(parents=True, exist_ok=True)
        (settings / 'settings.ini').write_text(
            f'[Settings]\ngtk-print-preview-command=pdftotext %f "{output}"\n')
    app = subprocess.Popen(['stdbuf', '-oL', *command], stdout=subprocess.PIPE, text=True)
    try:
        for _ in range(600):
            if app.poll() is not None:
                raise RuntimeError(f'Workbook exited with {app.returncode}: {app.stdout.read()[:300]}')
            result = subprocess.run(['xdotool', 'search', '--onlyvisible', '--name', '^Workbook acceptance$'],
                                    stdout=subprocess.PIPE, text=True)
            if result.returncode == 0:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError('Workbook window did not appear')
        time.sleep(1)
        subprocess.run(['import', '-window', result.stdout.splitlines()[0], f'build/{stage}.png'], check=True)
        if stage == 'dialogs':
            preview()
        if stage == 'restarted':
            transfers(result.stdout.splitlines()[0])
    finally:
        app.terminate()
        try:
            text, _ = app.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            app.kill()
            text, _ = app.communicate()
    assert "Four Gnumeric files and pivot verified" in text, text[:500]
    if stage == 'dialogs':
        assert 'Both file dialogs cancelled with edit pending' in text, text[:500]
    else:
        assert f'Workbook XLSX {stage} 642' in text, text[:500]
    print(text.strip())
    if stage == 'saved':
        exchange()
