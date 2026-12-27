import { commitEdit, endEdit } from "./editing";
import { recordChange, releaseStep, withoutLast } from "./history";
import { focusGrid } from "./input/pointer";
import {
  bottomRow,
  leftColumn,
  rightColumn,
  selectCell,
  settleChange,
  topRow
} from "./selection";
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
  if (top === bottom && left === right) {
    endEdit(wb);
    selectCell(wb, selection.row, selection.column);
    focusGrid();
    return;
  }
  const sheet = selection.sheet;
  const source = book.copyRange(
    sheet,
    selection.row,
    selection.column,
    selection.row,
    selection.column
  );
  try {
    if (!source || (!wb.edit.recorded && !recordChange(wb))) {
      setStatus(wb, "Could not prepare the selected range");
      return;
    }
    endEdit(wb);
    // The step now represents a range edit, even when its first cell stayed
    // unchanged. Finishing the single-cell edit must not discard that step.
    wb.edit.recorded = false;
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        if (row === selection.row && column === selection.column) {
          continue;
        }
        if (!book.pasteRange(sheet, row, column, source)) {
          const previous = wb.undo[wb.undo.length - 1];
          book.restore(previous.snapshot);
          releaseStep(previous);
          wb.undo = withoutLast(wb.undo);
          settleChange(wb);
          setStatus(wb, "Could not fill the selected cells");
          return;
        }
      }
    }
    settleChange(wb);
    focusGrid();
  } finally {
    source?.release?.();
  }
}
