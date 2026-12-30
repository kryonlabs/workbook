# Structure tests

Row and column edits shift surviving references and shrink partially deleted
ranges. Deleted terms in addition and subtraction become zero. Text joins use
empty text. Aggregates such as AVERAGE omit deleted observations, while required
inputs such as divisors and lookup keys retain a visible `#REF!` error.
The tests cover absolute markers, other sheets, nested calls and string literals.
`structure-cases.ts` runs the same edits directly on Spreadsheet and through
Workbook’s editor. The in-memory Gnumeric and ODS round trips check saved
formulas, cross-sheet recalculation, a second deletion and undo.

From this folder, run both suites (the app's pkg-config setup applies).

    ../../../ziran/ziran/ziran install
    ../../../ziran/ziran/ziran run .
    ../../../ziran/ziran/ziran run history.ts
    cd candidate
    python3 fixtures.py
    ../../../../ziran/ziran/ziran install
    ../../../../ziran/ziran/ziran run .
    ../../../../ziran/ziran/ziran run transfer.ts

## Package checks

Run `python3 tests/package_check.py` from the repository root with Python 3.11+
and the pinned module commits available locally. It checks the guest entry and
assets, compares shared pins across the app and both test projects, and reads
manifests from Git at each locked revision. A clean registry install still needs
separate verification after publication.

Before switching the app to a registry lock, run `python3 tests/registry_check.py`
from the root. This read-only check uses the SDK resolver to look up every
direct pin in `ziran.toml`, including toolchain builds in the latest index.
It lists unresolved pins together. A registry error stops the check. Passing
only confirms manifest availability. Staging also requires removing local
links and replacing source dependencies with a verified registry lock.

`candidate/transfer.ts` expands a filtered pivot, checks that refused Excel and
Gnumeric saves preserve the edit and earlier transfer, then reopens the ODS
export and verifies that another source edit refreshes the totals.

## Saved workbook checks

The candidate tests generate synthetic Gnumeric inputs in memory. To run the
separate conversion checks from `tests`, use a temporary directory.

    export WORKBOOK_SAMPLES="$(mktemp -d)"
    python3 synthetic_workbooks.py "$WORKBOOK_SAMPLES"
    export WORKBOOK_OUTPUT="$WORKBOOK_SAMPLES/gnumeric"
    mkdir -p "$WORKBOOK_OUTPUT"
    ../../../ziran/ziran/ziran run convert-samples.ts
    ./run.sh "$WORKBOOK_SAMPLES"

The converter opens only the four named inputs. It checks cell text and
calculated displays after reopening each output. It leaves the original
fixtures in place. The test runner uses a private temporary directory for edits.
It checks Linux and Werkzeug formulas, styles and literal text beginning with
`=` through two saves. A separate synthetic Geld portfolio starts as ODS and
checks that a price edit on Holdings updates the total in the Gnumeric file.
No test opens the user's portfolio or requests live rates.

Both suites use `candidate/cached_fixture.py` to replace PDURATION in Spreadsheet's
synthetic `tests/cases/kept.xlsx` with an unknown function. Only the saved cache
can supply 77 until an edit changes the input and both results become `#NAME?`.
The writer refuses Gnumeric export while preserving this result would require
private XML. After invalidation the suite saves and checks NORM.DIST, T.TEST,
LET, FILTER, AGGREGATE and all three regex functions after reopening. A second
edit and reopen verify that the dependent calculations update. The suite distinguishes domain and sample
size errors from unknown names.

Inline synthetic Android and browser drafts exercise the old JSON reader.
The editor saves those drafts as `.gnumeric`. Run `node browser-cells.mjs`
to check access to old browser storage, including denied access.
From the repository root, run `sh build-web.sh` and `TMPDIR=/tmp node tests/web.mjs`
to verify the standalone production editor with an isolated Chromium profile.
It checks draft migration, edits across reload, replacement confirmation,
ordinary Gnumeric downloads and CSV import and export.

## Candidate chart data

`candidate/charts.ts` checks the series prepared for X Charts from all nine
`SheetChart` plot kinds. It also checks bubble areas, gaps in scatter lines, marker visibility,
line-only overlays and a centered least-squares trend with
missing observations, large coordinates and a degenerate x axis. Run it with
the candidate suite above. From the repository root, check the SDK types with
`../../ziran/ziran/node_modules/.bin/tsc -p tests/candidate`. These checks cover
chart data preparation. Use the graphical checks below for the editor.

`candidate/notices.ts` checks a single unsupported-function notification per
opened workbook and the confirmation decision before replacing Excel files.
The adapter supplies messages to the caller.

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

    ../../../../ziran/ziran/ziran install
    ../../../../ziran/ziran/ziran build . --target zx
    ../../../../ziran/ziran/ziran run build/structure.zx
    mkdir -p build/web
    ../../../../ziran/ziran/ziran build build/structure.zx --target web -o build/web/structure
    TMPDIR=/tmp node ../../../../ziran/ziran/modules/spreadsheet/tests/browser.ts build/web/structure

## Private graphical acceptance

Run `python3 fixtures.py` from `tests/candidate` before compiling or type checking.
It generates four Gnumeric inputs and the shared pivot fixture in `build/fixtures.ts`.
The four files cover sparse cells, formulas, hidden rows, sheet colors,
number formats and literal text. Separate conversion tests cover styled
blanks, merged cells and invalid draft inputs.

From `tests/candidate`, compile `screen.tsx` once. It mounts WorkbookView with
Spreadsheet and a private synthetic XLSX file. The first process edits A1 and
saves. The second must find A1 doubled to 642 in A2, the same result on Totals
and literal text beginning with `=` in B1. The harness refuses to replace an
existing file. Both launches also verify the four edited files and a separate
confirmed pivot XLSX export with a second source edit after reopening. They
also check that an unrelated edit keeps a cached result for an unknown
function. After editing the input they save to Gnumeric and verify that the
invalidated results stay invalid after a restart. These checks also exercise
binary search, delimiter functions, number formatting and host isolation.
On Linux `ssconvert` edits A8 in all four private saves. The second launch
checks the returned formulas, values and formatting. GTK and Chromium open
the converted Werkzeug file through the chooser and export a changed copy.
The GTK test checks cancellation and verifies the original is unchanged. The
candidate uses the system chooser for every export. A browser download keeps
edits pending because it cannot report a successful write. The Chromium test
disables FileSystemAccessLocal to exercise this branch and checks the bytes
of the actual download and the recalculated cells in the print document.
A third private Linux launch checks cancellation with an unsaved edit, then
uses `pdftotext` as GTK's preview command to verify both cells in the PDF.
No test sends a print job.

For the quick Linux run, supply libcurl through pkg-config, prepare the private
cache and use `screen.py --zx` before building the native executable.

    sdk=../../../../ziran/ziran
    export LC_ALL=C.UTF-8
    export PKG_CONFIG_PATH=$("$sdk/tools/native-env" --print-pkg-config-path)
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
