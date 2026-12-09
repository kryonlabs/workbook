// Changes to the sheet's shape and look: inserting and deleting rows and
// columns, hiding rows, cell formats and recalculation.

import { recordChange, withoutLast } from "./history";
import { rowHidden } from "./layout";
import {
  bottomRow,
  leftColumn,
  rightColumn,
  selectCell,
  settleChange,
  topRow
} from "./selection";
import { invalidate, setStatus } from "./state";
import type { WorkbookState } from "./state";
import { nextVisibleRow, revealSelection } from "./viewport";

export type Lines = "rows" | "columns";
export type LinePlace = "before" | "after" | "delete";

// Inserts lines before or after the selection, or deletes the selected lines.
// Whole selected rows or columns act together; otherwise one line changes.
export function editLines(wb: WorkbookState, lines: Lines, place: LinePlace): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  const rows = lines === "rows";
  const insert = place !== "delete";
  let at = rows ? wb.selection.row : wb.selection.column;
  let count = 1;
  if (rows && wb.selection.axis === "rows") {
    at = topRow(wb);
    count = bottomRow(wb) - at + 1;
  }
  if (!rows && wb.selection.axis === "columns") {
    at = leftColumn(wb);
    count = rightColumn(wb) - at + 1;
  }
  if (place === "after") {
    at += count;
  }
  if (!recordChange(wb)) {
    setStatus(wb, "Could not record undo; operation not applied");
    return;
  }
  if (!book.editStructure(wb.view.sheet, at, count, rows, insert)) {
    wb.undo = withoutLast(wb.undo);
    setStatus(
      wb,
      insert
        ? "Could not insert the selected rows or columns"
        : "Could not delete the selected rows or columns"
    );
    return;
  }
  if (rows) {
    wb.selection.row = at;
    wb.selection.endRow = at;
  } else {
    wb.selection.column = at;
    wb.selection.endColumn = at;
  }
  wb.status = "";
  settleChange(wb);
}

export function setRowsHidden(
  wb: WorkbookState,
  first: number,
  last: number,
  hidden: boolean
): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  recordChange(wb);
  if (!book.setRowsHidden(wb.view.sheet, first, last, hidden)) {
    return;
  }
  settleChange(wb);
  if (hidden && rowHidden(wb, wb.selection.row)) {
    selectCell(wb, nextVisibleRow(wb, last, 1), wb.selection.column);
  }
  wb.selection.axis = "cells";
  revealSelection(wb);
  invalidate(wb);
}

export function hideSelectedRows(wb: WorkbookState): void {
  setRowsHidden(wb, topRow(wb), bottomRow(wb), true);
}

// Applies one of the document's format commands, such as bold or a number
// format, to the selection.
export function formatSelection(wb: WorkbookState, format: number): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  const top = wb.selection.axis === "columns" ? 0 : topRow(wb);
  const left = wb.selection.axis === "rows" ? 0 : leftColumn(wb);
  const bottom = Math.max(0, bottomRow(wb));
  const right = Math.max(0, rightColumn(wb));
  recordChange(wb);
  if (book.formatRange(wb.view.sheet, top, left, bottom, right, format)) {
    settleChange(wb);
    return;
  }
  setStatus(wb, "Formatting is unavailable for this document");
}

export function recalculate(wb: WorkbookState): void {
  if (wb.book) {
    wb.book.evaluate();
    settleChange(wb);
  }
}
