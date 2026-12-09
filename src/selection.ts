// The selected cell and range: choosing cells, whole rows and columns, and
// the range bounds every command works on.

import { noteChange } from "./changes";
import { finishEditStep } from "./history";
import { MaxColumns, MaxRows } from "./metrics";
import { cellText, clamp, invalidate } from "./state";
import type { WorkbookState } from "./state";

// Selects one cell on the shown sheet and loads its full stored text.
export function selectCell(wb: WorkbookState, row: number, column: number): void {
  finishEditStep(wb);
  const selection = wb.selection;
  selection.axis = "cells";
  selection.sheet = wb.view.sheet;
  selection.row = clamp(row, 0, MaxRows - 1);
  selection.column = clamp(column, 0, MaxColumns - 1);
  selection.endRow = selection.row;
  selection.endColumn = selection.column;
  wb.pick.start = -1;
  const text = cellText(wb, selection.sheet, selection.row, selection.column);
  const edit = wb.edit;
  edit.text = text;
  edit.original = text;
  edit.caret = text.length;
  edit.anchor = text.length;
}

export function extendSelection(wb: WorkbookState, row: number, column: number): void {
  wb.selection.axis = "cells";
  wb.selection.endRow = row;
  wb.selection.endColumn = column;
}

export function selectRows(wb: WorkbookState, row: number): void {
  selectCell(wb, row, wb.selection.column);
  wb.selection.axis = "rows";
}

export function selectColumns(wb: WorkbookState, column: number): void {
  selectCell(wb, wb.selection.row, column);
  wb.selection.axis = "columns";
}

export function selectWholeSheet(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  selectCell(wb, 0, 0);
  wb.selection.endRow = Math.max(0, book.rows(wb.view.sheet) - 1);
  wb.selection.endColumn = Math.max(0, book.columns(wb.view.sheet) - 1);
  invalidate(wb);
}

export function topRow(wb: WorkbookState): number {
  const selection = wb.selection;
  return selection.axis === "columns" ? 0 : Math.min(selection.row, selection.endRow);
}

export function bottomRow(wb: WorkbookState): number {
  const selection = wb.selection;
  if (selection.axis === "columns") {
    return wb.book ? wb.book.rows(wb.view.sheet) - 1 : 0;
  }
  return Math.max(selection.row, selection.endRow);
}

export function leftColumn(wb: WorkbookState): number {
  const selection = wb.selection;
  return selection.axis === "rows"
    ? 0
    : Math.min(selection.column, selection.endColumn);
}

export function rightColumn(wb: WorkbookState): number {
  const selection = wb.selection;
  if (selection.axis === "rows") {
    return wb.book ? wb.book.columns(wb.view.sheet) - 1 : 0;
  }
  return Math.max(selection.column, selection.endColumn);
}

export function singleCellSelected(wb: WorkbookState): boolean {
  const selection = wb.selection;
  return (
    selection.axis === "cells" &&
    selection.endRow === selection.row &&
    selection.endColumn === selection.column
  );
}

export function rangeContains(wb: WorkbookState, row: number, column: number): boolean {
  const selection = wb.selection;
  const inRows =
    selection.axis === "columns" ||
    (row >= Math.min(selection.row, selection.endRow) &&
      row <= Math.max(selection.row, selection.endRow));
  const inColumns =
    selection.axis === "rows" ||
    (column >= Math.min(selection.column, selection.endColumn) &&
      column <= Math.max(selection.column, selection.endColumn));
  return inRows && inColumns;
}

// After the document changed under the selection: recalculate, schedule the
// save and reload the selected cell's text, keeping the selected range.
export function settleChange(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  book.evaluateChanged(wb.view.sheet);
  noteChange(wb);
  const endRow = wb.selection.endRow;
  const endColumn = wb.selection.endColumn;
  selectCell(wb, wb.selection.row, wb.selection.column);
  wb.selection.endRow = Math.min(endRow, MaxRows - 1);
  wb.selection.endColumn = Math.min(endColumn, MaxColumns - 1);
}
