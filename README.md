# Workbook

Workbook is the Kryon spreadsheet application, written in TypeScript for
Ziran. It opens `.ods`, `.gnumeric` and `.csv` documents through the C
`gnumeric` module, draws a scrolling grid with sheet tabs and charts, and
edits cells in place or through the formula bar. The formula bar and the
in-cell editor always show a cell's full stored value: formulas as written
and numbers at full precision, whatever the display format, so committing an
edit never rounds a number.

## Features

- Documents: open a document from the command line or by dropping it on the
  window. The title follows the document's file name. Changes save 500 ms
  after the last edit; ODS documents are compressed by a short-lived
  `cell copy-ods` process so editing never waits for the archive.
- Editing: cell and range selection, whole rows and columns, reference
  picking while a formula is edited (each reference is outlined in its own
  color), the fill handle, copy, cut and paste, undo and redo (text undo
  inside an edit goes word by word), inserting and deleting rows and
  columns, hidden rows and sheet tabs.
- Appearance: bold, italic, text and fill colors from the toolbar; number
  formats, fonts and alignment from the menus; right-click menus on cells,
  row headers and column headers; embedded charts drawn from the document,
  and formula charts made from a selected label and value column.
- Profiles: `WORKBOOK_PROFILE` names a workspace with its own data folder.
  The `geld` profile opens `~/Documents/Geld/Geld_Portfolio.ods`, styles its
  section and total rows, and refreshes its rates once when it opens:
  crypto prices from coingecko, fiat rates from open.er-api (frankfurter
  when that fails) and the Holdings sheet's market quotes, all through the
  `http` module. `GELD_DIR` and `WORKBOOK_DIR` move a profile's default
  document into another folder.

Keyboard: arrows and Tab move, Enter edits, Escape cancels an edit, Delete
clears, Ctrl+C/X/V copy, cut and paste, Ctrl+Z and Ctrl+Y undo and redo,
Ctrl+A selects all, Ctrl+Home goes to A1, Ctrl+S saves and F10 opens the
menus.

## cell

`cell` works with Workbook's documents from the command line. The output
format follows the output file's extension (`.ods`, `.csv` or `.gnumeric`).

    cell eval FILE [-o OUT.csv]       recalculate and write the first sheet as CSV
    cell info FILE                    sheet names and sizes
    cell copy IN OUT                  load any supported file and write OUT
    cell copy-ods IN OUT.ods          the same, for an ODS output
    cell csv2gnm IN.csv OUT.gnumeric  import CSV into a .gnumeric file
    cell gnm2csv IN.gnumeric OUT.csv  recalculate and write the first sheet as CSV

## Structure

`src/app.tsx` is the window entry and `src/cell.ts` the command-line entry.
The other modules each own one concern: the document and its autosave
(`document.ts`), selection, editing, the reference picker, clipboard, undo,
fill, sheets, structure edits, charts, the grid layout and cell looks, the
views under `src/views/`, pointer and keyboard input under `src/input/`, and
the geld profile under `src/geld/`. Generic logic lives in C modules:
formula references and number text in `formula`, delimited text in `csv`,
documents in `gnumeric`.

## Building

Workbook depends on published Ziran packages listed in `ziran.toml`, which
declares the `workbook`, `cell` and `guest` entries. From this folder:

    ../../../ziran install
    ../../../ziran build .

This writes `build/workbook.zx`, `build/cell.zx` and `build/guest.zx`.
`ziran run build/workbook.zx -- [DOCUMENT]` starts the app and
`ziran run build/cell.zx -- COMMAND ...` runs `cell`. The installed
`workbook`, `cell` and `geld` commands are launchers for these two images;
`geld` sets `WORKBOOK_PROFILE=geld`. ODS autosave runs `cell`, so it must be
on `PATH`. The `gnumeric` module links `libspreadsheet-1.12` through
pkg-config; see its README for the development files it needs.

## Embedding

`kryon/workbook` publishes the `guest` entry for Linux hosts. The host
embeds `guest.zx` and provides the `workbook-document` service. Requests
carry an operation, the active document ID and its arguments. The host
owns the workbook, file imports and clipboard. The guest uses temporary
tokens for undo snapshots, copied ranges and chart images.

The `save` command commits a pending edit and saves the private document.
After importing a dropped file, the host sends `documentChanged` so the
editor opens the replacement and resets its selection and undo history.

File → Open… (Ctrl+O) and Save As… (Ctrl+Shift+S) save pending changes, then
send `pick` with `[saveAs]`. The host answers `pending` while its file picker
runs, and the guest sends `pickPoll` each frame until the answer is `ready`,
`cancelled` or `error`. After an import is `ready`, the guest reopens the
workspace document. An export copies the saved workspace document to the
chosen file. The chosen source file is never changed.
