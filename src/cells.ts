// How grid cells look: display text, fill, ink, font and alignment, with the
// selection tint applied. A merged range shows its first cell's content
// across the whole range.

import { blend, cssColor, inkOn, SelectionBlue, SelectionWash, White } from "./colors";
import type { CellStyle, MergeRange } from "ziran/gnumeric/workbook";
import { columnHidden, rangeBounds, rowHidden, zoomFactor } from "./layout";
import { DefaultFontSize } from "./metrics";
import { rangeContains } from "./selection";
import { showingSelection } from "./state";
import type { Rect, WorkbookState } from "./state";

export type Alignment = "left" | "center" | "right";

export interface CellLook {
  style: CellStyle | null;
  automatic: boolean;
  text: string;
  fill: string;
  ink: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: Alignment;
  fontSize: number;
}

export interface MergedArea {
  key: string;
  bounds: Rect;
  look: CellLook;
}

// Gnumeric horizontal alignment values.
const AlignLeft = 2;
const AlignRight = 4;
const AlignCenter = 8;
const AlignCenterAcross = 64;

export function looksNumeric(text: string): boolean {
  let digits = 0;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code >= 48 && code <= 57) {
      digits += 1;
    } else if ("-+.,$% ()".indexOf(text.charAt(at)) < 0) {
      return false;
    }
  }
  return digits > 0;
}

function alignment(style: CellStyle | null, text: string): Alignment {
  const align = style ? style.alignH : 0;
  if (align === AlignRight) {
    return "right";
  }
  if (align === AlignCenter || align === AlignCenterAcross) {
    return "center";
  }
  if (align === AlignLeft) {
    return "left";
  }
  return looksNumeric(text) ? "right" : "left";
}

// Document font sizes are points; the grid draws pixels.
export function fontPixels(style: CellStyle | null): number {
  if (!style || style.fontSize <= 0) {
    return DefaultFontSize;
  }
  return Math.max(6, Math.min(96, Math.floor(style.fontSize * 1.33 + 0.5)));
}

// The selected range is tinted except its active cell. Styled fills and ODS
// documents keep their colors under a blue wash; plain cells turn light blue.
function cellFill(
  wb: WorkbookState,
  row: number,
  column: number,
  style: CellStyle | null
): number {
  const styled = style !== null && style.hasBg;
  const fill = styled && style ? style.bgRgba : White;
  const active = row === wb.selection.row && column === wb.selection.column;
  if (!showingSelection(wb) || active || !rangeContains(wb, row, column)) {
    return fill;
  }
  const ods = wb.book ? wb.book.isOds() : false;
  return styled || ods ? blend(fill, SelectionBlue, 56) : SelectionWash;
}

export function mergeAt(
  wb: WorkbookState,
  row: number,
  column: number
): MergeRange | null {
  return wb.book ? wb.book.cellMerge(wb.view.sheet, row, column) : null;
}

// The look of the cell shown at (row, column); inside a merged range the
// content comes from the range's first cell.
export function cellLook(wb: WorkbookState, row: number, column: number): CellLook {
  const book = wb.book;
  const merge = mergeAt(wb, row, column);
  const sourceRow = merge ? merge.startRow : row;
  const sourceColumn = merge ? merge.startCol : column;
  const text = book ? book.cellDisplay(wb.view.sheet, sourceRow, sourceColumn) : "";
  const style = book ? book.cellStyle(wb.view.sheet, sourceRow, sourceColumn) : null;
  const fill = cellFill(wb, row, column, style);
  const zoom = zoomFactor(wb);
  return {
    text,
    style,
    automatic: (!style || (!style.hasBg && !style.hasFg)) && fill === White,
    fill: cssColor(fill),
    ink: style && style.hasFg ? cssColor(style.fgRgba) : inkOn(fill),
    bold: style ? style.bold : false,
    italic: style ? style.italic : false,
    underline: style ? style.underline : false,
    align: alignment(style, text),
    fontSize: Math.max(6, Math.round(fontPixels(style) * zoom))
  };
}

// A merged range is drawn once, from its first shown cell, over the shown
// part of the range.
export function mergedArea(
  wb: WorkbookState,
  merge: MergeRange,
  row: number,
  column: number
): MergedArea | null {
  const layout = wb.view.layout;
  let firstRow = Math.max(merge.startRow, layout.firstRow);
  while (firstRow <= merge.endRow && rowHidden(wb, firstRow)) {
    firstRow += 1;
  }
  let firstColumn = Math.max(merge.startCol, layout.firstColumn);
  while (firstColumn <= merge.endCol && columnHidden(wb, firstColumn)) {
    firstColumn += 1;
  }
  if (row !== firstRow || column !== firstColumn) {
    return null;
  }
  const bounds = rangeBounds(layout, firstRow, firstColumn, merge.endRow, merge.endCol);
  if (bounds.width <= 0 || bounds.height <= 0) {
    return null;
  }
  return { key: `merge${row}_${column}`, bounds, look: cellLook(wb, row, column) };
}
