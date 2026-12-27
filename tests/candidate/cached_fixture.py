"""Make a workbook whose saved result cannot be obtained by recalculation."""
import hashlib
import io
from pathlib import Path
import sys
import zipfile


def cached_fixture():
    tests = Path(__file__).resolve().parents[4] / 'ziran/ziran/modules/spreadsheet/tests'
    cache = (tests / 'cases/kept.xlsx').read_bytes()
    if hashlib.sha256(cache).hexdigest() != '6a4bfcc03519992e89ab1637b9ea490e10483824b7df38de01422b06a4f16075':
        raise ValueError('Unexpected cached workbook')
    # PDURATION now calculates. Use an unknown function whose input is A1.
    with zipfile.ZipFile(io.BytesIO(cache)) as source, io.BytesIO() as out:
        with zipfile.ZipFile(out, 'w') as package:
            for item in source.namelist():
                data = source.read(item).replace(b'PDURATION(0.025,A1,A2)*0+77', b'SYNTHETICMISSING(A1)')
                package.writestr(zipfile.ZipInfo(item), data, zipfile.ZIP_DEFLATED)
        return out.getvalue()


if __name__ == '__main__':
    Path(sys.argv[1]).write_bytes(cached_fixture())
