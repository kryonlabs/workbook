"""Run inside Ziran tools/private-app only. Keep both launches in one private home."""
import os
import subprocess
import time

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
for stage in ('saved', 'restarted'):
    app = subprocess.Popen(['stdbuf', '-oL', 'build/screen'], stdout=subprocess.PIPE, text=True)
    try:
        for _ in range(150):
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
    finally:
        app.terminate()
        try:
            text, _ = app.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            app.kill()
            text, _ = app.communicate()
    assert "Four legacy files and pivot verified" in text, text[:500]
    assert f'Workbook XLSX {stage} 642' in text, text[:500]
    print(text.strip())
