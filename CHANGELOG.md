# Changelog

## [Unreleased]

- Show the full stored value in the formula bar for imported documents instead
  of the cell's number format, so editing a formatted number never rounds it.
  Hold formulas up to 8 KiB while editing and never write back a longer one.

- Keep default and unfilled spreadsheet cells white in dark desktop themes,
  preserving authored section fills and readable text while editing.
- Recalculate only dirty native formula dependencies after cell edits, refresh
  only the edited sheet's extent, and avoid duplicate recalculation. Debounce
  autosave by 500 ms and flush pending changes on normal desktop exit.
- Initialize native TSX records explicitly for the current compiler and separate
  chart composition from editor state to avoid a native header import cycle.

- Copy imported cells with their complete native styles and formulas, including blank styled cells and ranges larger than 8 KiB. Keep the clipboard snapshot alive through undo and document replacement. Use icons for bold, italic, text color and cell fill controls.

- Keep large imported workbooks responsive during row/column deletion and hiding: load cell values on demand, retain lightweight undo snapshots, avoid duplicate recalculation and perform ODS autosave in a managed writer process. Delete selected row or column ranges together and report native failures.
- Add visible text color and cell fill toolbar controls. Refresh owned pension security quotes together with Geld startup exchange rates.

- Scroll past the last populated row without snapping back. Add column-header context actions for inserting and deleting columns, plus Format, Font and Color menus that preserve formulas and other cell styles when saved.

- Preserve optional ODS decimal places, including inherited column formats, across opening and saving. Display quantities without trailing decimal zeros while preserving explicit money formats.

- Open the canonical Geld portfolio by default and refresh its exchange rates at
  startup. Let ordinary ODS cells follow the desktop theme while retaining colored
  section formatting. Compact empty ODS grid tails before
  loading and after saving to prevent excessive memory use on large sheets.

- Align the standalone and hosted editors with published Ziran `52aa4063`
  and Kryon `5a08a314`.

- Give the geld finance profile its sheet presentation and its rate refresh:
  section rows draw as navy bands with white bold text and total rows as
  light blue bands with dark bold text, written through native sheet styles
  and saved with the document, and the rates its rows name refresh once at
  open — coingecko for crypto ids, `open.er-api.com` with `frankfurter.app`
  as fallback for fiat — with the pct column set against each row's previous
  rate, never fetched again while the window stays open; a rate cell that
  holds a formula keeps its own rate.

- Write native sheet styles through `Engine.WorkbookStyleRange`, binding the
  gnumeric ABI's `gnm_style_*` and `sheet_style_apply_range`, which merges a
  partial style onto the region's existing elements the way imported styles
  survive.

- Use the compiler fix that stores TS and TSX exports as checked `.zir` modules
  in published ZX libraries.

- Snapshot sheet names before hosted metadata requests so tab labels remain
  distinct and formula-reference actions keep valid text.

- Pin Ziran bbaac5e4 and Kryon de391af5 so the standalone and hosted editors
  share the published TSX runtime and native project build helpers with owned fingerprint scratch. Keep widget
  and container composition package-private behind the typed TSX component
  boundary that Workbook already uses.

- Use public Kryon TSX components throughout the editor, read-only grid and
  menus, retaining native chart rendering and the embedded editor API. Use TSX
  application and preview entries with the published renderer/compiler, and
  remove the unused CSS dependency.

- Compose Workbook's hosted document menus and spreadsheet editor in native
  TSX. The `Main` bundle entry and `workbook/editor` API keep their signatures.

- Build on Kryon 58c3aed9 and Css 46a3396a (Css now pins Kryon 58c3aed9; the previous Css 095874a1 pinned a Kryon revision the mirror does not serve).
- Build with Ziran c041afb6 and Kryon 09664f07: the desktop app and the preview host declare `main` and run `App.Run` like every Kryon program now that the program-export program entry is gone; the Werkzeug hosted `Main` protocol keeps its C-ABI export.
- Full OpenDocument Spreadsheet (`.ods`) support via Gnumeric's OpenCalc
  engine: open, evaluate, edit, undo/redo, and save `.ods` workbooks directly
  in Workbook, embedded `workbook/editor`, and `cell`, including file picker
  filters, drag-and-drop, and `application/vnd.oasis.opendocument.spreadsheet`
  MIME registration.
- Render embedded ODS/Gnumeric charts (`SheetObjectGraph` / `GogGraph`) live
  over the grid via Cairo at their anchor coordinates with viewport clipping,
  texture caching, smooth scrolling, and automatic refresh on cell edits.
- Support rich spreadsheet layout and formatting: merged cells, exact ODS cell
  backgrounds, text colors (including number-format color rules and evaluated
  conditional formatting overlays), per-edge border colors and weights, ODS
  paper canvas and subtle gridlines, colored sheet tabs (`table:tab-color`),
  bold/italic/font-size styles, horizontal alignment, custom column widths and
  row heights, hidden columns, collapsed multi-row hidden spans, hidden sheet
  filtering on the tab bar (`View → Show hidden sheets`), and scrollable sheet
  tabs for workbooks with more than 16 sheets.
- Export the full editor as `workbook/editor` for other Kryon apps:
  `EditorOpen`/`EditorNew` return a handle, `EditorFrame` draws and handles one
  frame in a host region, `EditorSave`/`EditorSaveAs` save it, and
  `EditorClose` releases it. Undo, autosave, focus and the per-document change
  and save counters belong to the handle; `EditorSample` passes input without
  taking the keyboard from an unfocused host. `make host-test` embeds it in a
  minimal host on a private display.
- The standalone app and the Werkzeug bundle use that same editor; `src/app.zi`
  keeps profiles, documents, the window title, menus and the theme.
- Build the Werkzeug bundle from the project's exports with
  `ziran bundle --project`.
- Pin Kryon `facaace3`, CSS `7dd9fff2` and Ziran `9432a110` to share the
  Autotrade, plot and data_views build graph.
- Build the editor and embedded grid against Kryon's public widget modules.
- Other Kryon apps embed Workbook's own grid with `workbook/grid` and
  `workbook/engine`: real cells and formulas, sheet tabs, column widths and
  count or money formats. The editor paints with the same grid squares. It
  replaces the short-lived `workbook/sheet_table`.
- The embedded grid scrolls three rows a wheel notch (Shift+wheel for
  columns), can keep title rows on top and style total rows, and can draw
  only the used cells like a report.
- Workbook now lives at github.com/kryonlabs/workbook.
- Hide selected rows from the row-number menu and click their thin lines to
  restore them, with undo and redo support.
- Use `SUBTOTAL(109,…)` to leave hidden rows out of totals while preserving
  them in saved Gnumeric documents.
