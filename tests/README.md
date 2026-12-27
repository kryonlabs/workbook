# Structure tests

Row and column edits shift surviving references and shrink partially deleted
ranges. Deleted terms in addition and subtraction become zero. Text joins use
empty text. Aggregates such as AVERAGE omit deleted observations, while required
inputs such as divisors and lookup keys retain a visible `#REF!` error.
The tests cover absolute markers, other sheets, nested calls and string literals.
`structure-cases.ts` runs the same edits on the native and portable Gnumeric
adapters and on the replacement Spreadsheet engine. The replacement has its
own test entry point so it can run without the native Gnumeric libraries. Its
in-memory Gnumeric and ODS round trips check saved formulas, cross-sheet
recalculation, a second deletion and undo.

From this folder, run both suites (the app's pkg-config setup applies).

    ../../../ziran/ziran install
    ../../../ziran/ziran run .
    ../../../ziran/ziran run history.ts
    cd candidate
    python3 fixtures.py
    ../../../../ziran/ziran install
    ../../../../ziran/ziran run .
    ../../../../ziran/ziran run transfer.ts

## Saved workbook checks

From this folder, pass the directory containing the four legacy samples.

    ./run.sh "$HOME/plans/reference/workbook-engine/samples"

The runner creates a private temporary output directory. It tests both
`.gnumeric` files through the native adapter and the portable Spreadsheet
module, including the repeated formulas and the text beginning with `=`.
Each engine reopens its own output. The other engine then edits and saves
the same file, and the original engine checks the new formula and result
along with the existing values and styles.

Both suites use `candidate/cached_fixture.py` to replace PDURATION in Spreadsheet's
synthetic `tests/cases/kept.xlsx` with an unknown function. Only the saved cache
can supply 77 until an edit changes the input and both results become `#NAME?`.
The paired suite saves to `.gnumeric` before and after invalidation and checks NORM.DIST, T.TEST,
LET, FILTER, AGGREGATE and all three regex functions after reopening. A second
edit and reopen verify that the dependent calculations update. The suite distinguishes domain and sample
size errors from unknown names.

The Android sheet array and browser storage wrapper go through Workbook's
editor with the candidate Spreadsheet calculator on Linux. This checks file
contents and editing behavior. Browser storage and phone integration still
need their own host tests.

Run `node browser-cells.mjs` here to check how browser import and export
distinguish literal text from formulas, including B6 in the Linux fixture.

## Candidate chart data

`candidate/charts.ts` checks the series prepared for X Charts from all nine
`SheetChart` plot kinds. It also checks bubble areas, gaps in scatter lines, marker visibility,
line-only overlays and a centered least-squares trend with
missing observations, large coordinates and a degenerate x axis. Run it with
the candidate suite above. From the repository root, check the SDK types with
`../../ziran/node_modules/.bin/tsc -p tests/candidate`. These checks cover
chart data preparation. Rendering in the editor remains on hold.

`candidate/notices.ts` checks a single unsupported-function notification per
opened workbook and the confirmation decision before replacing Excel files.
The candidate adapter supplies messages to the caller. The production dialogs
and engine remain unchanged.

## Candidate editor acceptance

The candidate manifest maps the editor’s workbook import to Spreadsheet.
The same 48 structure assertions run directly and through Workbook’s actual
selection, edit and row/column commands. After reopening each format the
editor deletes, undoes, redoes and edits a cell. It declines Excel replacement
before writing and checks that autosave does not repeat the prompt. After a
failed write through `saveDocument`, autosave retries and the test reopens
the saved bytes.
`excel.ts` reopens a plain XLSX file, edits it through Workbook, checks cancellation and confirmed replacement, then verifies that unsupported formatting blocks the next write. These tests use no production file or UI hosts.

From `tests/candidate`, build one image and exercise it on ZX and Chromium.

    ../../../../ziran/ziran install
    ../../../../ziran/ziran build . --target zx
    ../../../../ziran/ziran run build/structure.zx
    mkdir -p build/web
    ../../../../ziran/ziran build build/structure.zx --target web -o build/web/structure
    TMPDIR=/tmp node ../../../../ziran/modules/spreadsheet/tests/browser.ts build/web/structure

## Private graphical acceptance

Run `python3 fixtures.py` from `tests/candidate` before compiling or type checking.
It checks the four synthetic sample hashes and creates the shared pivot case in
`build/fixtures.ts`. The candidate reads both JSON shapes, compares every saved
field after editing C2, converts both Gnumeric files through JSON, and checks
sparse edits, hidden axes, a styled blank, merged cells and invalid inputs.

From `tests/candidate`, compile `screen.tsx` once. It mounts WorkbookView with
Spreadsheet and a private synthetic XLSX file. The first process edits A1 and
saves. The second must find A1 doubled to 642 in A2, the same result on Totals
and literal text beginning with `=` in B1. The harness refuses to replace an
existing file. Both launches also verify the four edited files and a separate
confirmed pivot XLSX export with a second source edit after reopening. They
also open a cached result for an unknown function, edit an unrelated cell,
save to Gnumeric and invalidate both the cached and dependent values by
changing the input. This also exercises binary search, delimiter functions,
number formatting and host isolation after a process restart. The
installed Gnumeric converter (`ssconvert`) recalculates both private Linux saves
and inserts a formula in A8. The second Linux launch checks that formula and
its result in both returned files. It also opens the GTK chooser, cancels both dialogs, edits a
synthetic JSON document and exports the changed copy to a private destination.
The test compares all saved fields and checks the original is unchanged. The
candidate uses the system chooser for every export. A browser download keeps
edits pending because it cannot report a successful write. The Chromium test
disables FileSystemAccessLocal to exercise this branch and checks the bytes
of the actual download and the recalculated cells in the print document.
A third private Linux launch checks cancellation with an unsaved edit, then
uses `pdftotext` as GTK's preview command to verify both cells in the PDF.
No test sends a print job.

For the quick Linux run, supply libcurl through pkg-config, prepare the private
cache and use `screen.py --zx` before building the native executable.

    sdk=../../../../ziran
    ZIRAN_DISTRIBUTION=direct "$sdk/ziran" build screen.tsx --target zx -o build/screen.zx
    XDG_CACHE_HOME="$PWD/build/test-cache" "$sdk/ziran" install
    env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 "$sdk/tools/private-app" python3 screen.py --zx
    "$sdk/ziran" build build/screen.zx --target native -o build/screen
    env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 "$sdk/tools/private-app" python3 screen.py
    "$sdk/ziran" build build/screen.zx --target web -o build/web/screen
    TMPDIR=/tmp node screen.mjs

The Moto script acquires the shared device lock, checks the APK identity and embedded image,
refuses an existing test package and removes its own debug install on exit.
It verifies the private XLSX path and the result in each process log. For the
second launch it creates `test-dialogs` next to the private workbook. The test
invokes the real Open, Save As and Print preview menu items. The script checks
that each expected Android system activity has focus before sending Back.
It never selects an existing file, saves to shared storage or prints.

    ZIRAN_ANDROID_JOBS=1 ZIRAN_ANDROID_ABIS=armeabi-v7a ZIRAN_ANDROID_PACKAGE=xyz.waozi.workbook.candidate.test "$sdk/android/build.sh" build "$PWD/build/screen.zx"
    ./moto.sh
