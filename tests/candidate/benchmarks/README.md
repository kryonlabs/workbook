# Large sheet and allocation limit

From `tests/candidate` after installing the locked dependencies, run

    python3 benchmarks/inputs.py
    sdk=../../../../ziran/ziran
    "$sdk/ziran" build benchmarks/large.ts --target zx -o build/large.zx
    "$sdk/ziran" run build/large.zx
    mkdir -p build/web
    "$sdk/ziran" build build/large.zx --target web -o build/web/large
    TMPDIR=/tmp node "$sdk/modules/spreadsheet/tests/browser.ts" build/web/large

The first ODS requests 524,288,000 formula cells. The expected size error
must precede a successful 25,000 by 4 numeric import in the same process.
The test sums the whole range, changes the last cell and verifies the updated
sum and formula after saving and reopening. It tests the expansion guard,
without requiring the machine to exhaust its available memory.

Single local runs with Spreadsheet `5d974a4` produced a 230,446-byte ODS.
Times are elapsed milliseconds measured inside the app. Open reads a compact
repeated row. Reopen reads the expanded document written by the engine.

| Runtime | Open | Sum and edit | Save and free | Reopen, check and free |
| --- | ---: | ---: | ---: | ---: |
| ZX on Linux | 107 | 198 | 3488 | 5525 |
| Chromium | 61 | 106 | 1065 | 2616 |

## Damaged and oversized files

From `tests/candidate`, run `TMPDIR=/tmp python3 benchmarks/limits.py`. The
short temporary path leaves room for Chromium’s profile socket. The test uses
all 38 synthetic inputs from Spreadsheet’s `tests/hostile.py`. It requires
both hosts to process every file in order, make the same decision for each
one and open `rule-with-areas.xlsx`. `screen.mjs` separately opens this file
through the Chromium chooser and compares the downloaded copy byte for byte.

With Spreadsheet `3e1d6b4` and Formula `ca2c6af`, ZX and Chromium opened the
same 27 files and refused the same 11. Both opened the workbook containing
50,000 conditional ranges. Previously Chromium refused it at `f8a9208`.
For `texts.xlsx`, ZX reported the document size limit and Chromium reported
insufficient memory. The test compares acceptance and refusal, allowing each
host to report the resource limit it reached.

The default compiler is the SDK’s `ziran` launcher. When sharing a checkout,
set `ZIRAN_ROOT` to the absolute SDK path and `ZIRAN_COMPILER` to its current
`build/ziran-compile` to use the same driver without relinking the compiler.
