// Pointer input on the grid: selecting cells, rows and columns, picking
// references, dragging the fill handle, the right-click menu and scrolling.

import { focus } from "ziran";
import { pressObject, dragObject, releaseObject } from "../objects/pointer";
import { beginEdit, leaveEdit } from "../editing";
import { aimFill, applyFill, fillHandle, startFill } from "../fill";
import {
  columnAt,
  contentColumns,
  contentRows,
  lastVisibleColumn,
  lastVisibleRow,
  layoutGrid,
  rowAt,
  rowHidden,
  visibleColumns,
  visibleRows
} from "../layout";
import { HeaderHeight, MaxColumns, MaxRows, RowHeaderWidth } from "../metrics";
import { canPick, dragPick, startPick } from "../picker";
import {
  extendSelection,
  rangeContains,
  selectCell,
  selectColumns,
  selectRows
} from "../selection";
import { invalidate, showingSelection } from "../state";
import type { Rect, WorkbookState } from "../state";
import { setRowsHidden } from "../structure";
import { scrollBy } from "../viewport";
import { closeMenus, contextMenu } from "../views/menu-state";

export const FormulaInputId = "wb-formula";
export const GridId = "wb-grid";

const DoubleClickMs = 400;
const WheelStep = 48;

let dragMoves = 0;

export function focusFormula(wb: WorkbookState): void {
  focus(FormulaInputId, wb.edit.caret);
}

export function focusGrid(): void {
  focus(GridId);
}

function inside(x: number, y: number, rect: Rect): boolean {
  return (
    rect.width > 0 &&
    x >= rect.x &&
    y >= rect.y &&
    x < rect.x + rect.width &&
    y < rect.y + rect.height
  );
}

interface Hit {
  row: number;
  column: number;
  inBody: boolean;
  onColumnHeader: boolean;
  onRowHeader: boolean;
  rowShown: boolean;
  columnShown: boolean;
}

function hitTest(wb: WorkbookState, x: number, y: number): Hit {
  const layout = wb.view.layout;
  const bounds = layout.bounds;
  const bodyX = bounds.x + RowHeaderWidth;
  const bodyY = bounds.y + HeaderHeight;
  const row = rowAt(layout, y);
  const column = columnAt(layout, x);
  return {
    row,
    column,
    inBody: x >= bodyX && y >= bodyY,
    onColumnHeader: x >= bodyX && y < bodyY && y >= bounds.y,
    onRowHeader: x < bodyX && y >= bodyY && y < bounds.y + bounds.height,
    rowShown: row < contentRows(wb) && row <= lastVisibleRow(layout),
    columnShown: column < contentColumns(wb) && column <= lastVisibleColumn(layout)
  };
}

function clickCell(wb: WorkbookState, row: number, column: number): void {
  const clicks = wb.clicks;
  const second =
    Date.now() - clicks.at < DoubleClickMs &&
    row === clicks.row &&
    column === clicks.column;
  leaveEdit(wb);
  selectCell(wb, row, column);
  if (second) {
    beginEdit(wb);
    focusFormula(wb);
  }
  clicks.at = Date.now();
  clicks.row = row;
  clicks.column = column;
  wb.drag = "range";
}

export function pointerDown(
  wb: WorkbookState,
  x: number,
  y: number,
  shift: boolean
): void {
  closeMenus();
  if (pressObject(wb, x, y)) {
    return;
  }
  const hit = hitTest(wb, x, y);
  const onCell = hit.inBody && hit.rowShown && hit.columnShown;
  if (hit.inBody && rowHidden(wb, hit.row)) {
    setRowsHidden(wb, hit.row, hit.row, false);
    selectCell(wb, hit.row, wb.selection.column);
  } else if (inside(x, y, fillHandle(wb))) {
    startFill(wb);
  } else if (onCell && canPick(wb)) {
    startPick(wb, hit.row, hit.column, shift);
    focusFormula(wb);
    wb.drag = "pick";
  } else if (onCell && shift && !wb.edit.focused && showingSelection(wb)) {
    extendSelection(wb, hit.row, hit.column);
    wb.drag = "range";
  } else if (onCell) {
    clickCell(wb, hit.row, hit.column);
  } else if (hit.onColumnHeader && hit.columnShown) {
    leaveEdit(wb);
    selectColumns(wb, hit.column);
    wb.clicks.at = 0;
  } else if (hit.onRowHeader && hit.rowShown) {
    leaveEdit(wb);
    if (shift && wb.selection.axis === "rows") {
      wb.selection.endRow = hit.row;
    } else {
      selectRows(wb, hit.row);
    }
    wb.clicks.at = 0;
  }
  invalidate(wb);
}

// Dragging past the grid's edges scrolls it every few moves.
function scrollWhileDragging(wb: WorkbookState, x: number, y: number): void {
  dragMoves += 1;
  if (dragMoves % 4 !== 0) {
    return;
  }
  const layout = wb.view.layout;
  const bounds = layout.bounds;
  let rows = 0;
  let columns = 0;
  if (
    y >= bounds.y + bounds.height &&
    wb.view.scrollRow + visibleRows(layout) < MaxRows
  ) {
    rows = 1;
  } else if (y < bounds.y + HeaderHeight) {
    rows = -1;
  }
  if (
    x >= bounds.x + bounds.width &&
    wb.view.scrollColumn + visibleColumns(layout) < MaxColumns
  ) {
    columns = 1;
  } else if (x < bounds.x + RowHeaderWidth) {
    columns = -1;
  }
  if (rows !== 0 || columns !== 0) {
    scrollBy(wb, rows, columns);
    wb.view.layout = layoutGrid(wb, bounds);
  }
}

export function pointerMove(wb: WorkbookState, x: number, y: number): boolean {
  if (dragObject(wb, x, y)) {
    return true;
  }
  if (wb.drag === "none") {
    return false;
  }
  const previous = wb.view.layout;
  scrollWhileDragging(wb, x, y);
  const layout = wb.view.layout;
  const bounds = layout.bounds;
  const row =
    y > bounds.y + HeaderHeight
      ? Math.min(rowAt(layout, y), lastVisibleRow(layout))
      : layout.firstRow;
  const column =
    x > bounds.x + RowHeaderWidth
      ? Math.min(columnAt(layout, x), lastVisibleColumn(layout))
      : layout.firstColumn;
  if (wb.drag === "range" && !wb.edit.focused && showingSelection(wb)) {
    if (
      layout === previous &&
      wb.selection.axis === "cells" &&
      wb.selection.endRow === row &&
      wb.selection.endColumn === column
    ) {
      return false;
    }
    extendSelection(wb, row, column);
  } else if (wb.drag === "pick") {
    dragPick(wb, row, column);
  } else if (wb.drag === "fill") {
    aimFill(wb, row, column);
  }
  invalidate(wb);
  return true;
}

export function pointerUp(wb: WorkbookState): void {
  if (releaseObject(wb)) {
    return;
  }
  if (wb.drag === "none") {
    return;
  }
  if (wb.drag === "fill") {
    applyFill(wb);
  } else if (wb.drag === "pick") {
    focusFormula(wb);
  }
  wb.drag = "none";
  invalidate(wb);
}

// Opens the row, column or cell menu; a right click outside the selection
// selects the clicked row, column or cell first.
export function openContextMenu(wb: WorkbookState, x: number, y: number): boolean {
  const hit = hitTest(wb, x, y);
  if (hit.onRowHeader && hit.rowShown && !rowHidden(wb, hit.row)) {
    leaveEdit(wb);
    if (wb.selection.axis !== "rows") {
      selectRows(wb, hit.row);
    }
    wb.clicks.at = 0;
    contextMenu.value = { kind: "rows", x, y };
  } else if (hit.onColumnHeader && hit.column < contentColumns(wb)) {
    leaveEdit(wb);
    if (wb.selection.axis !== "columns") {
      selectColumns(wb, hit.column);
    }
    wb.clicks.at = 0;
    contextMenu.value = { kind: "columns", x, y };
  } else if (hit.inBody && hit.row < contentRows(wb) && !rowHidden(wb, hit.row)) {
    leaveEdit(wb);
    const keep =
      showingSelection(wb) &&
      wb.selection.axis === "cells" &&
      rangeContains(wb, hit.row, hit.column);
    if (!keep) {
      selectCell(wb, hit.row, hit.column);
    }
    contextMenu.value = { kind: "cells", x, y };
  } else {
    return false;
  }
  invalidate(wb);
  return true;
}

// The wheel scrolls rows, or columns with Shift; a sideways wheel scrolls
// columns too.
export function wheel(
  wb: WorkbookState,
  x: number,
  y: number,
  deltaX: number,
  deltaY: number,
  shift: boolean
): void {
  const bounds = wb.view.layout.bounds;
  if (
    x < bounds.x ||
    y < bounds.y ||
    x > bounds.x + bounds.width ||
    y > bounds.y + bounds.height
  ) {
    return;
  }
  const amount = (delta: number): number => {
    const steps = Math.max(1, Math.round(Math.abs(delta) / WheelStep));
    return delta < 0 ? -steps : steps;
  };
  if (shift) {
    scrollBy(wb, 0, amount(deltaY));
  } else {
    scrollBy(wb, amount(deltaY), deltaX !== 0 ? amount(deltaX) : 0);
  }
  invalidate(wb);
}
