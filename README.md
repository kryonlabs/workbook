# Workbook

Workbook is the Kryon spreadsheet application, written in TypeScript for
Ziran. It opens `.ods`, `.gnumeric` and `.csv` documents through the C
`ziran/spreadsheet` module, draws a scrolling grid with sheet tabs and charts, and
edits cells in place or through the formula bar. The formula bar and the
in-cell editor always show a cell's full stored value: formulas as written
and numbers at full precision, whatever the display format, so committing an
edit never rounds a number.

## Features

- On Linux, use File → Open, drop a file or pass its path on the command
  line. Files opened by path autosave after 500 ms. The system picker
  imports a copy and asks for a destination on save. Ctrl+N creates a
  blank workbook. Ctrl+S chooses a file for a new document. Ctrl+Shift+S
  saves a copy under a new name. Print preview and Ctrl+P use visible
  values in the active sheet, up to 100,000 cells.
- Editing: cell and range selection, whole rows and columns, reference
  picking while a formula is edited (each reference is outlined in its own
  color), the fill handle, copy, cut and paste, undo and redo (text undo
  inside an edit goes word by word), inserting and deleting rows and
  columns, hidden rows and sheet tabs.
- Click a menu heading, then move across the bar to switch menus. Drag the
  scrollbars to move through the grid or click a track to move one page.
  Click **+** after the sheet tabs to add a sheet and start at A1.
- Right-click a tab to insert a sheet before or after it, rename or duplicate
  it, move it left or right, choose or clear a tab color, hide it or confirm
  deletion. **Unhide…** lists hidden sheets by name. Hide and Delete require
  another visible sheet. These changes autosave and support Undo and Redo.
  On Linux, save a CSV as `.gnumeric` or `.ods` before editing tabs.
- Choose **Light theme** or **Dark theme** from **View**. The browser remembers
  the choice. **Automatic theme** follows the site or system appearance.
  Sheet colors and cell formatting are preserved when the theme changes.
- Use the name box to go to a cell. Select rows to sort by the first
  selected column. Select a range and choose a function to edit a formula
  below it. The chart button builds a formula chart from two columns.
- Hover over a tool for its name. The formatting row controls fonts, text
  and fill colors, alignment, merges, number formats and borders. The
  object row places drawings and controls by dragging on the sheet.
  Scroll each toolbar sideways on narrow screens.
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
documents in `spreadsheet`. The app and guest render chart series using
`ziran/charts` and `ziran/react`. The CLI and desktop path writer stage an
atomic replacement only after the complete document has been encoded.

## Building

Build from `Projects/kryon/workbook` with the Ziran SDK. `ziran.toml` pins
the published package revisions, including Spreadsheet. `ziran.lock` records
their exact builds and hashes. For a registry build, leave local development
links disabled. Run

    ../../ziran/ziran/ziran install
    ../../ziran/ziran/ziran build .

The build writes `build/workbook.zx`, `build/cell.zx` and `build/guest.zx`.
`ziran run build/workbook.zx -- [DOCUMENT]` starts the app and
`ziran run build/cell.zx -- COMMAND ...` runs `cell`. The installed
`workbook`, `cell` and `geld` commands are launchers for these two images;
`geld` sets `WORKBOOK_PROFILE=geld`.

## Browser

Run `sh build-web.sh` to build `build/browser.zx` and the local web bundle
under `build/web/`. No site is updated. `TMPDIR=/tmp node tests/web.mjs`
checks the bundle with a synthetic browser profile.

The browser reads the original `kryon.workbook.v1` draft when no newer draft
exists. It leaves that key unchanged. Edits save as `Workbook.gnumeric` in
the origin’s private file library. Save As downloads a copy. The File menu
can also export the first sheet’s displayed values as CSV.

## Embedding

`kryon/workbook` publishes the `guest` entry for Linux hosts. The host
embeds `guest.zx` and provides the `workbook-document` service. Requests
carry an operation, the active document ID and its arguments. The host
owns the workbook, file imports and clipboard. The guest uses temporary
tokens for undo snapshots and copied ranges. The host returns `SheetChart`
records for `chart(sheet, index)` and point coordinates for `chartBounds`.
The guest uses `revision` to invalidate the plot after edits.

Sheet commands return a boolean. The guest uses `addSheet(name)`,
`renameSheet(index, name)`, `duplicateSheet(index, name)`, `moveSheet(index, to)`,
`setSheetVisible(index, visible)`, `setSheetTabColor(index, rgba)` and
`deleteSheet(index)`. Indices include hidden sheets and start at zero. A copy
appears immediately after its source. `to` is the final index, and zero for
`rgba` restores automatic colors.

The `save` command commits a pending edit and saves the private document.
After importing a dropped file, the host sends `documentChanged` so the
editor opens the replacement and resets its selection and undo history.

File → Open… (Ctrl+O) and Save As… (Ctrl+Shift+S) save pending changes, then
send `pick` with `[saveAs]`. The host answers `pending` while its file picker
runs, and the guest sends `pickPoll` each frame until the answer is `ready`,
`cancelled` or `error`. After an import is `ready`, the guest reopens the
workspace document. An export copies the saved workspace document to the
chosen file. The chosen source file is never changed.
