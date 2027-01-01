# Changelog

## Unreleased

- Each start opens its own window.
- Show the spreadsheet icon of the desktop.
- Show the app name as Workbook.
- Show themed bands, thick dividers and double totals rules across all 60 Excel table presets.
- Show Excel waterfall subtotals, cached chart values, histogram limits, grouped charts with cached categories, region maps with compressed or plain XML boundaries, custom rating icons and data bars. Block unsafe Excel saves and keep edits open.
- Browser drafts survive reloads and ask before replacement. The File menu supports CSV export.
- Reduce undo allocations and preserve undo and redo when a row, column or formatting change fails.

- Workbook now uses Spreadsheet for editing, calculation and charts. Ordinary .gnumeric saves refuse changes that need private extensions.
- Preserve booleans and literal text beginning with an equals sign or apostrophe when opening and exporting .gnumeric files in the browser.
- Open saved browser workbooks with partial cell styles or tab colors without crashing.
- Editing text that starts with an equals sign no longer adds an extra apostrophe.
- Deleting rows or columns updates arithmetic, text, totals and statistics while keeping missing required inputs visible.
