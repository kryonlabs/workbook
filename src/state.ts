// Everything one open document needs while Workbook runs. Each concern owns
// its own record; the modules beside this one change them.

import { signal } from "ziran";
import type { Element, Signal } from "ziran";
import type {
  CellStyle,
  MergeRange,
  TabColor,
  Snapshot
} from "ziran/gnumeric/workbook";

export interface ImageHandleLike {
  readonly __ziranResource: number;
  readonly mime: string;
}

export interface ChartBounds {
  leftPts: number;
  topPts: number;
  rightPts: number;
  bottomPts: number;
}

export type SelectionAxis = "cells" | "rows" | "columns";
export type EditKind = "none" | "typing" | "deleting" | "other";
export type DragMode = "none" | "range" | "pick" | "fill";
export type FillAxis = "none" | "rows" | "columns";

// The selected cell, the far corner of its range and whether whole rows or
// columns are selected. `sheet` is the sheet the selection lives on, which can
// differ from the shown sheet while a formula picks references elsewhere.
export interface Selection {
  sheet: number;
  row: number;
  column: number;
  endRow: number;
  endColumn: number;
  axis: SelectionAxis;
}

export interface TextState {
  text: string;
  caret: number;
  anchor: number;
}

// The selected cell's editable text: always the full stored value, never the
// rounded display text, so committing an untouched edit changes nothing.
export interface Edit {
  text: string;
  original: string;
  caret: number;
  anchor: number;
  focused: boolean;
  recorded: boolean;
  history: TextState[];
  future: TextState[];
  run: EditKind;
  runEnd: number;
}

// The reference a click wrote into the formula being edited.
export interface ReferencePick {
  start: number;
  end: number;
  sheet: number;
  anchorRow: number;
  anchorColumn: number;
  row: number;
  column: number;
}

export interface Fill {
  axis: FillAxis;
  row: number;
  column: number;
}

export interface CopiedCells {
  range: EditorRange | null;
  sheet: number;
  row: number;
  column: number;
  text: string;
}

export interface UndoStep {
  cells: number;
  snapshot: EditorSnapshot;
  selection: Selection;
}

export interface BackgroundSave {
  pid: number;
  target: string;
  input: string;
  output: string;
  revision: number;
}

export interface Saving {
  dirty: boolean;
  loadFailed: boolean;
  retryAt: number;
  count: number;
  writer: BackgroundSave | null;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Where the shown rows and columns sit on screen. `rowTops` and
// `columnLefts` hold one extra entry: the bottom and right edges.
export interface GridLayout {
  bounds: Rect;
  firstRow: number;
  firstColumn: number;
  rowTops: number[];
  columnLefts: number[];
}

export interface View {
  sheet: number;
  scrollRow: number;
  scrollColumn: number;
  scrollDrag: {
    vertical: boolean;
    origin: number;
    first: number;
    limit: number;
  } | null;
  layout: GridLayout;
  tabScroll: number;
  tabSheet: number;
  tabCapacity: number;
  showHiddenSheets: boolean;
  zoom: number;
}

export interface Clicks {
  at: number;
  row: number;
  column: number;
}

export interface ChartImage {
  sheet: number;
  index: number;
  revision: number;
  width: number;
  height: number;
  image: ImageHandleLike;
}

export interface WorkbookClipboard {
  read: () => string;
  write: (text: string) => boolean;
  hasText: () => boolean;
}

export interface DocumentFiles {
  open: (path: string) => EditorDocument | null;
  access: (path: string) => boolean;
  mkdir: (path: string) => boolean;
  poll: (pid: number) => number;
  rename: (source: string, destination: string) => boolean;
  spawn: (program: string, args: string[]) => number;
  unlink: (path: string) => boolean;
  wait: (pid: number) => number;
}

export type EditorSnapshot = Snapshot & {
  release?: () => void;
};

// The editor and the guest protocol use the same subset of both engines.
// Native range handles and host tokens need releasing after the last paste.
export interface EditorRange {
  release?: () => void;
  rows: () => number;
  columns: () => number;
}

export interface EditorDocument {
  free: () => void;
  revision: () => number;
  sheetCount: () => number;
  sheetName: (sheet: number) => string;
  sheetVisible: (sheet: number) => boolean;
  setSheetVisible: (sheet: number, visible: boolean) => boolean;
  addSheet: (name: string) => boolean;
  renameSheet: (sheet: number, name: string) => boolean;
  duplicateSheet: (sheet: number, name: string) => boolean;
  moveSheet: (sheet: number, to: number) => boolean;
  deleteSheet: (sheet: number) => boolean;
  setSheetTabColor: (sheet: number, rgba: number) => boolean;
  sheetTabColor: (sheet: number) => TabColor | null;
  rows: (sheet: number) => number;
  columns: (sheet: number) => number;
  cellCount: () => number;
  cellText: (sheet: number, row: number, column: number) => string;
  cellDisplay: (sheet: number, row: number, column: number) => string;
  setCell: (sheet: number, row: number, column: number, text: string) => boolean;
  evaluate: () => void;
  evaluateChanged: (sheet: number) => void;
  editStructure: (sheet: number, at: number, count: number, rows: boolean, insert: boolean) => boolean;
  rowHidden: (sheet: number, row: number) => boolean;
  colHidden: (sheet: number, column: number) => boolean;
  setRowsHidden: (sheet: number, first: number, last: number, hidden: boolean) => boolean;
  colWidth: (sheet: number, column: number) => number;
  rowHeight: (sheet: number, row: number) => number;
  colDistancePts: (sheet: number, from: number, to: number) => number;
  rowDistancePts: (sheet: number, from: number, to: number) => number;
  cellMerge: (sheet: number, row: number, column: number) => MergeRange | null;
  cellStyle: (sheet: number, row: number, column: number) => CellStyle | null;
  styleRange: (sheet: number, r0: number, c0: number, r1: number, c1: number, background: number, ink: number, bold: boolean) => boolean;
  formatRange: (sheet: number, r0: number, c0: number, r1: number, c1: number, format: number) => boolean;
  chartCount: (sheet: number) => number;
  copyRange: (sheet: number, r0: number, c0: number, r1: number, c1: number) => EditorRange | null;
  pasteRange: (sheet: number, row: number, column: number, range: EditorRange) => boolean;
  restore: (snapshot: Snapshot) => boolean;
  csvText: () => string | null;
  isOds: () => boolean;
  save: (path: string, privateSave?: boolean) => boolean;
  chartBounds: (sheet: number, chart: number) => ChartBounds | null;
  chartView?: (sheet: number, index: number, width: number, height: number) => Element | null;
  chartPng: (sheet: number, chart: number, width: number, height: number) => ImageHandleLike | null;
  snapshot: () => EditorSnapshot | null;
  canAutosave?: (path: string) => boolean;
  releaseChart?: (image: ImageHandleLike) => void;
}

export interface WorkbookState {
  clipboard: WorkbookClipboard;
  files?: DocumentFiles;
  book: EditorDocument | null;
  path: string;
  status: string;
  revision: number;
  selection: Selection;
  edit: Edit;
  pick: ReferencePick;
  fill: Fill;
  drag: DragMode;
  copied: CopiedCells;
  undo: UndoStep[];
  redo: UndoStep[];
  saving: Saving;
  view: View;
  clicks: Clicks;
  charts: ChartImage[];
  version: Signal<number>;
}

export const NoRect: Rect = { x: 0, y: 0, width: 0, height: 0 };

export function freshEdit(): Edit {
  return {
    text: "",
    original: "",
    caret: 0,
    anchor: 0,
    focused: false,
    recorded: false,
    history: [],
    future: [],
    run: "none",
    runEnd: 0
  };
}

export function freshPick(): ReferencePick {
  return {
    start: -1,
    end: -1,
    sheet: -1,
    anchorRow: -1,
    anchorColumn: -1,
    row: -1,
    column: -1
  };
}

export function freshSelection(): Selection {
  return { sheet: 0, row: 0, column: 0, endRow: 0, endColumn: 0, axis: "cells" };
}

export function freshCopied(): CopiedCells {
  return { range: null, sheet: -1, row: 0, column: 0, text: "" };
}

export function freshLayout(): GridLayout {
  return { bounds: NoRect, firstRow: 0, firstColumn: 0, rowTops: [], columnLefts: [] };
}

export function createState(
  clipboard: WorkbookClipboard,
  files?: DocumentFiles
): WorkbookState {
  return {
    clipboard,
    files,
    book: null,
    path: "",
    status: "",
    revision: 0,
    selection: freshSelection(),
    edit: freshEdit(),
    pick: freshPick(),
    fill: { axis: "none", row: -1, column: -1 },
    drag: "none",
    copied: freshCopied(),
    undo: [],
    redo: [],
    saving: { dirty: false, loadFailed: false, retryAt: 0, count: 0, writer: null },
    view: {
      sheet: 0,
      scrollRow: 0,
      scrollColumn: 0,
      scrollDrag: null,
      layout: freshLayout(),
      tabScroll: 0,
      tabSheet: -1,
      tabCapacity: 0,
      showHiddenSheets: false,
      zoom: 100
    },
    clicks: { at: 0, row: -1, column: -1 },
    charts: [],
    version: signal(0)
  };
}

// Asks the views to render again.
export function invalidate(wb: WorkbookState): void {
  wb.version.value = wb.version.value + 1;
}

export function setStatus(wb: WorkbookState, status: string): void {
  wb.status = status;
  invalidate(wb);
}

export function cellText(
  wb: WorkbookState,
  sheet: number,
  row: number,
  column: number
): string {
  return wb.book ? wb.book.cellText(sheet, row, column) : "";
}

export function sheetNames(wb: WorkbookState): string[] {
  const names: string[] = [];
  const book = wb.book;
  if (book) {
    for (let index = 0; index < book.sheetCount(); index += 1) {
      names.push(book.sheetName(index));
    }
  }
  return names;
}

// True while the shown sheet is the one the selection lives on.
export function showingSelection(wb: WorkbookState): boolean {
  return wb.view.sheet === wb.selection.sheet;
}

export function formulaEditing(wb: WorkbookState): boolean {
  return wb.edit.focused && wb.edit.text.charAt(0) === "=";
}

// True while a picked reference is shown on the current sheet.
export function pickShown(wb: WorkbookState): boolean {
  return formulaEditing(wb) && wb.pick.start >= 0 && wb.pick.sheet === wb.view.sheet;
}

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}
