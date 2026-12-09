// The fill handle: dragging the selection's corner repeats its cells down or
// across, moving relative references in formulas as they go.

import { relocate } from "ziran/formula/reference";
import { recordChange } from "./history";
import {
  columnLeft,
  rangeBounds,
  rowHidden,
  rowOnScreen,
  columnOnScreen,
  rowTop
} from "./layout";
import { bottomRow, leftColumn, rightColumn, settleChange, topRow } from "./selection";
import { cellText, NoRect, showingSelection } from "./state";
import type { Rect, WorkbookState } from "./state";

const HandleSize = 11;

function wrap(value: number, size: number): number {
  const remainder = value % size;
  return remainder < 0 ? remainder + size : remainder;
}

// The handle on the selection's bottom-right corner, when it can be dragged.
export function fillHandle(wb: WorkbookState): Rect {
  const layout = wb.view.layout;
  const row = bottomRow(wb);
  const column = rightColumn(wb);
  const usable =
    wb.selection.axis === "cells" &&
    !wb.edit.focused &&
    showingSelection(wb) &&
    !rowHidden(wb, row) &&
    rowOnScreen(layout, row) &&
    columnOnScreen(layout, column);
  if (!usable) {
    return NoRect;
  }
  const x = columnLeft(layout, column + 1);
  const y = rowTop(layout, row + 1);
  return { x: x - 6, y: y - 6, width: HandleSize, height: HandleSize };
}

export function startFill(wb: WorkbookState): void {
  wb.drag = "fill";
  wb.fill.axis = "none";
}

// Points the fill at a cell: down or up when the pointer moved further
// vertically than horizontally past the selection, otherwise sideways.
export function aimFill(wb: WorkbookState, row: number, column: number): void {
  const vertical = Math.max(row - bottomRow(wb), topRow(wb) - row);
  const horizontal = Math.max(column - rightColumn(wb), leftColumn(wb) - column);
  wb.fill.axis = "none";
  if (vertical <= 0 && horizontal <= 0) {
    return;
  }
  if (vertical >= horizontal) {
    wb.fill.axis = "rows";
    wb.fill.row = row;
  } else {
    wb.fill.axis = "columns";
    wb.fill.column = column;
  }
}

interface FillArea {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

function fillArea(wb: WorkbookState): FillArea {
  const fill = wb.fill;
  return {
    top: fill.axis === "rows" ? Math.min(topRow(wb), fill.row) : topRow(wb),
    bottom: fill.axis === "rows" ? Math.max(bottomRow(wb), fill.row) : bottomRow(wb),
    left:
      fill.axis === "columns" ? Math.min(leftColumn(wb), fill.column) : leftColumn(wb),
    right:
      fill.axis === "columns" ? Math.max(rightColumn(wb), fill.column) : rightColumn(wb)
  };
}

// The area the fill will cover while the handle is dragged.
export function fillPreview(wb: WorkbookState): Rect {
  if (wb.drag !== "fill" || wb.fill.axis === "none") {
    return NoRect;
  }
  const area = fillArea(wb);
  return rangeBounds(wb.view.layout, area.top, area.left, area.bottom, area.right);
}

export function applyFill(wb: WorkbookState): void {
  const book = wb.book;
  if (!book || wb.fill.axis === "none") {
    return;
  }
  recordChange(wb);
  const top = topRow(wb);
  const left = leftColumn(wb);
  const height = bottomRow(wb) - top + 1;
  const width = rightColumn(wb) - left + 1;
  const area = fillArea(wb);
  for (let row = area.top; row <= area.bottom; row += 1) {
    for (let column = area.left; column <= area.right; column += 1) {
      const inside =
        row >= top && row < top + height && column >= left && column < left + width;
      if (inside) {
        continue;
      }
      const sourceRow = top + wrap(row - top, height);
      const sourceColumn = left + wrap(column - left, width);
      const source = cellText(wb, wb.view.sheet, sourceRow, sourceColumn);
      const moved = relocate(source, row - sourceRow, column - sourceColumn);
      book.setCell(wb.view.sheet, row, column, moved.length > 0 ? moved : source);
    }
  }
  wb.fill.axis = "none";
  wb.selection.row = area.top;
  wb.selection.column = area.left;
  wb.selection.endRow = area.bottom;
  wb.selection.endColumn = area.right;
  settleChange(wb);
}
