# Workbook

The Tao spreadsheet application, ported from `legacy/kryonlabs/workbook`.

Workbook opens spreadsheet documents (`.ods`, `.gnumeric`, `.xlsx` and CSV
through the `gnumeric` module), renders a virtual-scrolling grid with sheet
tabs, and edits cells through the formula bar or in-cell editing. The formula
bar and the in-cell editor always show the full real value - formulas
verbatim, literal numbers at full precision regardless of the display format -
so committing an edit never rounds the stored value.

- Documents: open from the command line, the file picker or a desktop file
  drop; the title bar follows the document path; changes autosave after
  500 ms with the ODS writer running off the UI thread.
- Editing: selection and ranges, reference picking while editing, fill
  handle, copy/cut/paste with style retention, undo and redo (including
  word-by-word edit undo), insert/delete rows and columns, hidden rows and
  sheet tabs.
- Appearance: toolbar bold/italic/text and cell colors, column and format
  menus, right-click menus, and charts created from the selection.
- Profiles: the default workbook profile and the `geld` finance profile
  (`WORKBOOK_PROFILE=geld` or running as `geld`) restyle the grid and run
  the one-shot startup rate refresh (coingecko, open.er-api, frankfurter and
  the pension quotes) through the `http` module.

`cell` is the headless driver:

    cell eval FILE [-o OUT.csv]       evaluate and export the first sheet as CSV
    cell csv2gnm IN.csv OUT.gnumeric  import CSV, write a .gnumeric file
    cell copy IN OUT.gnumeric         load any supported file, write .gnumeric
    cell copy-ods IN OUT              load any supported file, write ODS
    cell gnm2csv IN.gnumeric OUT.csv  load .gnumeric, evaluate, export CSV
    cell info FILE                    sheet names and dimensions

Build from the Tao root with `./ziran build apps/waozi/workbook/src/app.tsx
--target native -o apps/waozi/workbook/build/workbook` (and `cell.tsx` for
the CLI). The Gnumeric module needs pkg-config metadata for
`libspreadsheet-1.12`; see `modules/gnumeric`.
