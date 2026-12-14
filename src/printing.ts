import { leaveEdit } from "./editing";
import { setStatus } from "./state";
import type { WorkbookState } from "./state";

interface PrintedSheet {
  name: string;
  lines: string[][];
}

export function printableSheet(wb: WorkbookState): PrintedSheet | null {
  const book = wb.book;
  if (!book) {
    return null;
  }
  leaveEdit(wb);
  const sheet = wb.view.sheet;
  const rows = book.rows(sheet);
  const columns = book.columns(sheet);
  if (rows * columns > 100000) {
    setStatus(wb, "Sheet is too large to print");
    return null;
  }
  const visible: number[] = [];
  for (let column = 0; column < columns; column++) {
    if (!book.colHidden(sheet, column)) {
      visible.push(column);
    }
  }
  const lines: string[][] = [];
  for (let row = 0; row < rows && visible.length; row++) {
    if (!book.rowHidden(sheet, row)) {
      const line: string[] = [];
      for (let index = 0; index < visible.length; index++) {
        line.push(book.cellDisplay(sheet, row, visible[index]));
      }
      lines.push(line);
    }
  }
  if (!lines.length) {
    setStatus(wb, "No visible cells to print");
    return null;
  }
  return { name: book.sheetName(sheet), lines };
}
