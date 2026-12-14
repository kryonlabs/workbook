import { commitEdit, endEdit } from "./editing";
import { recordChange } from "./history";
import { focusGrid } from "./input/pointer";
import { bottomRow, leftColumn, rightColumn, settleChange, topRow } from "./selection";
import { setStatus } from "./state";
import type { WorkbookState } from "./state";

// Ctrl+Enter applies the edit to every selected cell in one undo step. The
// document's range paste adjusts relative references as it copies a formula.
export function fillSelection(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  const selection = wb.selection;
  const top = topRow(wb),
    left = leftColumn(wb),
    bottom = bottomRow(wb),
    right = rightColumn(wb);
  if ((bottom - top + 1) * (right - left + 1) > 100000) {
    setStatus(wb, "Select at most 100,000 cells to fill");
    return;
  }
  commitEdit(wb);
  const sheet = selection.sheet;
  const source = book.copyRange(
    sheet,
    selection.row,
    selection.column,
    selection.row,
    selection.column
  );
  if (!source || (!wb.edit.recorded && !recordChange(wb))) {
    setStatus(wb, "Could not prepare the selected range");
    return;
  }
  endEdit(wb);
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      if (row === selection.row && column === selection.column) {
        continue;
      }
      if (!book.pasteRange(sheet, row, column, source)) {
        book.restore(wb.undo[wb.undo.length - 1].snapshot);
        settleChange(wb);
        setStatus(wb, "Could not fill the selected cells");
        return;
      }
    }
  }
  settleChange(wb);
  focusGrid();
}
