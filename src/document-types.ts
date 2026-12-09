// The parts of the gnumeric module's workbook handle that Workbook uses.
// Published package declarations carry values only, so the handle's shape
// is named here. Positions are zero based and colors pack as 0xRRGGBBAA.

import type { Resource } from "ziran";

export interface CellStyle {
  bgRgba: number;
  fgRgba: number;
  hasBg: boolean;
  hasFg: boolean;
  bold: boolean;
  italic: boolean;
  alignH: number;
  fontSize: number;
  borderTopRgba: number;
  borderBottomRgba: number;
  borderLeftRgba: number;
  borderRightRgba: number;
  borderTopWidth: number;
  borderBottomWidth: number;
  borderLeftWidth: number;
  borderRightWidth: number;
}

export interface MergeRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface TabColor {
  bgRgba: number;
  fgRgba: number;
  hasBg: boolean;
  hasFg: boolean;
}

export interface ChartBounds {
  leftPts: number;
  topPts: number;
  rightPts: number;
  bottomPts: number;
}

export interface RangeClipboard {
  rows: () => number;
  columns: () => number;
}

export interface Snapshot {
  cells: () => number;
  uri: () => string;
}

export interface Workbook {
  free: () => void;
  isOds: () => boolean;
  sheetCount: () => number;
  sheetName: (index: number) => string;
  sheetVisible: (index: number) => boolean;
  addSheet: (name: string) => boolean;
  rows: (sheet: number) => number;
  columns: (sheet: number) => number;
  // The full stored value: formulas as written, numbers at full precision.
  cellText: (sheet: number, row: number, column: number) => string;
  // The formatted text the grid shows.
  cellDisplay: (sheet: number, row: number, column: number) => string;
  setCell: (sheet: number, row: number, column: number, text: string) => boolean;
  evaluate: () => void;
  evaluateChanged: (sheet: number) => void;
  editStructure: (
    sheet: number,
    at: number,
    count: number,
    rows: boolean,
    insert: boolean
  ) => boolean;
  rowHidden: (sheet: number, row: number) => boolean;
  colHidden: (sheet: number, column: number) => boolean;
  setRowsHidden: (
    sheet: number,
    first: number,
    last: number,
    hidden: boolean
  ) => boolean;
  colWidth: (sheet: number, column: number) => number;
  rowHeight: (sheet: number, row: number) => number;
  colDistancePts: (sheet: number, from: number, to: number) => number;
  rowDistancePts: (sheet: number, from: number, to: number) => number;
  cellMerge: (sheet: number, row: number, column: number) => MergeRange | null;
  cellStyle: (sheet: number, row: number, column: number) => CellStyle | null;
  styleRange: (
    sheet: number,
    top: number,
    left: number,
    bottom: number,
    right: number,
    fill: number,
    ink: number,
    bold: boolean
  ) => boolean;
  formatRange: (
    sheet: number,
    top: number,
    left: number,
    bottom: number,
    right: number,
    format: number
  ) => boolean;
  sheetTabColor: (sheet: number) => TabColor | null;
  chartCount: (sheet: number) => number;
  chartBounds: (sheet: number, chart: number) => ChartBounds | null;
  chartPng: (
    sheet: number,
    chart: number,
    width: number,
    height: number
  ) => Resource | null;
  copyRange: (
    sheet: number,
    top: number,
    left: number,
    bottom: number,
    right: number
  ) => RangeClipboard | null;
  pasteRange: (
    sheet: number,
    row: number,
    column: number,
    cells: RangeClipboard
  ) => boolean;
  snapshot: () => Snapshot | null;
  restore: (snapshot: Snapshot) => boolean;
  // Writes .ods, .csv or .gnumeric by the path's extension.
  save: (path: string) => boolean;
}
