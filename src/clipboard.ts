// Copy, cut, paste and clear. The system clipboard carries tab-separated
// text for other applications; a paste of Workbook's own copy uses the
// document's range clipboard, which keeps styles and moves formulas.

import { format, parse } from "ziran/csv/csv";
import { commitEdit } from "./editing";
import { recordChange } from "./history";
import {
  bottomRow,
  leftColumn,
  rightColumn,
  selectCell,
  settleChange,
  singleCellSelected,
  topRow
} from "./selection";
import { cellText, freshCopied, invalidate, setStatus } from "./state";
import type { WorkbookState } from "./state";

const Tab = "\t";

function selectedRows(wb: WorkbookState): string[][] {
  const rows: string[][] = [];
  for (let row = topRow(wb); row <= bottomRow(wb); row += 1) {
    const cells: string[] = [];
    for (let column = leftColumn(wb); column <= rightColumn(wb); column += 1) {
      cells.push(cellText(wb, wb.view.sheet, row, column));
    }
    rows.push(cells);
  }
  return rows;
}

export function copyCells(wb: WorkbookState): boolean {
  const book = wb.book;
  if (!book) {
    return false;
  }
  const top = topRow(wb);
  const left = leftColumn(wb);
  const range = book.copyRange(
    wb.view.sheet,
    top,
    left,
    bottomRow(wb),
    rightColumn(wb)
  );
  const text = format(selectedRows(wb), Tab);
  if (!range || !wb.clipboard.write(text)) {
    range?.release?.();
    setStatus(wb, "Cannot copy cell range");
    return false;
  }
  wb.copied.range?.release?.();
  wb.copied = { range, sheet: wb.view.sheet, row: top, column: left, text };
  invalidate(wb);
  return true;
}

export function clearCells(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  if (singleCellSelected(wb)) {
    wb.edit.text = "";
    commitEdit(wb);
    selectCell(wb, wb.selection.row, wb.selection.column);
    invalidate(wb);
    return;
  }
  recordChange(wb);
  for (let row = topRow(wb); row <= bottomRow(wb); row += 1) {
    for (let column = leftColumn(wb); column <= rightColumn(wb); column += 1) {
      book.setCell(wb.view.sheet, row, column, "");
    }
  }
  settleChange(wb);
}

export function cutCells(wb: WorkbookState): void {
  if (copyCells(wb)) {
    wb.copied.sheet = -1;
    clearCells(wb);
  }
}

export function pasteCells(wb: WorkbookState): void {
  const book = wb.book;
  const text = wb.clipboard.read();
  if (!book || text.length === 0 || !recordChange(wb)) {
    return;
  }
  const top = topRow(wb);
  const left = leftColumn(wb);
  const range = wb.copied.range;
  if (range && text === wb.copied.text) {
    if (!book.pasteRange(wb.view.sheet, top, left, range)) {
      setStatus(wb, "Cannot paste cell range");
      return;
    }
    settleChange(wb);
    return;
  }
  const rows = parse(text, Tab);
  for (let row = 0; row < rows.length; row += 1) {
    for (let column = 0; column < rows[row].length; column += 1) {
      book.setCell(wb.view.sheet, top + row, left + column, rows[row][column]);
    }
  }
  settleChange(wb);
}

export function forgetCopiedCells(wb: WorkbookState): void {
  wb.copied.range?.release?.();
  wb.copied = freshCopied();
}
