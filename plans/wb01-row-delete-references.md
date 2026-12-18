# Row and column edits keep references aligned (wb01)

Owner report (2026-12-17): "in workbook if i delete a row a ref gets messed
up instead of shifting". Every structural edit — insert or delete of rows or
columns — must move every stored cell address the way LibreOffice and Excel
do: references below the edit shift, references to deleted cells become
`#REF!`, spanning ranges shrink, absolute `$` markers move, cross-sheet
references follow, string literals stay untouched, and undo restores the
exact previous formulas.

## What the tests cover

`tests/structure.ts` (run with `../../ziran/ziran run .` from `tests/`,
after `../../ziran/ziran update`; the pkg-config setup is the same as the
app build) runs 54 checks against BOTH engines:

- delete one row: `=A5` → `=A4`, `=$A$5` → `=$A$4`, `SUM(A1:A10)` → `SUM(A1:A9)`
- delete a referenced row: `=A5` → `=#REF!`; the range keeps its survivors
  (`SUM(A1:A10)` → `SUM(A1:A9)` with the first row gone)
- delete the start or end of a range: `SUM(A5:A8)` → `SUM(A5:A7)` and
  `SUM(A2:A5)` → `SUM(A2:A4)`
- delete three rows at once: `=A10+A2` → `=A7+#REF!`, `=$A$10` → `=$A$7`
- mixed markers in one formula: `=A5+$A$5+B$5+$B5` all shift
- cross-sheet: `='Übersicht'!A5` follows the edit while references to other
  sheets stay put; umlaut sheet names throughout
- insert one and two rows; insert and delete columns (cells move too)
- string literals survive: `="Höhe"&A5` keeps the umlaut and only moves the
  reference; `"A5"` inside a literal stays text
- save and reopen keeps the adjusted formulas

All 54 checks pass. The two engines serialize differently — the native
engine prints `=sum(...)` lowercase and bare sheet names unquoted — the
suite pins each engine's exact output.

## Root cause of the report

The report matches the **deployed site workbook**, not the installed
desktop app. The site bundle (`site-kryon/live/workbook/`, committed in
18df8817e on 12-16 10:26, files built 10:21) predates the 12-16 evening
rework of exactly this code:

- `formula` a9bb957 17:26 — `shiftReferences`/`edit_references` in C99,
  shared range-edit rules
- `formula` c6ae7e4 17:32 — decode UTF-8 before counting UTF-16 positions
  (umlaut sheet names and formulas mispositioned before this)
- `gnumeric` e7f8efe 17:52 — the portable document model uses the formula
  module directly instead of its own character-scan rewriter

The desktop engine (libspreadsheet) always shifted references correctly and
the installed desktop app verifies clean today: deleting row 2 through the
row-header menu turned `=A5` into `=A4`, moved the range end of
`SUM(A1:A10)`, and undo restored `=A5` exactly (screenshots
`/home/wao/work/wb-refs/ui-*.png`, scratch file, never the owner's
Geld_Portfolio).

## Deploying the fix to the site

The fix reaches browser users only when the site bundle is rebuilt from the
post-fix module sources (the committed `ziran.toml` pins
`formula` c6ae7e4 and `gnumeric` 7eb6fc0, both post-fix):
`../../ziran/ziran install && sh build-web.sh` in the workbook checkout,
then the site pipeline. That rebuild belongs to the zx01-republish lane.

## Note on a fresh desktop install

Building the desktop images against current module HEADs (2026-12-17)
crashes at startup: `views/Toolbar.tsx: in formatTools: number value,
declared boolean`. The `gnumeric` module emits `bold`/`italic`/
`underline` as numbers (`zx_number(bold)` in `book_cell_style`) while
`workbook.ts` declares them `boolean`; the current runtime rejects the
mismatch. The installed revision 5 stays in place (it works and shifts
references correctly); the module typing fix belongs to the gnumeric lane.

## Delivered 2026-12-18 (site and desktop, without waiting on the package lane)

- gnumeric fe18c23 (pushed): cellStyle and sheetTabColor emitted hasBg/hasFg/
  bold/italic/underline/wrap as numbers while workbook.ts declares boolean;
  every unbox crashed the app at first toolbar render. All boolean-declared
  methods and MergeRange were audited — only these eight fields drifted.
- Desktop installed as revision 6 (current -> revisions/6, replaces 5):
  rebuilt from formula 1cb04f01 + gnumeric fe18c23; boots via
  `werk --app workbook`; verified on a private display (probe reads of the
  saved file after a real menu-driven delete + Ctrl+Z round trip).
- Site live/workbook rebuilt from the same heads and deployed
  (ziran 219d4c206, wrangler pages deploy kryon, commit-hash pinned).
  Headless Chromium on the live page: deleting a row above shifts =A5 to
  =A4, refs to the deleted row become =#REF!, =SUM(A1:A10) shrinks to
  =SUM(A1:A9), undo restores the exact formulas. Live asset hashes match
  the committed bytes.
- Still the package lane's job: republishing the package index at the new
  heads (stale published pins fail with "invalid ZX01 package image
  header"); also the committed web build's natives.ts list predates the
  pcre2 linkage (another lane's uncommitted work) — a web build from a
  clean checkout needs that lane's natives.ts commit or an EMCC_CFLAGS
  append of src/pcre2.c.
