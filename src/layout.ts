// Grid geometry: row heights and column widths from the document, which rows
// and columns fit on screen, where they sit and which cell a point hits.

import {
  DefaultColumnWidth,
  DefaultRowHeight,
  HeaderHeight,
  HiddenRowHeight,
  MaxColumns,
  MaxColumnWidth,
  MaxRowHeight,
  MaxRows,
  MaxVisibleCells,
  MaxVisibleColumns,
  MaxVisibleRows,
  MinColumnWidth,
  MinRowHeight,
  PixelsPerPoint,
  RowHeaderWidth
} from "./metrics";
import { clamp, NoRect, pickShown } from "./state";
import type { GridLayout, Rect, WorkbookState } from "./state";

export function rowHidden(wb: WorkbookState, row: number): boolean {
  return wb.book ? wb.book.rowHidden(wb.view.sheet, row) : false;
}

export function columnHidden(wb: WorkbookState, column: number): boolean {
  return wb.book ? wb.book.colHidden(wb.view.sheet, column) : false;
}

// The view's zoom level scales cell sizes, not the row and column headers.
export function zoomFactor(wb: WorkbookState): number {
  return wb.view.zoom >= 10 ? wb.view.zoom / 100 : 1;
}

// A hidden row shows as a thin bar to click open; a longer hidden run keeps
// only its first three bars.
export function rowHeight(wb: WorkbookState, row: number): number {
  if (rowHidden(wb, row)) {
    const runContinues =
      row >= 3 &&
      rowHidden(wb, row - 1) &&
      rowHidden(wb, row - 2) &&
      rowHidden(wb, row - 3);
    return runContinues ? 0 : HiddenRowHeight;
  }
  const height = wb.book ? wb.book.rowHeight(wb.view.sheet, row) : 0;
  const full =
    height > 0 ? clamp(height, MinRowHeight, MaxRowHeight) : DefaultRowHeight;
  return Math.max(4, Math.round(full * zoomFactor(wb)));
}

export function columnWidth(wb: WorkbookState, column: number): number {
  if (columnHidden(wb, column)) {
    return 0;
  }
  const width = wb.book ? wb.book.colWidth(wb.view.sheet, column) : 0;
  const full =
    width > 0 ? clamp(width, MinColumnWidth, MaxColumnWidth) : DefaultColumnWidth;
  return Math.max(4, Math.round(full * zoomFactor(wb)));
}

// Lays the shown sheet out inside `bounds` from the current scroll position.
export function layoutGrid(wb: WorkbookState, bounds: Rect): GridLayout {
  const firstRow = wb.view.scrollRow;
  const firstColumn = wb.view.scrollColumn;
  const rowTops: number[] = [bounds.y + HeaderHeight];
  const bottom = bounds.y + bounds.height;
  let row = firstRow;
  while (
    rowTops[rowTops.length - 1] < bottom &&
    row < MaxRows &&
    rowTops.length <= MaxVisibleRows
  ) {
    rowTops.push(rowTops[rowTops.length - 1] + rowHeight(wb, row));
    row += 1;
  }
  const rowCount = Math.max(1, rowTops.length - 1);
  const columnLimit = Math.max(
    1,
    Math.min(MaxVisibleColumns, Math.floor(MaxVisibleCells / rowCount))
  );
  const columnLefts: number[] = [bounds.x + RowHeaderWidth];
  const right = bounds.x + bounds.width;
  let column = firstColumn;
  while (
    columnLefts[columnLefts.length - 1] < right &&
    column < MaxColumns &&
    columnLefts.length <= columnLimit
  ) {
    columnLefts.push(columnLefts[columnLefts.length - 1] + columnWidth(wb, column));
    column += 1;
  }
  if (rowTops.length < 2) {
    rowTops.push(rowTops[0] + rowHeight(wb, firstRow));
  }
  if (columnLefts.length < 2) {
    columnLefts.push(columnLefts[0] + columnWidth(wb, firstColumn));
  }
  return { bounds, firstRow, firstColumn, rowTops, columnLefts };
}

export function visibleRows(layout: GridLayout): number {
  return layout.rowTops.length - 1;
}

export function visibleColumns(layout: GridLayout): number {
  return layout.columnLefts.length - 1;
}

export function lastVisibleRow(layout: GridLayout): number {
  return layout.firstRow + visibleRows(layout) - 1;
}

export function lastVisibleColumn(layout: GridLayout): number {
  return layout.firstColumn + visibleColumns(layout) - 1;
}

export function rowOnScreen(layout: GridLayout, row: number): boolean {
  return row >= layout.firstRow && row <= lastVisibleRow(layout);
}

export function columnOnScreen(layout: GridLayout, column: number): boolean {
  return column >= layout.firstColumn && column <= lastVisibleColumn(layout);
}

// The top edge of a shown row; one past the last shown row gives the bottom.
export function rowTop(layout: GridLayout, row: number): number {
  return layout.rowTops[row - layout.firstRow];
}

export function columnLeft(layout: GridLayout, column: number): number {
  return layout.columnLefts[column - layout.firstColumn];
}

export function rowAt(layout: GridLayout, y: number): number {
  let index = 0;
  while (index < visibleRows(layout) - 1 && y >= layout.rowTops[index + 1]) {
    index += 1;
  }
  return layout.firstRow + index;
}

export function columnAt(layout: GridLayout, x: number): number {
  let index = 0;
  const last = visibleColumns(layout) - 1;
  while (index < last) {
    const left = layout.columnLefts[index];
    const right = layout.columnLefts[index + 1];
    if (right > left && x < right) {
      return layout.firstColumn + index;
    }
    index += 1;
  }
  return layout.firstColumn + last;
}

// The on-screen rectangle of a cell range, cut to the shown cells.
export function rangeBounds(
  layout: GridLayout,
  firstRow: number,
  firstColumn: number,
  lastRow: number,
  lastColumn: number
): Rect {
  const top = Math.max(firstRow, layout.firstRow);
  const bottom = Math.min(lastRow, lastVisibleRow(layout));
  const left = Math.max(firstColumn, layout.firstColumn);
  const right = Math.min(lastColumn, lastVisibleColumn(layout));
  if (top > bottom || left > right) {
    return NoRect;
  }
  const x = columnLeft(layout, left);
  const y = rowTop(layout, top);
  const gridRight = layout.bounds.x + layout.bounds.width;
  const gridBottom = layout.bounds.y + layout.bounds.height;
  return {
    x,
    y,
    width: Math.min(columnLeft(layout, right + 1), gridRight) - x,
    height: Math.min(rowTop(layout, bottom + 1), gridBottom) - y
  };
}

function chartsExtent(wb: WorkbookState, bottom: boolean): number {
  const book = wb.book;
  if (!book) {
    return 0;
  }
  let edge = 0;
  const count = Math.min(book.chartCount(wb.view.sheet), 24);
  for (let index = 0; index < count; index += 1) {
    const bounds = book.chartBounds(wb.view.sheet, index);
    if (bounds) {
      edge = Math.max(edge, bottom ? bounds.bottomPts : bounds.rightPts);
    }
  }
  return edge;
}

function reachedRow(wb: WorkbookState): number {
  let row = Math.max(wb.selection.row, wb.selection.endRow);
  if (wb.drag === "fill" && wb.fill.axis === "rows") {
    row = Math.max(row, wb.fill.row);
  }
  if (pickShown(wb)) {
    row = Math.max(row, wb.pick.anchorRow, wb.pick.row);
  }
  return row;
}

function reachedColumn(wb: WorkbookState): number {
  let column = Math.max(wb.selection.column, wb.selection.endColumn);
  if (wb.drag === "fill" && wb.fill.axis === "columns") {
    column = Math.max(column, wb.fill.column);
  }
  if (pickShown(wb)) {
    column = Math.max(column, wb.pick.anchorColumn, wb.pick.column);
  }
  return column;
}

// Rows the shown sheet uses, including room for its charts and for the
// selection, fill and reference pick that may reach past the data.
export function contentRows(wb: WorkbookState): number {
  const book = wb.book;
  if (!book) {
    return 8;
  }
  let rows = Math.max(
    lastVisibleRow(wb.view.layout) + 1,
    book.rows(wb.view.sheet),
    reachedRow(wb) + 1
  );
  const chartBottom = chartsExtent(wb, true);
  if (chartBottom > 0) {
    let row = 0;
    while (row < 512 && book.rowDistancePts(wb.view.sheet, 0, row) < chartBottom) {
      row += 1;
    }
    rows = Math.max(rows, row + 2);
  }
  return Math.min(rows, MaxRows);
}

export function contentColumns(wb: WorkbookState): number {
  const book = wb.book;
  if (!book) {
    return 8;
  }
  let columns = Math.max(
    lastVisibleColumn(wb.view.layout) + 1,
    book.columns(wb.view.sheet),
    reachedColumn(wb) + 1
  );
  const chartRight = chartsExtent(wb, false);
  if (chartRight > 0) {
    let column = 0;
    while (column < 128 && book.colDistancePts(wb.view.sheet, 0, column) < chartRight) {
      column += 1;
    }
    columns = Math.max(columns, column + 1);
  }
  return Math.min(columns, MaxColumns);
}

// Screen x of a sheet position given in points from the sheet's left edge.
export function pointsToX(
  wb: WorkbookState,
  layout: GridLayout,
  points: number
): number {
  const book = wb.book;
  if (!book) {
    return layout.bounds.x;
  }
  const sheet = wb.view.sheet;
  let column = layout.firstColumn;
  let x = layout.bounds.x + RowHeaderWidth;
  let at = book.colDistancePts(sheet, 0, column);
  if (points >= at) {
    while (column < 512) {
      const step = book.colDistancePts(sheet, column, column + 1);
      const width = columnWidth(wb, column);
      if (step > 0 && points <= at + step) {
        return x + ((points - at) / step) * width;
      }
      at += step;
      x += width;
      column += 1;
    }
    return x + (points - at) * PixelsPerPoint;
  }
  column -= 1;
  while (column >= 0) {
    const step = book.colDistancePts(sheet, column, column + 1);
    const width = columnWidth(wb, column);
    x -= width;
    at -= step;
    if (step > 0 && points >= at) {
      return x + ((points - at) / step) * width;
    }
    column -= 1;
  }
  return x + (points - at) * PixelsPerPoint;
}

export function pointsToY(
  wb: WorkbookState,
  layout: GridLayout,
  points: number
): number {
  const book = wb.book;
  if (!book) {
    return layout.bounds.y;
  }
  const sheet = wb.view.sheet;
  let row = layout.firstRow;
  let y = layout.bounds.y + HeaderHeight;
  let at = book.rowDistancePts(sheet, 0, row);
  if (points >= at) {
    while (row < 2048) {
      const step = book.rowDistancePts(sheet, row, row + 1);
      const height = rowHeight(wb, row);
      if (step > 0 && points <= at + step) {
        return y + ((points - at) / step) * height;
      }
      at += step;
      y += height;
      row += 1;
    }
    return y + (points - at) * PixelsPerPoint;
  }
  row -= 1;
  while (row >= 0) {
    const step = book.rowDistancePts(sheet, row, row + 1);
    const height = rowHeight(wb, row);
    y -= height;
    at -= step;
    if (step > 0 && points >= at) {
      return y + ((points - at) / step) * height;
    }
    row -= 1;
  }
  return y + (points - at) * PixelsPerPoint;
}
