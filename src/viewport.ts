// Scrolling the grid and moving past hidden rows and columns.

import { columnHidden, rowHidden, visibleColumns, visibleRows } from "./layout";
import { MaxColumns, MaxRows } from "./metrics";
import { clamp } from "./state";
import type { WorkbookState } from "./state";

export function nextVisibleRow(wb: WorkbookState, row: number, step: number): number {
  let next = row + step;
  while (next >= 0 && next < MaxRows && rowHidden(wb, next)) {
    next += step;
  }
  return next >= 0 && next < MaxRows ? next : row;
}

export function nextVisibleColumn(
  wb: WorkbookState,
  column: number,
  step: number
): number {
  let next = column + step;
  while (next >= 0 && next < MaxColumns && columnHidden(wb, next)) {
    next += step;
  }
  return next >= 0 && next < MaxColumns ? next : column;
}

export function scrollToTop(wb: WorkbookState): void {
  wb.view.scrollDrag = null;
  wb.view.scrollRow = 0;
  wb.view.scrollColumn = 0;
}

export function wheelSteps(delta: number): number {
  if (delta === 0) {
    return 0;
  }
  const steps = Math.max(1, Math.round(Math.abs(delta) / 48));
  return delta < 0 ? -steps : steps;
}

export function scrollBy(wb: WorkbookState, rows: number, columns: number): void {
  wb.view.scrollRow = clamp(wb.view.scrollRow + rows, 0, MaxRows - 1);
  wb.view.scrollColumn = clamp(wb.view.scrollColumn + columns, 0, MaxColumns - 1);
}

// Scrolls just far enough to show the selected cell.
export function revealSelection(wb: WorkbookState): void {
  const view = wb.view;
  const rows = Math.max(1, visibleRows(view.layout));
  const columns = Math.max(1, visibleColumns(view.layout));
  const row = wb.selection.row;
  const column = wb.selection.column;
  if (row < view.scrollRow) {
    view.scrollRow = row;
  }
  if (row >= view.scrollRow + rows) {
    view.scrollRow = row - rows + 1;
  }
  if (column < view.scrollColumn) {
    view.scrollColumn = column;
  }
  if (column >= view.scrollColumn + columns) {
    view.scrollColumn = column - columns + 1;
  }
}
