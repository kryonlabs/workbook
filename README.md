# Workbook

Workbook is the Kryon spreadsheet application, written in TypeScript for
Ziran. It opens `.ods`, `.gnumeric` and `.csv` documents through the C
`gnumeric` module, draws a scrolling grid with sheet tabs and charts, and
edits cells in place or through the formula bar. The formula bar and the
in-cell editor always show a cell's full stored value: formulas as written
and numbers at full precision, whatever the display format, so committing an
edit never rounds a number.

## Features

- On Linux, use File → Open, drop a file or pass its path on the command
  line. Changes to a named document save 500 ms after the last edit.
  `cell copy-ods` compresses ODS files in the background. Ctrl+N creates a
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
documents in `gnumeric`. The browser view passes source text to
`createCsvDocument` and sheet data to `createDocument`. The document imports
CSV and formula operations directly. The view supplies calculation, display
formatting and file saving through the browser host.

## Building

Build from `Projects/kryon/workbook` with the SDK module
repositories under `Projects/ziran/modules/`. `ziran.toml` pins the source
revisions used by the app, including the Gnumeric sheet operations. Run

    ../../ziran/ziran install
    ../../ziran/ziran build .

The build writes `build/workbook.zx`, `build/cell.zx` and `build/guest.zx`.
`ziran run build/workbook.zx -- [DOCUMENT]` starts the app and
`ziran run build/cell.zx -- COMMAND ...` runs `cell`. The installed
`workbook`, `cell` and `geld` commands are launchers for these two images;
`geld` sets `WORKBOOK_PROFILE=geld`. ODS autosave runs `cell`, so it must be
on `PATH`. The `gnumeric` module links `libspreadsheet-1.12` through
pkg-config; see its README for the development files it needs.

## Browser

`src/browser.tsx` runs the same editor as the desktop window. It uses the
portable `ziran/gnumeric/document` entry and compiles the existing built-in
Workbook calculation engine into WebAssembly. No spreadsheet server is
required. Use the Ziran checkout with Emscripten available and run from
`../kryon/workbook`.

```sh
../../ziran/ziran install
sh build-web.sh
```

The build looks for `workbook__engine.c` and its headers in the checkout's
`../harmony/harmony/native/linux/sessions` directory. Set `WORKBOOK_ENGINE_DIR`
to use an existing engine source directory elsewhere. Serve all five files
from `site-kryon/live/workbook/` together over HTTP. The page is `index.html`.
The other four files are `index.js`, `index-native-module.mjs`, `index.wasm`
and `index-web.zx`. The Kryon site embeds the directory at `#workbook`.

The browser saves the current document to local storage. Ctrl+O and drag
and drop import a local file. Ctrl+S saves in this browser. Ctrl+Shift+S
lets you download a `.gnumeric` workbook or the first sheet's displayed
values as `.csv`. Changes never overwrite the file you opened. Use Ctrl+V
to paste external text. The toolbar can also paste Workbook's last copy.

Browser imports cover Gnumeric v10 XML (plain or gzip), CSV and the data
and formulas in ODS files with up to 8 MiB of ZIP data and 1 MiB of
`content.xml`. Keep originals for documents with ODS formatting, complex
Gnumeric styles, embedded charts, named expressions, array formulas or
print settings. Browser export does not preserve all of those features.
Use the native app for ODS output and the geld profile.

## Embedding

`kryon/workbook` publishes the `guest` entry for Linux hosts. The host
embeds `guest.zx` and provides the `workbook-document` service. Requests
carry an operation, the active document ID and its arguments. The host
owns the workbook, file imports and clipboard. The guest uses temporary
tokens for undo snapshots, copied ranges and chart images.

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
