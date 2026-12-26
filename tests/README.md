# Structure tests

Row and column edits shift surviving references and shrink partially deleted
ranges. Deleted terms in addition and subtraction become zero. Text joins use
empty text. Aggregates such as AVERAGE omit deleted observations, while required
inputs such as divisors and lookup keys retain a visible `#REF!` error.
The tests cover absolute markers, other sheets, nested calls and string literals.
The suite runs every rule against the native
engine (`ziran/gnumeric/workbook`) and the portable one
(`ziran/gnumeric/document`), and round-trips an edited workbook through a
save, reopen, row deletion and undo.

Run from this folder (the same pkg-config setup as the app build applies):

    ../../../ziran/ziran update
    ../../../ziran/ziran run .

## Saved workbook checks

From this folder, pass the directory containing the four legacy samples.

    ./run.sh "$HOME/plans/reference/workbook-engine/samples"

The runner creates a private temporary output directory. It tests both
`.gnumeric` files through the native adapter and the portable Spreadsheet
module, including the repeated formulas and the text beginning with `=`.
Each engine reopens its own output. The other engine then edits and saves
the same file, and the original engine checks the new formula and result
along with the existing values and styles.

The suite checks cached results separately with Spreadsheet's `tests/cases/kept.xlsx`.
It saves to `.gnumeric` before and after invalidation and checks NORM.DIST, T.TEST,
LET, FILTER, AGGREGATE and all three regex functions after reopening. A second
edit and reopen verify that the dependent calculations update. The suite distinguishes domain and sample
size errors from unsupported functions and unknown names.

The Android sheet array and browser storage wrapper go through Workbook's
editor with the candidate Spreadsheet calculator on Linux. This checks file
contents and editing behavior. Browser storage and phone integration still
need their own host tests.

Run `node browser-cells.mjs` here to check how browser import and export
distinguish literal text from formulas, including B6 in the Linux fixture.
