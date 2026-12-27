# Changelog

## Unreleased

- Reduce undo allocations and preserve undo and redo when a row, column or formatting change fails.

- The test editor opens Android and browser workbooks through the system picker, exports supported Excel pivot edits and prints visible cells. It blocks JSON saves that would lose pivot tables, array formulas or named ranges.
- Preserve booleans and literal text beginning with an equals sign or apostrophe when opening and exporting .gnumeric files in the browser.
- Open saved browser workbooks with partial cell styles or tab colors without crashing.
- Editing text that starts with an equals sign no longer adds an extra apostrophe.
- Deleting rows or columns updates arithmetic, text, totals and statistics while keeping missing required inputs visible.
