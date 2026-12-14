// AutoSum: fills the selected cell with =SUM over the filled cells directly
// above it, or inserts the same sum into the formula being edited.

import { columnName } from "ziran/formula/reference";
import { settleChange } from "./selection";
import { replaceText } from "./editing";
import { recordChange, releaseStep, withoutLast } from "./history";
import { cellText, setStatus } from "./state";
import type { WorkbookState } from "./state";

const MaxSumRows = 100000;

function sumReference(top: number, row: number, column: number): string {
  const name = columnName(column);
  return name + String(top + 1) + ":" + name + String(row);
}

export function autoSum(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  const sheet = wb.selection.sheet;
  const column = wb.selection.column;
  const row = wb.selection.row;
  let top = row;
  while (
    top > 0 &&
    row - top < MaxSumRows &&
    cellText(wb, sheet, top - 1, column).length > 0
  ) {
    top -= 1;
  }
  if (top === row) {
    setStatus(wb, "AutoSum needs values directly above the cell");
    return;
  }
  if (row - top >= MaxSumRows) {
    setStatus(wb, "AutoSum covers too many rows; enter the range manually");
    return;
  }
  const sum = "=SUM(" + sumReference(top, row, column) + ")";
  if (wb.edit.focused) {
    replaceText(wb, "other", 0, wb.edit.text.length, sum);
    return;
  }
  if (!recordChange(wb)) {
    setStatus(wb, "Could not record undo; operation not applied");
    return;
  }
  if (!book.setCell(sheet, row, column, sum)) {
    releaseStep(wb.undo[wb.undo.length - 1]);
    wb.undo = withoutLast(wb.undo);
    setStatus(wb, "Could not fill the sum");
    return;
  }
  settleChange(wb);
}
