# Large sheet and allocation limit

From `tests/candidate` after installing the locked dependencies, run

    python3 benchmarks/inputs.py
    sdk=../../../../ziran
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

From `tests/candidate`, run `python3 benchmarks/limits.py` to exercise all 38
synthetic inputs from Spreadsheet's `tests/hostile.py` on ZX and Chromium.
This checks bounded completion and compares each open or refusal between targets. Both targets
must open `rule-with-areas.xlsx`. `screen.mjs` separately imports this workbook
through the Chromium chooser and compares the downloaded copy byte for byte.
This passed with Spreadsheet `f2a1957`, which shares alternating style rows. At `f8a9208`, ZX opened
27 and refused 11. Chromium opened 26 and refused 12, reporting insufficient
memory for `rule-with-areas.xlsx` where ZX succeeded. Both refused the huge
array and shared text inputs. An uncaught exception or timeout fails the run.
