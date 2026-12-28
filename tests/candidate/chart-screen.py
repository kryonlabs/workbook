"""From tests/candidate, sdk=../../../../ziran/ziran

$sdk/node_modules/.bin/tsc -p chart-tsconfig.json
ZIRAN_DISTRIBUTION=direct $sdk/ziran build chart-screen.tsx --target zx -o build/chart-screen.zx
$sdk/ziran build build/chart-screen.zx --target native -o build/chart-screen
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 $sdk/tools/private-app python3 chart-screen.py

python3 fixtures.py
ZIRAN_DISTRIBUTION=direct $sdk/ziran build chart-special.tsx --target zx -o build/chart-special.zx
$sdk/ziran build build/chart-special.zx --target native -o build/chart-special
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 $sdk/tools/private-app python3 chart-screen.py --special

samples="${WORKBOOK_SAMPLES:-${XDG_DATA_HOME:-$HOME/.local/share}/harmony/plan-reference/reference/workbook-engine/samples}"
python3 surface-input.py
ZIRAN_DISTRIBUTION=direct $sdk/ziran build chart-import.tsx --target zx -o build/chart-import.zx
$sdk/ziran build build/chart-import.zx --target native -o build/chart-import
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 $sdk/tools/private-app python3 chart-screen.py --import < "$samples/charts/charts.xlsx"

ZIRAN_DISTRIBUTION=direct $sdk/ziran build chart-grid.tsx --target zx -o build/chart-grid.zx
$sdk/ziran build build/chart-grid.zx --target native -o build/chart-grid
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 $sdk/tools/private-app python3 chart-screen.py --grid < "$samples/charts/charts.xlsx"
"""
import os
import sys
from pathlib import Path
import subprocess
import time
from PIL import Image

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
zx = '--zx' in sys.argv
if zx:
    sys.argv.remove('--zx')
entry = {('--grid',): 'chart-grid', (): 'chart-screen', ('--import',): 'chart-import', ('--special',): 'chart-special'}[tuple(sys.argv[1:])]
if entry in ('chart-import', 'chart-grid'):
    folder = Path(os.environ['XDG_DATA_HOME']) / 'ziran/libraries/workbook-chart-import'
    folder.mkdir(parents=True, mode=0o700)
    (folder / 'charts.xlsx').write_bytes(sys.stdin.buffer.read(262145))
if entry == 'chart-import':
    (folder / 'surfaces.xlsx').write_bytes(Path('build/surfaces.xlsx').read_bytes())
command = ['build/' + entry]
if zx:
    os.environ['XDG_CACHE_HOME'] = str(Path('build/test-cache').resolve())
    os.environ['ZIRAN_ROOT'] = str(Path('../../../../ziran/ziran').resolve())
    command = ['../../../../ziran/ziran/build/ziran-compile', 'run', 'build/' + entry + '.zx']
app = subprocess.Popen(command)
try:
    for _ in range(150):
        if app.poll() is not None:
            raise RuntimeError(f'Chart window exited with {app.returncode}')
        window = subprocess.run(['xdotool', 'search', '--onlyvisible', '--name', '^Workbook chart acceptance$'],
                                capture_output=True, text=True)
        if window.returncode == 0:
            break
        time.sleep(0.1)
    else:
        raise RuntimeError('Chart window did not appear')
    time.sleep(1)
    subprocess.run(['import', '-window', window.stdout.splitlines()[0], f'build/{entry}.png'], check=True, timeout=8)
finally:
    app.terminate()
    try:
        app.wait(timeout=5)
    except subprocess.TimeoutExpired:
        app.kill()
        app.wait()

# Sample the actual Linux window. Allow antialiasing at stroke edges, without
# relying on exact glyph outlines or a stored reference bitmap.
image = Image.open(f'build/{entry}.png').convert('RGB')
if entry == "chart-special":
    assert image.size == (1280, 1020)
    # Synthetic adjacent countries have values 7, -3 and 2.
    colors = [image.getpixel((x, 930)) for x in (75, 200, 325)]
    assert colors == [(22, 78, 128), (204, 232, 239), (80, 168, 197)], colors
    assert image.getpixel((1083, 200)) == (22, 105, 156)
    assert image.getpixel((1126, 60)) == (197, 83, 40)
    assert image.getpixel((1177, 200)) == (114, 129, 149)
    assert image.getpixel((1220, 80)) == (22, 105, 156)
    assert image.getpixel((1126, 200)) == image.getpixel((1220, 200)) == (255, 255, 255)
    assert image.getpixel((1050, 300)) == (198, 60, 51)
    assert image.getpixel((1200, 300)) == (219, 228, 237)
    gold = [sum(p == (255, 195, 40) for p in image.crop((x, 320, x+40, 360)).getdata())
            for x in (1010, 1050, 1090)]
    assert gold[0] == 0 and 100 < gold[1] < gold[2] * .65 and gold[2] > 300, gold

    def colored(rect):
        return sum(max(p)-min(p) > 50 for p in image.crop(rect).getdata())

    assert image.getpixel((1150, 338)) == (198, 60, 51)
    assert image.getpixel((1190, 343)) == (35, 134, 78)
    assert image.getpixel((1238, 338)) == (38, 55, 70)
    assert image.getpixel((1020, 370)) == (198, 60, 51)
    assert image.getpixel((1040, 370)) == (23, 23, 23)
    assert image.getpixel((1063, 367)) == (38, 55, 70)
    assert image.getpixel((1057, 373)) == (255, 255, 255)
    for i in range(6):
        x, y = 1005 + 135 * (i % 2), 380 + (i // 2) * 160
        assert colored((x+38, y+12, x+110, y+122)) > 250, i
    # HLC has a tick on the right only. OHLC adds the open on the left.
    assert colored((86, 105, 94, 111)) and not colored((72, 105, 80, 111))
    assert colored((573, 188, 581, 196)) and colored((586, 105, 594, 111))
    assert colored((641, 84, 649, 90)) and colored((654, 168, 662, 174))
    assert not colored((708, 60, 732, 240)), 'Missing open must leave a gap'
    # Filled contour and projected peak share the height palette.
    assert image.getpixel((210, 440)) == image.getpixel((220, 685)) == (207, 84, 44)
    assert image.getpixel((60, 350)) == (36, 82, 146)
    assert 900 < colored((549, 335, 975, 545)) < 8000
    assert colored((50, 665, 391, 835)) > 20000
    wire = list(image.crop((549, 665, 975, 835)).getdata())
    assert 500 < sum(max(p) < 190 for p in wire) < 5000
    assert not colored((549, 665, 975, 835))
    print('HLC, OHLC, contours, projected surface, wireframe, eight ChartEx layouts, data bars and ratings passed')
    sys.exit(0)
assert image.size == (1200, 900)
if entry == "chart-grid":
    # The combo chart starts at B2. Verify both series in the plot, a white
    # chart background and the uninterrupted editor grid beyond its right edge.
    area = list(image.crop((197, 260, 843, 461)).getdata())
    assert sum(b-r > 80 for r, g, b in area) > 45000
    assert sum(r-b > 70 for r, g, b in area) > 300
    assert image.getpixel((327, 227)) == (255, 255, 255)
    assert image.getpixel((999, 227)) != (255, 255, 255)
    print("Imported chart mounted in Workbook grid")
    sys.exit(0)
if entry == 'chart-import':
    for row in range(3):
        for col in range(3):
            x, y = col * 400, row * 300
            pixels = image.crop((x+55, y+50, x+335, y+200)).getdata()
            ink = sum(max(rgb)-min(rgb) > 55 for rgb in pixels)
            assert ink > 300, (row, col, ink)
    # Both imported plots must be visible inside the same axes, away from the legend.
    combo = list(image.crop((66, 60, 249, 154)).getdata())
    assert sum(b-r > 80 for r, g, b in combo) > 5000
    assert sum(r-b > 70 for r, g, b in combo) > 80
    for x in (347, 747):
        assert image.getpixel((x, 793)) == (155, 82, 53), 'Missing eighth legend item'
    print('Workbook XLSX chart import and rendering passed for nine sheets')
    sys.exit(0)
blue, orange = (22, 105, 156), (197, 83, 40)
white = (255, 255, 255)


def count(rect, color):
    return sum(max(abs(a - b) for a, b in zip(pixel, color)) < 35
               for pixel in image.crop(rect).getdata())


def mark(x, y, color=blue, radius=5):
    return count((x-radius, y-radius, x+radius+1, y+radius+1), color)


def text(rect):
    return sum(max(pixel) < 130 for pixel in image.crop(rect).getdata()) > 10


# Point-to-pixel translation, zoom, gutters and headings for all nine frames.
for row in range(3):
    for col in range(3):
        x, y = col * 400, row * 300
        assert image.getpixel((x+4, y+10)) == (219, 228, 237)
        assert image.getpixel((x+5, y+10)) == white
        assert text((x+140, y+6, x+260, y+28)), (row, col)

# Secondary logarithmic axis, top categories and hollow markers centered on columns.
for x, y in [(99, 172), (166, 130), (233, 172), (300, 87)]:
    assert mark(x, 205) > 90 and mark(x, y, orange, 7) > 20, (x, y)
    assert image.getpixel((x, y)) == white
assert text((80, 62, 320, 80)) and text((337, 95, 390, 205))
assert mark(158, 282) > 60 and mark(212, 282, orange) > 60
# Reversed horizontal bars, visible ticks and right legend.
assert mark(680, 67) > 90 and not mark(560, 67) and mark(560, 210) > 90
assert text((460, 246, 700, 263)) and mark(736, 162) > 60
# The fit at February is separate from the observation. No endpoint marker.
assert mark(970, 161) and mark(970, 118, blue, 7) > 15
assert 0 < mark(870, 186) < 35 and mark(983, 42) > 60
assert mark(260, 520, blue, 20) > 1500 and not text((75, 584, 380, 595))
# Log decades, connected first segment, gap before the last point and trend.
assert text((460, 523, 785, 541)) and mark(527, 481) and mark(587, 395)
assert mark(557, 438) and not mark(648, 386) and mark(648, 398)
# Four times the source area doubles the radius. The legend is on the left.
assert mark(830, 462) > 60
small, large = mark(994, 500, blue, 30), mark(1038, 402, blue, 30)
assert 3.7 < large / small < 4.4, (small, large)
for x, y in [(200, 751), (558, 763)]:
    for color in [blue, orange, (33, 129, 102), (128, 86, 174)]:
        assert count((x-120, y-120, x+120, y+120), color) > 2000
assert mark(200, 751, orange, 15) and not mark(558, 763, orange, 30)
assert mark(1000, 685) and mark(928, 775) and mark(1000, 865) and mark(1063, 775)
print('Workbook chart acceptance passed for nine plots, axes, legends and overlays')
