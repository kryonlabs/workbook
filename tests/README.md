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
It checks cached results separately with Spreadsheet's `tests/cases/kept.xlsx`.

The Android sheet array and browser storage wrapper go through Workbook's
editor with the candidate Spreadsheet calculator on Linux. This checks file
contents and editing behavior. Browser storage and phone integration still
need their own host tests.
