// How grid cells look: display text, fill, ink, font and alignment, with the
// selection tint applied. A merged range shows its first cell's content
// across the whole range.

import { blend, cssColor, inkOn, paperFor, SelectionTint } from "./colors";
import type { CellStyle, MergeRange } from "ziran/spreadsheet/workbook";
import { columnHidden, rangeBounds, rowHidden, zoomFactor } from "./layout";
import { DefaultFontSize } from "./metrics";
import { rangeContains } from "./selection";
import { showingSelection } from "./state";
import type { Rect, WorkbookState } from "./state";

export type Alignment = "left" | "center" | "right";

// JSON documents store only the style properties that were explicitly set.
// Keep those omissions intact when the document is saved.
export type DisplayStyle = Partial<CellStyle>;

export function styleAt(wb: WorkbookState, row: number, column: number): DisplayStyle | null {
  return wb.book ? wb.book.cellStyle(wb.view.sheet, row, column) : null;
}

export interface CellLook {
  style: DisplayStyle | null;
  text: string;
  selected: boolean;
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

function alignment(style: DisplayStyle | null, text: string): Alignment {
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
export function fontPixels(style: DisplayStyle | null): number {
  const points = style?.fontSize ?? 0;
  if (points <= 0) {
    return DefaultFontSize;
  }
  return Math.max(6, Math.min(96, Math.floor(points * 1.33 + 0.5)));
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
  const style = styleAt(wb, sourceRow, sourceColumn);
  const active =
    wb.selection.axis === "cells" &&
    row === wb.selection.row &&
    column === wb.selection.column;
  const selected = !active && showingSelection(wb) && rangeContains(wb, row, column);
  // Gnumeric reports black ink even on a new blank sheet. Treat unfilled
  // default black as theme text for display only. Never change document styles.
  const automatic =
    !style || (!style.hasBg && (!style.hasFg || style.fgRgba === 0x000000ff));
  const base = style && style.hasBg ? (style.bgRgba ?? 0) : paperFor(style?.fgRgba || 0);
  const fill = selected && !automatic ? blend(base, SelectionTint, 48) : base;
  const zoom = zoomFactor(wb);
  return {
    text,
    style,
    selected,
    fill: automatic ? "" : cssColor(fill),
    ink: automatic ? "" : style && style.hasFg ? cssColor(style.fgRgba ?? 0) : inkOn(fill),
    bold: style?.bold ?? false,
    italic: style?.italic ?? false,
    underline: style?.underline ?? false,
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
