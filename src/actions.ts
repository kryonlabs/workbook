import { columnName } from "ziran/formula/reference";
import type { EditorRange } from "./state";
import { beginEdit, leaveEdit, replaceText } from "./editing";
import { recordChange, releaseStep, withoutLast } from "./history";
import { focusFormula, focusGrid } from "./input/pointer";
import { MaxRows } from "./metrics";
import {
  bottomRow,
  leftColumn,
  rightColumn,
  selectCell,
  settleChange,
  topRow
} from "./selection";
import type { WorkbookState } from "./state";
import { invalidate, setStatus } from "./state";
import { revealSelection } from "./viewport";

interface SortRow {
  key: string;
  position: number;
  cells: EditorRange;
}

function compareRows(first: SortRow, second: SortRow, descending: boolean): number {
  if (first.key === second.key) {
    return first.position - second.position;
  }
  if (!first.key || !second.key) {
    return first.key ? -1 : 1;
  }
  const left = Number(first.key);
  const right = Number(second.key);
  const order =
    Number.isFinite(left) && Number.isFinite(right)
      ? left - right
      : first.key < second.key
        ? -1
        : 1;
  return descending ? -order : order;
}

// Copy each complete row before moving any cells. The document's paste operation
// keeps formatting with the sorted values and relocates relative references.
export function sortRows(wb: WorkbookState, descending: boolean): void {
  if (sortSelection(wb, descending)) focusGrid();
}

export function sortSelection(wb: WorkbookState, descending: boolean): boolean {
  const book = wb.book;
  if (!book) {
    return false;
  }
  leaveEdit(wb);
  const sheet = wb.view.sheet;
  const top = topRow(wb);
  const bottom = bottomRow(wb);
  const left = leftColumn(wb);
  const right = rightColumn(wb);
  if (top === bottom) {
    setStatus(wb, "Select two or more rows to sort by the first column");
    return false;
  }
  if ((bottom - top + 1) * (right - left + 1) > 100000) {
    setStatus(wb, "Select at most 100,000 cells to sort");
    return false;
  }
  const rows: SortRow[] = [];
  try {
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        if (book.cellMerge(sheet, row, column)) {
          setStatus(wb, "Split merged cells before sorting");
          return false;
        }
      }
      const cells = book.copyRange(sheet, row, left, row, right);
      if (!cells) {
        setStatus(wb, "Could not copy rows for sorting");
        return false;
      }
      const raw = book.cellText(sheet, row, left);
      const value = raw.startsWith("=") ? book.cellDisplay(sheet, row, left) : raw;
      rows.push({ cells, position: row, key: value.trim().toLowerCase() });
    }
    rows.sort((first: SortRow, second: SortRow) =>
      compareRows(first, second, descending)
    );
    if (!recordChange(wb)) {
      setStatus(wb, "Could not save undo before sorting");
      return false;
    }
    for (let index = 0; index < rows.length; index++) {
      if (
        rows[index].position !== index + top &&
        !book.pasteRange(sheet, top + index, left, rows[index].cells)
      ) {
        const previous = wb.undo[wb.undo.length - 1];
        book.restore(previous.snapshot);
        releaseStep(previous);
        wb.undo = withoutLast(wb.undo);
        setStatus(wb, "Could not move the selected rows");
        return false;
      }
    }
    settleChange(wb);
    return true;
  } finally {
    for (const row of rows) row.cells.release?.();
  }
}

export function insertFunction(wb: WorkbookState, name: string): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  const top = topRow(wb);
  const bottom = bottomRow(wb);
  const left = leftColumn(wb);
  const right = rightColumn(wb);
  let formula = "=" + name + "(";
  if (!wb.edit.focused && (top !== bottom || left !== right)) {
    if (bottom + 1 >= MaxRows || book.cellText(wb.view.sheet, bottom + 1, left)) {
      setStatus(wb, "Leave an empty cell below the selected range for the result");
      return;
    }
    formula +=
      columnName(left) +
      String(top + 1) +
      ":" +
      columnName(right) +
      String(bottom + 1) +
      ")";
    selectCell(wb, bottom + 1, left);
    revealSelection(wb);
  }
  beginEdit(wb);
  replaceText(wb, "other", 0, wb.edit.text.length, formula);
  focusFormula(wb);
  invalidate(wb);
}

export function setZoom(wb: WorkbookState, percent: number): void {
  wb.view.zoom = percent;
  revealSelection(wb);
  invalidate(wb);
  focusGrid();
}
