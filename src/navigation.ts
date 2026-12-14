// Moving around the sheet from the keyboard and the View and Edit menus.

import { leaveEdit } from "./editing";
import { MaxColumns, MaxRows } from "./metrics";
import { selectCell, selectWholeSheet } from "./selection";
import { invalidate } from "./state";
import type { WorkbookState } from "./state";
import {
  nextVisibleColumn,
  nextVisibleRow,
  revealSelection,
  scrollToTop
} from "./viewport";

export type Direction = "up" | "down" | "left" | "right";

export function goToFirstCell(wb: WorkbookState): void {
  leaveEdit(wb);
  selectCell(wb, 0, 0);
  scrollToTop(wb);
  invalidate(wb);
}

export function selectAll(wb: WorkbookState): void {
  leaveEdit(wb);
  selectWholeSheet(wb);
}

// Jumps to a reference typed into the name box, like B7 or AD12; false when
// the text is not a plain cell reference.
export function goToReference(wb: WorkbookState, text: string): boolean {
  let letters = 0;
  while (letters < text.length && isReferenceLetter(text.charCodeAt(letters))) {
    letters += 1;
  }
  if (letters === 0 || letters > 3 || letters >= text.length) {
    return false;
  }
  let column = 0;
  for (let at = 0; at < letters; at += 1) {
    column = column * 26 + (text.charCodeAt(at) | 32) - 96;
  }
  column -= 1;
  if (column < 0 || column >= MaxColumns) {
    return false;
  }
  let row = 0;
  for (let at = letters; at < text.length; at += 1) {
    const digit = text.charCodeAt(at) - 48;
    if (digit < 0 || digit > 9) {
      return false;
    }
    row = row * 10 + digit;
  }
  if (row < 1 || row > MaxRows) {
    return false;
  }
  leaveEdit(wb);
  selectCell(wb, row - 1, column);
  revealSelection(wb);
  invalidate(wb);
  return true;
}

function isReferenceLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

// Selects the next shown cell in a direction, skipping hidden rows and
// columns, and scrolls it into view.
export function step(wb: WorkbookState, direction: Direction): void {
  const row = wb.selection.row;
  const column = wb.selection.column;
  if (direction === "up") {
    selectCell(wb, nextVisibleRow(wb, row, -1), column);
  } else if (direction === "down") {
    selectCell(wb, nextVisibleRow(wb, row, 1), column);
  } else if (direction === "left") {
    selectCell(wb, row, nextVisibleColumn(wb, column, -1));
  } else {
    selectCell(wb, row, nextVisibleColumn(wb, column, 1));
  }
  revealSelection(wb);
  invalidate(wb);
}

// Enter or Tab in the editor: keeps the text and moves down or right.
export function commitAndStep(wb: WorkbookState, direction: Direction): void {
  leaveEdit(wb);
  step(wb, direction);
}
