// Moving around the sheet from the keyboard and the View and Edit menus.

import { leaveEdit } from "./editing";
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
