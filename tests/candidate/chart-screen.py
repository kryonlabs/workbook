"""From tests/candidate, sdk=../../../../ziran

$sdk/node_modules/.bin/tsc -p chart-tsconfig.json
ZIRAN_DISTRIBUTION=direct $sdk/ziran build chart-screen.tsx --target zx -o build/chart-screen.zx
$sdk/ziran build build/chart-screen.zx --target native -o build/chart-screen
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 $sdk/tools/private-app python3 chart-screen.py

ZIRAN_DISTRIBUTION=direct $sdk/ziran build chart-import.tsx --target zx -o build/chart-import.zx
$sdk/ziran build build/chart-import.zx --target native -o build/chart-import
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 $sdk/tools/private-app python3 chart-screen.py --import < ~/plans/reference/workbook-engine/samples/charts/charts.xlsx
"""
import os
import sys
from pathlib import Path
import subprocess
import time
from PIL import Image

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
entry = 'chart-import' if sys.argv[1:] == ['--import'] else 'chart-screen'
if entry == 'chart-import':
    folder = Path(os.environ['XDG_DATA_HOME']) / 'ziran/libraries/workbook-chart-import'
    folder.mkdir(parents=True, mode=0o700)
    (folder / 'charts.xlsx').write_bytes(sys.stdin.buffer.read(262145))
app = subprocess.Popen(['build/' + entry])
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
    subprocess.run(['import', '-window', window.stdout.splitlines()[0], f'build/{entry}.png'], check=True)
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
assert image.size == (1200, 900)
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
