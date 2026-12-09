// The spreadsheet editor state machine, ported from the legacy editor:
// selection, formula bar and in-cell editing with word-grouped undo,
// reference picking, fill handle, copy/cut/paste with style retention,
// snapshot undo/redo, row and column structure edits, hidden rows, format
// commands, sheet tabs, embedded charts and automatic saving. Edit text is
// an unbounded string and the buffer always holds the cell's full real
// value, never the formatted display text.

import { signal, Signal } from "ziran";
import {
  CellStyle,
  Clipboard,
  createWorkbook,
  ImageHandleLike,
  MergeRange,
  openWorkbook,
  Snapshot,
  Workbook
} from "../../../../modules/gnumeric/workbook";
import { read, hasText, write } from "../../../../modules/clipboard/clipboard";
import {
  access,
  exePath,
  mkdir,
  poll,
  rename,
  spawn,
  unlink,
  wait
} from "../../../../modules/process/process";
import {
  formulaColName,
  formulaFindRef,
  formulaRelocate,
  formulaSheetPrefix,
  MaxColumns,
  MaxRows,
  SheetNames
} from "./engine";
import { HeaderHeight, packedToCss, Rect, RowHeaderWidth } from "./grid";

const UndoLimit = 100;
const UndoCellBudget = 2000000;
const EditUndoLimit = 64;
const AutosaveDelayMs = 500;
const SaveRetryMs = 2000;
const ChartCacheLimit = 24;

const DragNone = 0;
const DragRange = 1;
const DragPick = 2;
const DragFill = 3;

const EditTyping = 1;
const EditDeleting = 2;
const EditOther = 3;

interface UndoStep {
  snapshot: Snapshot;
  sheet: number;
  row: number;
  column: number;
  rangeRow: number;
  rangeColumn: number;
  axis: number;
}

interface EditTextState {
  text: string;
  cursor: number;
  anchor: number;
}

interface ChartSlot {
  sheet: number;
  index: number;
  changeCount: number;
  width: number;
  height: number;
  image: ImageHandleLike | null;
}

export function fileName(path: string): string {
  let at = path.length;
  while (at > 0 && path.charAt(at - 1) !== "/") {
    at -= 1;
  }
  return path.slice(at);
}

/** ASCII case-fold equality for extension checks. */
export function foldEqual(text: string, suffix: string): boolean {
  if (text.length !== suffix.length) {
    return false;
  }
  for (let at = 0; at < text.length; at += 1) {
    let a = text.charCodeAt(at);
    let b = suffix.charCodeAt(at);
    if (a >= 65 && a <= 90) {
      a += 32;
    }
    if (b >= 65 && b <= 90) {
      b += 32;
    }
    if (a !== b) {
      return false;
    }
  }
  return true;
}

export function isCsvPath(name: string): boolean {
  return name.length >= 4 && foldEqual(name.slice(-4), ".csv");
}

export function isOdsPath(name: string): boolean {
  return name.length >= 4 && foldEqual(name.slice(-4), ".ods");
}

export function isGnumericPath(name: string): boolean {
  return name.length >= 9 && foldEqual(name.slice(-9), ".gnumeric");
}

export function documentPath(name: string): boolean {
  return isCsvPath(name) || isOdsPath(name) || isGnumericPath(name);
}

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

function dropLastState(items: EditTextState[]): EditTextState[] {
  const kept: EditTextState[] = [];
  for (let at = 0; at + 1 < items.length; at += 1) {
    kept.push(items[at]);
  }
  return kept;
}

function dropFirstSteps(items: UndoStep[]): UndoStep[] {
  const kept: UndoStep[] = [];
  for (let at = 1; at < items.length; at += 1) {
    kept.push(items[at]);
  }
  return kept;
}

function dropSlotAt(items: ChartSlot[], gone: number): ChartSlot[] {
  const kept: ChartSlot[] = [];
  for (let at = 0; at < items.length; at += 1) {
    if (at !== gone) {
      kept.push(items[at]);
    }
  }
  return kept;
}

function dropLastSteps(items: UndoStep[]): UndoStep[] {
  const kept: UndoStep[] = [];
  for (let at = 0; at + 1 < items.length; at += 1) {
    kept.push(items[at]);
  }
  return kept;
}

function moveSlotToBack(items: ChartSlot[], which: number): ChartSlot[] {
  const kept: ChartSlot[] = [];
  const moving = items[which];
  for (let at = 0; at < items.length; at += 1) {
    if (at !== which) {
      kept.push(items[at]);
    }
  }
  kept.push(moving);
  return kept;
}

function wordByte(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 ||
    code === 46 ||
    code === 36 ||
    code >= 128
  );
}

function mono(): number {
  return Date.now();
}

/** The whole editor state; the functions below take it as their first
    argument, mirroring the legacy editor struct plus functions. */
export interface Editor {
  workbook: Workbook | null;
  dataPath: string;
  dataDirectory: string;
  status: string;
  sheetIndex: number;
  selectedRow: number;
  selectedColumn: number;
  rangeRow: number;
  rangeColumn: number;
  selectionAxis: number;
  // 0 cell, 1 row, 2 column.
  editSheet: number;
  scrollRow: number;
  scrollColumn: number;
  dirty: boolean;
  loadFailed: boolean;
  autosave: boolean;
  saveRetryAt: number;
  saveCount: number;
  savePid: number;
  saveRevision: number;
  saveTarget: string;
  saveInput: string;
  saveOutput: string;
  changeCount: number;
  // The visual version; views read it to re-render.
  touch: Signal<number>;
  edit: string;
  editOriginal: string;
  editCursor: number;
  editAnchor: number;
  editScroll: number;
  editFocused: boolean;
  editRefocus: boolean;
  editClaim: boolean;
  dragMode: unknown;
  dragFrames: number;
  shiftHeld: boolean;
  pickStart: number;
  pickEnd: number;
  pickSheet: number;
  pickAnchorRow: number;
  pickAnchorColumn: number;
  pickRow: number;
  pickColumn: number;
  fillAxis: number;
  fillRow: number;
  fillColumn: number;
  copiedNative: Clipboard | null;
  copiedSheet: number;
  copiedRow: number;
  copiedColumn: number;
  copiedText: string;
  undoSteps: UndoStep[];
  redoSteps: UndoStep[];
  editRecorded: boolean;
  editUndo: EditTextState[];
  editRedo: EditTextState[];
  editRun: number;
  editRunAt: number;
  framesSinceClick: number;
  lastClickRow: number;
  lastClickColumn: number;
  showHiddenSheets: boolean;
  tabScroll: number;
  chartCache: ChartSlot[];
  // Grid extent and per-frame visible counts, filled by prepareGrid.
  visibleRows: number;
  visibleColumns: number;
  gridBodyHeight: number;
  gridRight: number;
  gridBottom: number;
}

export function editorNew(): Editor {
  return {
    workbook: null,
    dataPath: "",
    dataDirectory: "",
    status: "",
    sheetIndex: 0,
    selectedRow: 0,
    selectedColumn: 0,
    rangeRow: 0,
    rangeColumn: 0,
    selectionAxis: 0,
    editSheet: 0,
    scrollRow: 0,
    scrollColumn: 0,
    dirty: false,
    loadFailed: false,
    autosave: true,
    saveRetryAt: 0,
    saveCount: 0,
    savePid: 0,
    saveRevision: 0,
    saveTarget: "",
    saveInput: "",
    saveOutput: "",
    changeCount: 0,
    touch: signal(0),
    edit: "",
    editOriginal: "",
    editCursor: 0,
    editAnchor: 0,
    editScroll: 0,
    editFocused: false,
    editRefocus: false,
    editClaim: false,
    dragMode: DragNone,
    dragFrames: 0,
    shiftHeld: false,
    pickStart: -1,
    pickEnd: -1,
    pickSheet: -1,
    pickAnchorRow: -1,
    pickAnchorColumn: -1,
    pickRow: -1,
    pickColumn: -1,
    fillAxis: 0,
    fillRow: -1,
    fillColumn: -1,
    copiedNative: null,
    copiedSheet: -1,
    copiedRow: 0,
    copiedColumn: 0,
    copiedText: "",
    undoSteps: [],
    redoSteps: [],
    editRecorded: false,
    editUndo: [],
    editRedo: [],
    editRun: 0,
    editRunAt: 0,
    framesSinceClick: 1000,
    lastClickRow: -1,
    lastClickColumn: -1,
    showHiddenSheets: false,
    tabScroll: 0,
    chartCache: [],
    visibleRows: 16,
    visibleColumns: 8,
    gridBodyHeight: 352,
    gridRight: 0,
    gridBottom: 0
  };
}

/** Bumps the visual version so the views re-render. */

export function invalidate(ed: Editor): void {
  ed.touch.value = ed.touch.value + 1;
}

export function sheetCount(ed: Editor): number {
  const book = ed.workbook;
  return book ? book.sheetCount() : 0;
}

export function sheetNames(ed: Editor): SheetNames {
  const book = ed.workbook;
  return {
    count: () => (book ? book.sheetCount() : 0),
    name: (index: number) => (book ? book.sheetName(index) : "")
  };
}

export function cellSource(
  ed: Editor,
  sheet: number,
  row: number,
  column: number
): string {
  const book = ed.workbook;
  if (!book) {
    return "";
  }
  return book.cellText(sheet, row, column);
}

// ------------------------------------------------------------ lifecycle

export function init(
  ed: Editor,
  book: Workbook | null,
  path: string,
  loadFailed = false
): void {
  pollNativeSave(ed, true);
  ed.copiedNative = null;
  clearUndoStacks(ed);
  ed.workbook = book;
  setPath(ed, path);
  ed.status = "";
  ed.sheetIndex = 0;
  ed.selectedRow = 0;
  ed.selectedColumn = 0;
  ed.rangeRow = 0;
  ed.rangeColumn = 0;
  ed.selectionAxis = 0;
  ed.editSheet = 0;
  ed.scrollRow = 0;
  ed.scrollColumn = 0;
  ed.dirty = false;
  ed.loadFailed = loadFailed;
  ed.autosave = true;
  ed.saveRetryAt = 0;
  ed.saveCount = 0;
  ed.changeCount = 0;
  ed.edit = "";
  ed.editOriginal = "";
  ed.editCursor = 0;
  ed.editAnchor = 0;
  ed.editScroll = 0;
  ed.editFocused = false;
  ed.editRefocus = false;
  ed.editClaim = false;
  ed.dragMode = DragNone;
  ed.dragFrames = 0;
  ed.pickStart = -1;
  ed.pickEnd = -1;
  ed.pickSheet = -1;
  ed.pickAnchorRow = -1;
  ed.pickAnchorColumn = -1;
  ed.pickRow = -1;
  ed.pickColumn = -1;
  ed.fillAxis = 0;
  ed.fillRow = -1;
  ed.fillColumn = -1;
  ed.copiedSheet = -1;
  ed.copiedText = "";
  ed.editRecorded = false;
  ed.editUndo = [];
  ed.editRedo = [];
  ed.editRun = 0;
  ed.editRunAt = 0;
  ed.framesSinceClick = 1000;
  ed.lastClickRow = -1;
  ed.lastClickColumn = -1;
  ed.showHiddenSheets = false;
  ed.tabScroll = 0;
  ed.chartCache = [];
  if (book) {
    if (book.sheetCount() === 0) {
      book.addSheet("Sheet1");
    }
    const count = book.sheetCount();
    for (let index = 0; index < count; index += 1) {
      if (book.sheetVisible(index)) {
        ed.sheetIndex = index;
        break;
      }
    }
    selectCell(ed, 0, 0);
  }
  invalidate(ed);
}

export function close(ed: Editor): void {
  pollNativeSave(ed, true);
  clearUndoStacks(ed);
  ed.workbook = null;
  ed.chartCache = [];
}

export function setPath(ed: Editor, path: string): void {
  ed.dataPath = path;
  const base = path.length - fileName(path).length;
  ed.dataDirectory = base > 0 ? path.slice(0, base) : "";
}

// --------------------------------------------------------------- editing

export function selectCell(ed: Editor, row: number, column: number): void {
  finishEditStep(ed);
  ed.selectionAxis = 0;
  row = clamp(row, 0, MaxRows - 1);
  column = clamp(column, 0, MaxColumns - 1);
  ed.selectedRow = row;
  ed.selectedColumn = column;
  ed.rangeRow = row;
  ed.rangeColumn = column;
  ed.editSheet = ed.sheetIndex;
  ed.pickStart = -1;
  const source = cellSource(ed, ed.sheetIndex, row, column);
  ed.edit = source;
  ed.editOriginal = source;
  ed.editCursor = source.length;
  ed.editAnchor = ed.editCursor;
  ed.editScroll = 0;
}

export function commitCell(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  const source = cellSource(ed, ed.editSheet, ed.selectedRow, ed.selectedColumn);
  if (source === ed.edit) {
    return;
  }
  if (!ed.editRecorded) {
    pushUndo(ed);
    ed.editRecorded = true;
  }
  book.setCell(ed.editSheet, ed.selectedRow, ed.selectedColumn, ed.edit);
  book.evaluateChanged(ed.editSheet);
  ed.dirty = true;
  ed.saveRetryAt = mono() + AutosaveDelayMs;
  ed.changeCount += 1;
  invalidate(ed);
}

export function endEdit(ed: Editor): void {
  ed.editFocused = false;
  ed.pickStart = -1;
  if (ed.sheetIndex !== ed.editSheet) {
    ed.sheetIndex = ed.editSheet;
    ed.scrollRow = 0;
    ed.scrollColumn = 0;
  }
}

export function startEdit(ed: Editor): void {
  ed.editFocused = true;
  ed.editClaim = true;
}

export function applyEdit(
  ed: Editor,
  start: number,
  end: number,
  replacement: string
): void {
  const before = ed.edit.slice(0, start);
  const after = ed.edit.slice(end);
  ed.edit = before + replacement + after;
  ed.editCursor = start + replacement.length;
  ed.editAnchor = ed.editCursor;
  commitCell(ed);
}

export function rememberEditText(
  ed: Editor,
  kind: number,
  start: number,
  end: number,
  replacement: string
): void {
  let extendsRun = false;
  if (
    kind === EditTyping &&
    ed.editRun === EditTyping &&
    start === end &&
    start === ed.editRunAt
  ) {
    const previous = start > 0 ? ed.edit.charCodeAt(start - 1) : 0;
    const first = replacement.length > 0 ? replacement.charCodeAt(0) : 0;
    extendsRun = !(start > 0 && !wordByte(previous) && wordByte(first));
  }
  if (
    kind === EditDeleting &&
    ed.editRun === EditDeleting &&
    replacement.length === 0 &&
    (end === ed.editRunAt || start === ed.editRunAt)
  ) {
    extendsRun = true;
  }
  ed.editRun = kind;
  ed.editRunAt = start + replacement.length;
  if (extendsRun) {
    return;
  }
  ed.editRedo = [];
  while (ed.editUndo.length >= EditUndoLimit) {
    ed.editUndo = dropLastState(ed.editUndo);
  }
  ed.editUndo.push({
    text: ed.edit,
    cursor: ed.editCursor,
    anchor: ed.editAnchor
  });
}

export function changeEdit(
  ed: Editor,
  kind: number,
  start: number,
  end: number,
  replacement: string
): void {
  rememberEditText(ed, kind, start, end, replacement);
  applyEdit(ed, start, end, replacement);
}

export function undoEditText(ed: Editor): boolean {
  if (ed.editUndo.length === 0) {
    return false;
  }
  const state = ed.editUndo[ed.editUndo.length - 1];
  ed.editUndo = dropLastState(ed.editUndo);
  ed.editRedo.push({
    text: ed.edit,
    cursor: ed.editCursor,
    anchor: ed.editAnchor
  });
  putEditText(ed, state);
  return true;
}

export function redoEditText(ed: Editor): boolean {
  if (ed.editRedo.length === 0) {
    return false;
  }
  const state = ed.editRedo[ed.editRedo.length - 1];
  ed.editRedo = dropLastState(ed.editRedo);
  ed.editUndo.push({
    text: ed.edit,
    cursor: ed.editCursor,
    anchor: ed.editAnchor
  });
  putEditText(ed, state);
  return true;
}

export function putEditText(ed: Editor, state: EditTextState): void {
  ed.edit = state.text;
  ed.editCursor = state.cursor;
  ed.editAnchor = state.anchor;
  ed.editRun = 0;
  ed.pickStart = -1;
  commitCell(ed);
  invalidate(ed);
}

export function finishEditStep(ed: Editor): void {
  ed.editUndo = [];
  ed.editRedo = [];
  ed.editRun = 0;
  if (!ed.editRecorded) {
    return;
  }
  ed.editRecorded = false;
  if (
    ed.undoSteps.length > 0 &&
    cellSource(ed, ed.editSheet, ed.selectedRow, ed.selectedColumn) === ed.editOriginal
  ) {
    const kept: UndoStep[] = [];
    for (let at = 0; at + 1 < ed.undoSteps.length; at += 1) {
      kept.push(ed.undoSteps[at]);
    }
    ed.undoSteps = kept;
  }
}

// ------------------------------------------------------------------ undo

export function clearUndoStacks(ed: Editor): void {
  ed.undoSteps = [];
  ed.redoSteps = [];
  ed.editRecorded = false;
  ed.editUndo = [];
  ed.editRedo = [];
  ed.editRun = 0;
}

export function stateOf(ed: Editor, snapshot: Snapshot): UndoStep {
  return {
    snapshot,
    sheet: ed.editSheet,
    row: ed.selectedRow,
    column: ed.selectedColumn,
    rangeRow: ed.rangeRow,
    rangeColumn: ed.rangeColumn,
    axis: ed.selectionAxis
  };
}

export function pushUndo(ed: Editor): boolean {
  const book = ed.workbook;
  if (!book) {
    return false;
  }
  const snapshot = book.snapshot();
  if (!snapshot) {
    return false;
  }
  ed.redoSteps = [];
  ed.undoSteps.push(stateOf(ed, snapshot));
  let cells = 0;
  for (let at = 0; at < ed.undoSteps.length; at += 1) {
    cells += ed.undoSteps[at].snapshot.cells();
  }
  while (ed.undoSteps.length > 1 && cells > UndoCellBudget) {
    cells -= ed.undoSteps[0].snapshot.cells();
    ed.undoSteps = dropFirstSteps(ed.undoSteps);
  }
  while (ed.undoSteps.length > UndoLimit) {
    ed.undoSteps = dropFirstSteps(ed.undoSteps);
  }
  return true;
}

export function applyState(ed: Editor, step: UndoStep): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  const sheet = clamp(step.sheet, 0, book.sheetCount() - 1);
  if (sheet !== ed.sheetIndex) {
    ed.sheetIndex = sheet;
    ed.scrollRow = 0;
    ed.scrollColumn = 0;
  }
  book.restore(step.snapshot);
  book.evaluate();
  selectCell(ed, step.row, step.column);
  ed.rangeRow = step.rangeRow;
  ed.rangeColumn = step.rangeColumn;
  ed.selectionAxis = step.axis;
  ed.dirty = true;
  ed.saveRetryAt = mono() + AutosaveDelayMs;
  ed.changeCount += 1;
  ensureVisible(ed);
  invalidate(ed);
}

export function undoCommand(ed: Editor): void {
  if (ed.editFocused && undoEditText(ed)) {
    return;
  }
  if (ed.undoSteps.length === 0) {
    return;
  }
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (ed.editFocused) {
    endEdit(ed);
  }
  finishEditStep(ed);
  if (ed.undoSteps.length === 0) {
    return;
  }
  const current = book.snapshot();
  if (!current) {
    ed.status = "Could not restore undo state";
    return;
  }
  const step = ed.undoSteps[ed.undoSteps.length - 1];
  ed.undoSteps = dropLastSteps(ed.undoSteps);
  ed.redoSteps.push(stateOf(ed, current));
  applyState(ed, step);
}

export function redoCommand(ed: Editor): void {
  if (ed.editFocused && redoEditText(ed)) {
    return;
  }
  if (ed.redoSteps.length === 0) {
    return;
  }
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (ed.editFocused) {
    endEdit(ed);
  }
  finishEditStep(ed);
  const current = book.snapshot();
  if (!current) {
    ed.status = "Could not restore redo state";
    return;
  }
  const step = ed.redoSteps[ed.redoSteps.length - 1];
  ed.redoSteps = dropLastSteps(ed.redoSteps);
  ed.undoSteps.push(stateOf(ed, current));
  applyState(ed, step);
}

// ------------------------------------------------------------- clipboard

export function selectionFirstRow(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  return ed.selectionAxis === 2 ? 0 : Math.min(ed.selectedRow, ed.rangeRow);
}

export function selectionLastRow(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  return ed.selectionAxis === 2
    ? book.rows(ed.sheetIndex) - 1
    : Math.max(ed.selectedRow, ed.rangeRow);
}

export function selectionFirstColumn(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  return ed.selectionAxis === 1 ? 0 : Math.min(ed.selectedColumn, ed.rangeColumn);
}

export function selectionLastColumn(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  return ed.selectionAxis === 1
    ? book.columns(ed.sheetIndex) - 1
    : Math.max(ed.selectedColumn, ed.rangeColumn);
}

export function copyCell(ed: Editor): boolean {
  const book = ed.workbook;
  if (!book) {
    return false;
  }
  const firstRow = selectionFirstRow(ed);
  const lastRow = selectionLastRow(ed);
  const firstColumn = selectionFirstColumn(ed);
  const lastColumn = selectionLastColumn(ed);
  let text = "";
  for (let row = firstRow; row <= lastRow; row += 1) {
    if (row > firstRow) {
      text += String.fromCharCode(10);
    }
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      if (column > firstColumn) {
        text += String.fromCharCode(9);
      }
      text += cellSource(ed, ed.sheetIndex, row, column);
    }
  }
  const copiedNative = book.copyRange(
    ed.sheetIndex,
    firstRow,
    firstColumn,
    lastRow,
    lastColumn
  );
  if (!copiedNative) {
    ed.status = "Cannot copy cell range";
    return false;
  }
  ed.copiedNative = copiedNative;
  if (!write(text)) {
    ed.status = "Cannot copy cell range";
    return false;
  }
  ed.copiedText = text;
  ed.copiedSheet = ed.sheetIndex;
  ed.copiedRow = firstRow;
  ed.copiedColumn = firstColumn;
  invalidate(ed);
  return true;
}

export function cutCell(ed: Editor): void {
  if (!copyCell(ed)) {
    return;
  }
  ed.copiedSheet = -1;
  clearCell(ed);
}

export function pasteCells(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  const text = read();
  const own = text.length > 0 && text === ed.copiedText;
  if (text.length === 0 && !own) {
    return;
  }
  if (!recordChange(ed)) {
    return;
  }
  const targetRow = selectionFirstRow(ed);
  const targetColumn = selectionFirstColumn(ed);
  if (own && ed.copiedNative) {
    if (!book.pasteRange(ed.sheetIndex, targetRow, targetColumn, ed.copiedNative)) {
      ed.status = "Cannot paste cell range";
      return;
    }
    changed(ed);
    return;
  }
  const relocate = ed.copiedSheet >= 0 && own;
  let row = 0;
  let column = 0;
  let cell = "";
  let at = 0;
  for (;;) {
    const done = at >= text.length;
    const code = done ? 10 : text.charCodeAt(at);
    if (code === 9 || code === 10) {
      const skip = done && code === 10 && cell.length === 0;
      if (!skip) {
        let value = cell;
        if (relocate) {
          value = formulaRelocate(
            sheetNames(ed),
            cell,
            targetRow - ed.copiedRow,
            targetColumn - ed.copiedColumn
          );
        }
        book.setCell(ed.sheetIndex, targetRow + row, targetColumn + column, value);
      }
      cell = "";
      if (code === 9) {
        column += 1;
      } else {
        row += 1;
        column = 0;
      }
    } else if (code !== 13) {
      cell += text.charAt(at);
    }
    if (done) {
      break;
    }
    at += 1;
  }
  changed(ed);
}

export function clearCell(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (
    ed.selectionAxis !== 0 ||
    ed.rangeRow !== ed.selectedRow ||
    ed.rangeColumn !== ed.selectedColumn
  ) {
    recordChange(ed);
    const firstRow = selectionFirstRow(ed);
    const lastRow = selectionLastRow(ed);
    const firstColumn = selectionFirstColumn(ed);
    const lastColumn = selectionLastColumn(ed);
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        book.setCell(ed.sheetIndex, row, column, "");
      }
    }
    changed(ed);
    return;
  }
  ed.edit = "";
  commitCell(ed);
  selectCell(ed, ed.selectedRow, ed.selectedColumn);
  invalidate(ed);
}

export function recordChange(ed: Editor): boolean {
  finishEditStep(ed);
  return pushUndo(ed);
}

export function changed(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  book.evaluateChanged(ed.sheetIndex);
  ed.dirty = true;
  ed.saveRetryAt = mono() + AutosaveDelayMs;
  ed.changeCount += 1;
  const keepRow = ed.rangeRow;
  const keepColumn = ed.rangeColumn;
  selectCell(ed, ed.selectedRow, ed.selectedColumn);
  ed.rangeRow = Math.min(keepRow, MaxRows - 1);
  ed.rangeColumn = Math.min(keepColumn, MaxColumns - 1);
  invalidate(ed);
}

// ------------------------------------------------------------ structure

export function setRowsHidden(
  ed: Editor,
  first: number,
  last: number,
  hidden: boolean
): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  recordChange(ed);
  if (!book.setRowsHidden(ed.sheetIndex, first, last, hidden)) {
    return;
  }
  changed(ed);
  if (hidden && book.rowHidden(ed.sheetIndex, ed.selectedRow)) {
    selectCell(ed, nextVisibleRow(ed, last, 1), ed.selectedColumn);
  }
  ed.selectionAxis = 0;
  ensureVisible(ed);
  invalidate(ed);
}

export function gridCommand(ed: Editor, id: number): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (id === 1) {
    cutCell(ed);
  }
  if (id === 2) {
    copyCell(ed);
  }
  if (id === 3) {
    pasteCells(ed);
  }
  if (id === 4) {
    clearCell(ed);
  }
  if (id === 11) {
    setRowsHidden(ed, selectionFirstRow(ed), selectionLastRow(ed), true);
  }
  if (id === 6 || id === 7 || id === 8 || id === 9 || id === 10 || id === 12) {
    const rows = id === 6 || id === 7 || id === 10;
    const insert = id !== 7 && id !== 9;
    let at = rows ? ed.selectedRow : ed.selectedColumn;
    let count = 1;
    if (rows && ed.selectionAxis === 1) {
      at = selectionFirstRow(ed);
      count = selectionLastRow(ed) - at + 1;
    }
    if (!rows && ed.selectionAxis === 2) {
      at = selectionFirstColumn(ed);
      count = selectionLastColumn(ed) - at + 1;
    }
    if (id === 10 || id === 12) {
      at += count;
    }
    if (!recordChange(ed)) {
      ed.status = "Could not record undo; operation not applied";
      invalidate(ed);
      return;
    }
    if (!book.editStructure(ed.sheetIndex, at, count, rows, insert)) {
      ed.undoSteps = dropLastSteps(ed.undoSteps);
      ed.status = insert
        ? "Could not insert the selected rows or columns"
        : "Could not delete the selected rows or columns";
      invalidate(ed);
      return;
    }
    if (rows) {
      ed.selectedRow = at;
      ed.rangeRow = at;
    } else {
      ed.selectedColumn = at;
      ed.rangeColumn = at;
    }
    ed.status = "";
    changed(ed);
  }
}

export function formatSelection(ed: Editor, command: number): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  let firstRow = selectionFirstRow(ed);
  let lastRow = selectionLastRow(ed);
  let firstColumn = selectionFirstColumn(ed);
  let lastColumn = selectionLastColumn(ed);
  if (ed.selectionAxis === 1) {
    firstColumn = 0;
    lastColumn = Math.max(0, book.columns(ed.sheetIndex) - 1);
  }
  if (ed.selectionAxis === 2) {
    firstRow = 0;
    lastRow = Math.max(0, book.rows(ed.sheetIndex) - 1);
  }
  recordChange(ed);
  if (
    book.formatRange(ed.sheetIndex, firstRow, firstColumn, lastRow, lastColumn, command)
  ) {
    changed(ed);
    return;
  }
  ed.status = "Formatting is unavailable for this document";
  invalidate(ed);
}

// -------------------------------------------------------------- movement

export function rowHidden(ed: Editor, row: number): boolean {
  const book = ed.workbook;
  return book ? book.rowHidden(ed.sheetIndex, row) : false;
}

export function colHidden(ed: Editor, column: number): boolean {
  const book = ed.workbook;
  return book ? book.colHidden(ed.sheetIndex, column) : false;
}

export function nextVisibleRow(ed: Editor, row: number, step: number): number {
  let next = row + step;
  while (next >= 0 && next < MaxRows && rowHidden(ed, next)) {
    next += step;
  }
  return next >= 0 && next < MaxRows ? next : row;
}

export function nextVisibleColumn(ed: Editor, column: number, step: number): number {
  let next = column + step;
  while (next >= 0 && next < MaxColumns && colHidden(ed, next)) {
    next += step;
  }
  return next >= 0 && next < MaxColumns ? next : column;
}

export function goToFirstCell(ed: Editor): void {
  if (ed.editFocused) {
    commitCell(ed);
    endEdit(ed);
  }
  selectCell(ed, 0, 0);
  ed.scrollRow = 0;
  ed.scrollColumn = 0;
  invalidate(ed);
}

export function selectAllCells(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (ed.editFocused) {
    commitCell(ed);
    endEdit(ed);
  }
  selectCell(ed, 0, 0);
  ed.rangeRow = Math.max(0, book.rows(ed.sheetIndex) - 1);
  ed.rangeColumn = Math.max(0, book.columns(ed.sheetIndex) - 1);
  invalidate(ed);
}

export function moveSelection(
  ed: Editor,
  left: boolean,
  up: boolean,
  down: boolean,
  right: boolean
): void {
  let row = ed.selectedRow;
  let column = ed.selectedColumn;
  if (left) {
    column = Math.max(0, column - 1);
  }
  if (up) {
    row = nextVisibleRow(ed, row, -1);
  }
  if (down) {
    row = nextVisibleRow(ed, row, 1);
  }
  if (right) {
    column = Math.min(MaxColumns - 1, column + 1);
  }
  if (row === ed.selectedRow && column === ed.selectedColumn) {
    return;
  }
  if (ed.editFocused) {
    commitCell(ed);
    endEdit(ed);
  }
  selectCell(ed, row, column);
  ensureVisible(ed);
  invalidate(ed);
}

export function handleGridKeys(
  ed: Editor,
  key: string,
  control: boolean,
  typed: string
): void {
  if (control && key === "a") {
    selectAllCells(ed);
  }
  if (control && key === "c") {
    copyCell(ed);
  }
  if (control && key === "x") {
    cutCell(ed);
  }
  if (control && key === "v") {
    pasteCells(ed);
  }
  if (key === "ArrowUp") {
    selectCell(ed, nextVisibleRow(ed, ed.selectedRow, -1), ed.selectedColumn);
  }
  if (key === "ArrowDown") {
    selectCell(ed, nextVisibleRow(ed, ed.selectedRow, 1), ed.selectedColumn);
  }
  if (key === "ArrowLeft") {
    selectCell(ed, ed.selectedRow, nextVisibleColumn(ed, ed.selectedColumn, -1));
  }
  if (key === "ArrowRight" || key === "Tab") {
    selectCell(ed, ed.selectedRow, nextVisibleColumn(ed, ed.selectedColumn, 1));
  }
  if (key === "Enter") {
    ed.selectionAxis = 0;
    startEdit(ed);
  }
  if (key === "Delete" || key === "Backspace") {
    clearCell(ed);
  }
  if (typed.length > 0) {
    ed.selectionAxis = 0;
    ed.rangeRow = ed.selectedRow;
    ed.rangeColumn = ed.selectedColumn;
    startEdit(ed);
    ed.editRun = 0;
    changeEdit(ed, EditTyping, ed.edit.length, ed.edit.length, typed);
  }
  if (key !== "" || typed.length > 0) {
    ensureVisible(ed);
  }
  invalidate(ed);
}

// -------------------------------------------------------------- geometry

export function gridRowHeight(ed: Editor, row: number): number {
  if (rowHidden(ed, row)) {
    if (
      row >= 3 &&
      rowHidden(ed, row - 1) &&
      rowHidden(ed, row - 2) &&
      rowHidden(ed, row - 3)
    ) {
      return 0;
    }
    return 6;
  }
  const book = ed.workbook;
  if (book) {
    const h = book.rowHeight(ed.sheetIndex, row);
    if (h > 0) {
      return clamp(h, 18, 200);
    }
  }
  return 22;
}

export function gridColWidth(ed: Editor, column: number): number {
  if (colHidden(ed, column)) {
    return 0;
  }
  const book = ed.workbook;
  if (book) {
    const w = book.colWidth(ed.sheetIndex, column);
    if (w > 0) {
      return clamp(w, 28, 560);
    }
  }
  return 96;
}

export function columnX(ed: Editor, table: Rect, column: number): number {
  let x = table.x + 40;
  for (let at = ed.scrollColumn; at < column; at += 1) {
    x += gridColWidth(ed, at);
  }
  return x;
}

export function rowY(ed: Editor, table: Rect, row: number): number {
  let y = table.y + 24;
  for (let at = ed.scrollRow; at < row; at += 1) {
    y += gridRowHeight(ed, at);
  }
  return y;
}

export function gridRowAt(ed: Editor, table: Rect, y: number): number {
  let row = ed.scrollRow;
  let top = table.y + 24;
  while (row < ed.scrollRow + ed.visibleRows - 1 && y >= top + gridRowHeight(ed, row)) {
    top += gridRowHeight(ed, row);
    row += 1;
  }
  return row;
}

export function gridColumnAt(ed: Editor, table: Rect, x: number): number {
  let column = ed.scrollColumn;
  let left = table.x + 40;
  const limit = ed.scrollColumn + ed.visibleColumns - 1;
  while (column < limit) {
    const w = gridColWidth(ed, column);
    if (w > 0 && x < left + w) {
      return column;
    }
    left += w;
    column += 1;
  }
  return column;
}

export function ensureVisible(ed: Editor): void {
  if (ed.selectedRow < ed.scrollRow) {
    ed.scrollRow = ed.selectedRow;
  }
  if (ed.selectedRow >= ed.scrollRow + ed.visibleRows) {
    ed.scrollRow = Math.max(0, ed.selectedRow - Math.max(1, Math.floor(352 / 22)) + 1);
  }
  if (ed.selectedColumn < ed.scrollColumn) {
    ed.scrollColumn = ed.selectedColumn;
  }
  if (ed.selectedColumn >= ed.scrollColumn + ed.visibleColumns) {
    ed.scrollColumn = ed.selectedColumn - ed.visibleColumns + 1;
  }
}

export function gridRows(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 8;
  }
  let count = book.rows(ed.sheetIndex);
  const chartRows = chartExtentRow(ed);
  if (count < chartRows) {
    count = chartRows;
  }
  if (count < 8) {
    count = 8;
  }
  if (count < ed.selectedRow + 1) {
    count = ed.selectedRow + 1;
  }
  if (count < ed.rangeRow + 1) {
    count = ed.rangeRow + 1;
  }
  if (ed.dragMode === DragFill && ed.fillAxis === 1 && count < ed.fillRow + 1) {
    count = ed.fillRow + 1;
  }
  if (pickShown(ed) && count < Math.max(ed.pickAnchorRow, ed.pickRow) + 1) {
    count = Math.max(ed.pickAnchorRow, ed.pickRow) + 1;
  }
  return Math.min(count, MaxRows);
}

export function gridColumns(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 8;
  }
  let count = book.columns(ed.sheetIndex);
  const chartColumns = chartExtentColumn(ed);
  if (count < chartColumns) {
    count = chartColumns;
  }
  if (count < 8) {
    count = 8;
  }
  if (count < ed.selectedColumn + 1) {
    count = ed.selectedColumn + 1;
  }
  if (count < ed.rangeColumn + 1) {
    count = ed.rangeColumn + 1;
  }
  if (ed.dragMode === DragFill && ed.fillAxis === 2 && count < ed.fillColumn + 1) {
    count = ed.fillColumn + 1;
  }
  if (pickShown(ed) && count < Math.max(ed.pickAnchorColumn, ed.pickColumn) + 1) {
    count = Math.max(ed.pickAnchorColumn, ed.pickColumn) + 1;
  }
  return Math.min(count, MaxColumns);
}

export function prepareGrid(ed: Editor, table: Rect): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  ed.gridRight = table.x + table.width;
  ed.gridBottom = table.y + table.height;
  ed.gridBodyHeight = table.height - 24;
  let rows = gridRows(ed);
  let columns = gridColumns(ed);
  ed.visibleRows = 0;
  let usedHeight = 0;
  while (
    usedHeight < ed.gridBodyHeight &&
    ed.scrollRow + ed.visibleRows < MaxRows &&
    ed.visibleRows < 512
  ) {
    usedHeight += gridRowHeight(ed, ed.scrollRow + ed.visibleRows);
    ed.visibleRows += 1;
  }
  if (ed.visibleRows < 1) {
    ed.visibleRows = 1;
  }
  ed.visibleColumns = 0;
  let usedWidth = 0;
  const bodyWidth = table.width - 40;
  while (
    usedWidth < bodyWidth &&
    ed.scrollColumn + ed.visibleColumns < MaxColumns &&
    ed.visibleColumns < 256
  ) {
    usedWidth += gridColWidth(ed, ed.scrollColumn + ed.visibleColumns);
    ed.visibleColumns += 1;
  }
  if (ed.visibleColumns < 1) {
    ed.visibleColumns = 1;
  }
  // The UI tree has a fixed element budget; keep the rendered cells within it
  // on sheets with very narrow columns and rows.
  const cellBudget = 600;
  if (ed.visibleRows * ed.visibleColumns > cellBudget) {
    ed.visibleColumns = Math.max(1, Math.floor(cellBudget / ed.visibleRows));
  }
  if (rows < ed.scrollRow + ed.visibleRows) {
    rows = ed.scrollRow + ed.visibleRows;
  }
  if (columns < ed.scrollColumn + ed.visibleColumns) {
    columns = ed.scrollColumn + ed.visibleColumns;
  }
}

// ------------------------------------------------------- formula picking

export function formulaEditing(ed: Editor): boolean {
  return ed.editFocused && ed.edit.charAt(0) === "=";
}

export function pickShown(ed: Editor): boolean {
  return formulaEditing(ed) && ed.pickStart >= 0 && ed.pickSheet === ed.sheetIndex;
}

export function canPick(ed: Editor): boolean {
  if (!formulaEditing(ed)) {
    return false;
  }
  const start = Math.min(ed.editCursor, ed.editAnchor);
  const end = Math.max(ed.editCursor, ed.editAnchor);
  if (ed.pickStart >= 0 && start === ed.pickEnd && end === ed.pickEnd) {
    return true;
  }
  const text = ed.edit;
  if (start < 1 || end > text.length) {
    return false;
  }
  let quotes = 0;
  for (let at = 0; at < start; at += 1) {
    if (text.charAt(at) === '"') {
      quotes += 1;
    }
  }
  if (quotes % 2 !== 0) {
    return false;
  }
  let before = start - 1;
  while (before > 0 && text.charAt(before) === " ") {
    before -= 1;
  }
  const marks = "=(,;+-*/^&<>:";
  let operand = false;
  for (let at = 0; at < marks.length; at += 1) {
    if (text.charAt(before) === marks.charAt(at)) {
      operand = true;
    }
  }
  if (!operand) {
    return false;
  }
  if (end < text.length) {
    const next = text.charCodeAt(end);
    if (
      (next >= 65 && next <= 90) ||
      (next >= 97 && next <= 122) ||
      (next >= 48 && next <= 57) ||
      next === 36 ||
      next === 95 ||
      next === 46 ||
      next === 39
    ) {
      return false;
    }
  }
  return true;
}

export function startPick(ed: Editor, row: number, column: number): void {
  const replace =
    ed.pickStart >= 0 && ed.editCursor === ed.pickEnd && ed.editAnchor === ed.pickEnd;
  let start = Math.min(ed.editCursor, ed.editAnchor);
  let end = Math.max(ed.editCursor, ed.editAnchor);
  if (replace) {
    start = ed.pickStart;
    end = ed.pickEnd;
  }
  if (!(replace && ed.shiftHeld && ed.pickSheet === ed.sheetIndex)) {
    ed.pickAnchorRow = row;
    ed.pickAnchorColumn = column;
  }
  ed.pickSheet = ed.sheetIndex;
  ed.pickRow = row;
  ed.pickColumn = column;
  writePick(ed, start, end, true);
}

export function writePick(
  ed: Editor,
  start: number,
  end: number,
  newStep: boolean
): void {
  let reference = "";
  if (ed.pickSheet !== ed.editSheet) {
    const book = ed.workbook;
    if (book) {
      reference += formulaSheetPrefix(book.sheetName(ed.pickSheet));
    }
  }
  const firstRow = Math.min(ed.pickAnchorRow, ed.pickRow);
  const firstColumn = Math.min(ed.pickAnchorColumn, ed.pickColumn);
  const lastRow = Math.max(ed.pickAnchorRow, ed.pickRow);
  const lastColumn = Math.max(ed.pickAnchorColumn, ed.pickColumn);
  reference += formulaColName(firstColumn) + String(firstRow + 1);
  if (lastRow !== firstRow || lastColumn !== firstColumn) {
    reference += ":" + formulaColName(lastColumn) + String(lastRow + 1);
  }
  if (newStep) {
    rememberEditText(ed, EditOther, start, end, reference);
  }
  applyEdit(ed, start, end, reference);
  ed.pickStart = start;
  ed.pickEnd = start + reference.length;
  invalidate(ed);
}

// ------------------------------------------------------------------- fill

export function aimFill(ed: Editor, row: number, column: number): void {
  const down = row - selectionLastRow(ed);
  const up = selectionFirstRow(ed) - row;
  const right = column - selectionLastColumn(ed);
  const left = selectionFirstColumn(ed) - column;
  const vertical = Math.max(down, up);
  const horizontal = Math.max(right, left);
  ed.fillAxis = 0;
  if (vertical <= 0 && horizontal <= 0) {
    return;
  }
  if (vertical >= horizontal) {
    ed.fillAxis = 1;
    ed.fillRow = row;
  } else {
    ed.fillAxis = 2;
    ed.fillColumn = column;
  }
}

export function applyFill(ed: Editor): void {
  const book = ed.workbook;
  if (!book || ed.fillAxis === 0) {
    return;
  }
  recordChange(ed);
  const firstRow = selectionFirstRow(ed);
  const lastRow = selectionLastRow(ed);
  const firstColumn = selectionFirstColumn(ed);
  const lastColumn = selectionLastColumn(ed);
  const top = ed.fillAxis === 1 ? Math.min(firstRow, ed.fillRow) : firstRow;
  const bottom = ed.fillAxis === 1 ? Math.max(lastRow, ed.fillRow) : lastRow;
  const left = ed.fillAxis === 2 ? Math.min(firstColumn, ed.fillColumn) : firstColumn;
  const right = ed.fillAxis === 2 ? Math.max(lastColumn, ed.fillColumn) : lastColumn;
  const height = lastRow - firstRow + 1;
  const width = lastColumn - firstColumn + 1;
  for (let row = top; row <= bottom; row += 1) {
    for (let column = left; column <= right; column += 1) {
      if (
        row >= firstRow &&
        row <= lastRow &&
        column >= firstColumn &&
        column <= lastColumn
      ) {
        continue;
      }
      const sourceRow = firstRow + wrap(row - firstRow, height);
      const sourceColumn = firstColumn + wrap(column - firstColumn, width);
      const source = cellSource(ed, ed.sheetIndex, sourceRow, sourceColumn);
      const moved = formulaRelocate(
        sheetNames(ed),
        source,
        row - sourceRow,
        column - sourceColumn
      );
      book.setCell(ed.sheetIndex, row, column, moved.length > 0 ? moved : source);
    }
  }
  ed.fillAxis = 0;
  ed.selectedRow = top;
  ed.selectedColumn = left;
  ed.rangeRow = bottom;
  ed.rangeColumn = right;
  changed(ed);
}

// ------------------------------------------------------------------ charts

export function createFormulaChart(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (ed.editFocused) {
    commitCell(ed);
    endEdit(ed);
  }
  const firstRow = Math.min(ed.selectedRow, ed.rangeRow);
  const lastRow = Math.max(ed.selectedRow, ed.rangeRow);
  const firstColumn = Math.min(ed.selectedColumn, ed.rangeColumn);
  const lastColumn = Math.max(ed.selectedColumn, ed.rangeColumn);
  if (lastColumn <= firstColumn) {
    ed.status = "Select label and value columns to create a chart";
    invalidate(ed);
    return;
  }
  const count = Math.min(24, lastRow - firstRow + 1);
  if (count <= 0) {
    return;
  }
  recordChange(ed);
  const name = "Chart " + String(book.sheetCount() + 1);
  if (!book.addSheet(name)) {
    ed.status = "Could not add a chart sheet";
    invalidate(ed);
    return;
  }
  const chartSheet = book.sheetCount() - 1;
  book.setCell(chartSheet, 0, 0, "Formula chart");
  book.setCell(chartSheet, 1, 0, "Label");
  book.setCell(chartSheet, 1, 1, "Value");
  book.setCell(chartSheet, 1, 2, "Visual bar");
  const prefix = formulaSheetPrefix(book.sheetName(ed.sheetIndex));
  for (let offset = 0; offset < count; offset += 1) {
    const row = offset + 2;
    const labelCell = formulaColName(firstColumn) + String(firstRow + offset + 1);
    const valueCell = formulaColName(firstColumn + 1) + String(firstRow + offset + 1);
    book.setCell(chartSheet, row, 0, "=" + prefix + labelCell);
    book.setCell(chartSheet, row, 1, "=" + prefix + valueCell);
    const visual =
      '=REPT("■",ROUND(MAX(0,B' +
      String(row + 1) +
      ")/MAX(1,MAX($B$3:$B$" +
      String(count + 2) +
      "))*30,0))";
    book.setCell(chartSheet, row, 2, visual);
  }
  ed.sheetIndex = chartSheet;
  ed.scrollRow = 0;
  ed.scrollColumn = 0;
  changed(ed);
}

export function chartExtentRow(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  const count = book.chartCount(ed.sheetIndex);
  if (count <= 0) {
    return 0;
  }
  let maxPts = 0;
  const limit = Math.min(count, ChartCacheLimit);
  for (let index = 0; index < limit; index += 1) {
    const bounds = book.chartBounds(ed.sheetIndex, index);
    if (bounds && bounds.bottomPts > maxPts) {
      maxPts = bounds.bottomPts;
    }
  }
  if (maxPts <= 0) {
    return 0;
  }
  let row = 0;
  while (row < 512 && book.rowDistancePts(ed.sheetIndex, 0, row) < maxPts) {
    row += 1;
  }
  return row + 2;
}

export function chartExtentColumn(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  const count = book.chartCount(ed.sheetIndex);
  if (count <= 0) {
    return 0;
  }
  let maxPts = 0;
  const limit = Math.min(count, ChartCacheLimit);
  for (let index = 0; index < limit; index += 1) {
    const bounds = book.chartBounds(ed.sheetIndex, index);
    if (bounds && bounds.rightPts > maxPts) {
      maxPts = bounds.rightPts;
    }
  }
  if (maxPts <= 0) {
    return 0;
  }
  let column = 0;
  while (column < 128 && book.colDistancePts(ed.sheetIndex, 0, column) < maxPts) {
    column += 1;
  }
  return column + 1;
}

export function sheetPtsToScreenX(ed: Editor, table: Rect, targetPts: number): number {
  const book = ed.workbook;
  if (!book) {
    return table.x;
  }
  const scrollPts = book.colDistancePts(ed.sheetIndex, 0, ed.scrollColumn);
  let x = table.x + RowHeaderWidth;
  if (targetPts >= scrollPts) {
    let curPts = scrollPts;
    let column = ed.scrollColumn;
    while (column < 512) {
      const stepPts = book.colDistancePts(ed.sheetIndex, column, column + 1);
      const width = gridColWidth(ed, column);
      if (stepPts > 0 && targetPts <= curPts + stepPts) {
        const frac = (targetPts - curPts) / stepPts;
        return x + frac * width;
      }
      curPts += stepPts;
      x += width;
      column += 1;
    }
    return x + (targetPts - curPts) * (96 / 72);
  }
  let curPts = scrollPts;
  let column = ed.scrollColumn - 1;
  while (column >= 0) {
    const stepPts = book.colDistancePts(ed.sheetIndex, column, column + 1);
    const width = gridColWidth(ed, column);
    x -= width;
    curPts -= stepPts;
    if (stepPts > 0 && targetPts >= curPts) {
      const frac = (targetPts - curPts) / stepPts;
      return x + frac * width;
    }
    column -= 1;
  }
  return x + (targetPts - curPts) * (96 / 72);
}

export function sheetPtsToScreenY(ed: Editor, table: Rect, targetPts: number): number {
  const book = ed.workbook;
  if (!book) {
    return table.y;
  }
  const scrollPts = book.rowDistancePts(ed.sheetIndex, 0, ed.scrollRow);
  let y = table.y + HeaderHeight;
  if (targetPts >= scrollPts) {
    let curPts = scrollPts;
    let row = ed.scrollRow;
    while (row < 2048) {
      const stepPts = book.rowDistancePts(ed.sheetIndex, row, row + 1);
      const height = gridRowHeight(ed, row);
      if (stepPts > 0 && targetPts <= curPts + stepPts) {
        const frac = (targetPts - curPts) / stepPts;
        return y + frac * height;
      }
      curPts += stepPts;
      y += height;
      row += 1;
    }
    return y + (targetPts - curPts) * (96 / 72);
  }
  let curPts = scrollPts;
  let row = ed.scrollRow - 1;
  while (row >= 0) {
    const stepPts = book.rowDistancePts(ed.sheetIndex, row, row + 1);
    const height = gridRowHeight(ed, row);
    y -= height;
    curPts -= stepPts;
    if (stepPts > 0 && targetPts >= curPts) {
      const frac = (targetPts - curPts) / stepPts;
      return y + frac * height;
    }
    row -= 1;
  }
  return y + (targetPts - curPts) * (96 / 72);
}

/** A cached PNG resource for one embedded chart, keyed by sheet,

      index, change count and pixel size. */

export function chartImage(
  ed: Editor,
  index: number,
  width: number,
  height: number
): ImageHandleLike | null {
  const book = ed.workbook;
  if (!book) {
    return null;
  }
  for (let at = 0; at < ed.chartCache.length; at += 1) {
    const slot = ed.chartCache[at];
    if (
      slot.sheet === ed.sheetIndex &&
      slot.index === index &&
      slot.changeCount === ed.changeCount &&
      slot.width === width &&
      slot.height === height
    ) {
      if (slot.image) {
        ed.chartCache = moveSlotToBack(ed.chartCache, at);
      }
      return slot.image;
    }
  }
  const image = book.chartPng(ed.sheetIndex, index, width, height);
  if (!image) {
    return null;
  }
  ed.chartCache.push({
    sheet: ed.sheetIndex,
    index,
    changeCount: ed.changeCount,
    width,
    height,
    image
  });
  while (ed.chartCache.length > ChartCacheLimit) {
    ed.chartCache = dropSlotAt(ed.chartCache, 0);
  }
  return image;
}

// ------------------------------------------------------------------ sheets

export function hiddenSheetCount(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  let hidden = 0;
  const count = book.sheetCount();
  for (let index = 0; index < count; index += 1) {
    if (!book.sheetVisible(index)) {
      hidden += 1;
    }
  }
  return hidden;
}

export function setShowHiddenSheets(ed: Editor, show: boolean): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  ed.showHiddenSheets = show;
  ed.tabScroll = 0;
  if (!show && !book.sheetVisible(ed.sheetIndex)) {
    const count = book.sheetCount();
    for (let index = 0; index < count; index += 1) {
      if (book.sheetVisible(index)) {
        selectSheet(ed, index);
        return;
      }
    }
  }
  invalidate(ed);
}

export function shownSheets(ed: Editor): number[] {
  const book = ed.workbook;
  if (!book) {
    return [];
  }
  const shown: number[] = [];
  const count = book.sheetCount();
  for (let index = 0; index < count && shown.length < 64; index += 1) {
    if (ed.showHiddenSheets || book.sheetVisible(index)) {
      shown.push(index);
    }
  }
  if (shown.length === 0) {
    for (let index = 0; index < count && shown.length < 64; index += 1) {
      shown.push(index);
    }
  }
  return shown;
}

export function addSheet(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  recordChange(ed);
  book.addSheet("Sheet" + String(book.sheetCount() + 1));
  ed.sheetIndex = book.sheetCount() - 1;
  ed.scrollRow = 0;
  ed.scrollColumn = 0;
  changed(ed);
}

export function selectSheet(ed: Editor, index: number): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  if (index < 0 || index >= book.sheetCount()) {
    return;
  }
  if (ed.editFocused) {
    commitCell(ed);
    endEdit(ed);
  }
  ed.sheetIndex = index;
  ed.scrollRow = 0;
  ed.scrollColumn = 0;
  selectCell(ed, 0, 0);
  invalidate(ed);
}

export function recalculate(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  book.evaluate();
  changed(ed);
}

export function canUndo(ed: Editor): boolean {
  return ed.editFocused ? ed.editUndo.length > 0 : ed.undoSteps.length > 0;
}

export function canRedo(ed: Editor): boolean {
  return ed.editFocused ? ed.editRedo.length > 0 : ed.redoSteps.length > 0;
}

/** Saves the document to its current path; finishes a live edit first

      unless asked not to. */

// -------------------------------------------------------------------- save

export function save(ed: Editor, finishEdit: boolean): boolean {
  const book = ed.workbook;
  if (!book || ed.loadFailed) {
    return false;
  }
  if (finishEdit && ed.editFocused) {
    commitCell(ed);
    endEdit(ed);
    selectCell(ed, ed.selectedRow, ed.selectedColumn);
  }
  if (ed.dataPath.length === 0) {
    return false;
  }
  const pending = ed.savePid > 0;
  pollNativeSave(ed, true);
  if (pending && !ed.dirty) {
    return true;
  }
  if (book.save(ed.dataPath)) {
    ed.dirty = false;
    ed.saveRetryAt = 0;
    ed.status = "";
    ed.saveCount += 1;
    invalidate(ed);
    return true;
  }
  ed.dirty = true;
  ed.saveRetryAt = mono() + SaveRetryMs;
  ed.status = "Could not save " + fileName(ed.dataPath);
  invalidate(ed);
  return false;
}

/** Saves a copy to a new path and switches the editor's path on success. */

// Replaces the document in an existing editor handle (finishing and saving
// any dirty edit first). Returns false when the new file could not be loaded,
// leaving the previous document intact.

export function openPath(ed: Editor, path: string): boolean {
  const book = ed.workbook;
  if (!documentPath(path)) {
    return false;
  }
  if (ed.editFocused) {
    commitCell(ed);
  }
  if (ed.dirty && !ed.loadFailed) {
    // A new document without a path cannot save its changes; refuse to
    // replace it rather than discarding them.
    if (ed.dataPath.length === 0) {
      return false;
    }
    save(ed, false);
    if (ed.dirty) {
      return false;
    }
  }
  const next = openWorkbook(path);
  if (!next) {
    ed.status = "Could not open " + fileName(path);
    invalidate(ed);
    return false;
  }
  if (ed.editFocused) {
    endEdit(ed);
  }
  finishEditStep(ed);
  const keepFocused = ed.editFocused;
  const keepAutosave = ed.autosave;
  const keepSaves = ed.saveCount;
  const keepChanges = ed.changeCount;
  init(ed, next, path, false);
  ed.editFocused = keepFocused;
  ed.autosave = keepAutosave;
  ed.saveCount = keepSaves;
  ed.changeCount = keepChanges;
  invalidate(ed);
  return true;
}

export function saveAs(ed: Editor, path: string): boolean {
  if (path.length === 0) {
    return false;
  }
  pollNativeSave(ed, true);
  const oldPath = ed.dataPath;
  const oldDirectory = ed.dataDirectory;
  setPath(ed, path);
  ed.dirty = true;
  if (save(ed, true)) {
    return true;
  }
  ed.dataPath = oldPath;
  ed.dataDirectory = oldDirectory;
  invalidate(ed);
  return false;
}

export function ensureDataDirectory(ed: Editor): boolean {
  const path = ed.dataDirectory;
  let at = 1;
  while (at <= path.length) {
    if (at === path.length || path.charAt(at) === "/") {
      const prefix = path.slice(0, at);
      if (!mkdir(prefix) && !access(prefix)) {
        return false;
      }
    }
    at += 1;
  }
  return true;
}

/** Schedules the off-thread ODS writer: the UI keeps editing while a

      short-lived `cell copy-ods` child compresses the document. */

export function startNativeSave(ed: Editor): void {
  if (!ensureDataDirectory(ed)) {
    nativeSaveFailure(ed);
    return;
  }
  const exe = exePath();
  if (!exe) {
    nativeSaveFailure(ed);
    return;
  }
  let at = exe.length;
  while (at > 0 && exe.charAt(at - 1) !== "/") {
    at -= 1;
  }
  const cellExe = exe.slice(0, at) + "cell";
  if (!access(cellExe)) {
    nativeSaveFailure(ed);
    return;
  }
  const suffix = String(mono()) + "-" + String(ed.saveCount);
  const input = ed.dataPath + ".autosave-" + suffix + ".gnumeric";
  const output = ed.dataPath + ".tmp-" + suffix + ".ods";
  const book = ed.workbook;
  if (!book || !book.save(input)) {
    nativeSaveFailure(ed);
    return;
  }
  const pid = spawn(cellExe, ["copy-ods", input, output]);
  if (pid <= 0) {
    unlink(input);
    nativeSaveFailure(ed);
    return;
  }
  ed.savePid = pid;
  ed.saveRevision = ed.changeCount;
  ed.saveTarget = ed.dataPath;
  ed.saveInput = input;
  ed.saveOutput = output;
  if (ed.status === "" || ed.status === "Could not autosave workbook") {
    ed.status = "Saving…";
  }
  invalidate(ed);
}

export function nativeSaveFailure(ed: Editor): void {
  cleanupNativeSave(ed);
  ed.dirty = true;
  ed.saveRetryAt = mono() + SaveRetryMs;
  ed.status = "Could not autosave workbook";
  invalidate(ed);
}

export function cleanupNativeSave(ed: Editor): void {
  if (ed.saveInput.length > 0) {
    unlink(ed.saveInput);
  }
  if (ed.saveOutput.length > 0) {
    unlink(ed.saveOutput);
  }
  ed.saveInput = "";
  ed.saveOutput = "";
  ed.saveTarget = "";
  ed.savePid = 0;
}

/** Drives the off-thread ODS writer; renames the finished copy onto the
    document only while it is still the same target. */
export function pollNativeSave(ed: Editor, blocking: boolean): void {
  if (ed.savePid <= 0) {
    return;
  }
  let status = poll(ed.savePid);
  if (status === -1 && blocking) {
    status = wait(ed.savePid);
  }
  if (status === -1) {
    return;
  }
  ed.savePid = 0;
  const input = ed.saveInput;
  const output = ed.saveOutput;
  const target = ed.saveTarget;
  ed.saveInput = "";
  ed.saveOutput = "";
  ed.saveTarget = "";
  if (status < 0 || status > 0 || target !== ed.dataPath) {
    unlink(input);
    unlink(output);
    ed.dirty = true;
    ed.saveRetryAt = mono() + SaveRetryMs;
    ed.status = "Could not autosave workbook";
    invalidate(ed);
    return;
  }
  if (!rename(output, target)) {
    unlink(input);
    unlink(output);
    ed.dirty = true;
    ed.saveRetryAt = mono() + SaveRetryMs;
    ed.status = "Could not autosave workbook";
    invalidate(ed);
    return;
  }
  unlink(input);
  ed.saveCount += 1;
  if (ed.changeCount === ed.saveRevision) {
    ed.dirty = false;
    ed.saveRetryAt = 0;
  }
  if (ed.status === "Saving…") {
    ed.status = "";
  }
  invalidate(ed);
}

export function autosaveTick(ed: Editor): void {
  pollNativeSave(ed, false);
  if (ed.savePid > 0) {
    return;
  }
  if (ed.autosave && ed.dirty && ed.dataPath.length > 0 && mono() >= ed.saveRetryAt) {
    if (isOdsPath(ed.dataPath)) {
      startNativeSave(ed);
      return;
    }
    save(ed, false);
  }
}

/** One animation frame: refocus bookkeeping and the autosave clock. */

export function tickFrame(ed: Editor): void {
  if (ed.framesSinceClick < 1000) {
    ed.framesSinceClick += 1;
  }
  autosaveTick(ed);
}

export function finishFrame(ed: Editor, down: boolean): void {
  if (ed.editRefocus && !down) {
    ed.editRefocus = false;
  }
}

function wrap(a: number, n: number): number {
  const r = a % n;
  return r < 0 ? r + n : r;
}

// ------------------------------------------------------- view geometry

export function outlineBounds(
  ed: Editor,
  table: Rect,
  firstRow: number,
  firstColumn: number,
  lastRow: number,
  lastColumn: number
): Rect {
  const top = Math.max(firstRow, ed.scrollRow);
  const bottom = Math.min(lastRow, ed.scrollRow + ed.visibleRows - 1);
  const left = Math.max(firstColumn, ed.scrollColumn);
  const right = Math.min(lastColumn, ed.scrollColumn + ed.visibleColumns - 1);
  if (top > bottom || left > right) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const x = columnX(ed, table, left);
  const y = rowY(ed, table, top);
  let width = columnX(ed, table, right) + gridColWidth(ed, right) - x;
  let height = rowY(ed, table, bottom) + gridRowHeight(ed, bottom) - y;
  if (width > ed.gridRight - x) {
    width = ed.gridRight - x;
  }
  if (height > ed.gridBottom - y) {
    height = ed.gridBottom - y;
  }
  return { x, y, width, height };
}

export function selectionOutline(ed: Editor, table: Rect, spans: boolean): Rect {
  let firstRow = Math.min(ed.selectedRow, ed.rangeRow);
  let lastRow = Math.max(ed.selectedRow, ed.rangeRow);
  let firstColumn = Math.min(ed.selectedColumn, ed.rangeColumn);
  let lastColumn = Math.max(ed.selectedColumn, ed.rangeColumn);
  if (!spans) {
    const book = ed.workbook;
    const merge = book ? cellMerge(ed, ed.selectedRow, ed.selectedColumn) : null;
    if (merge) {
      firstRow = merge.startRow;
      firstColumn = merge.startCol;
      lastRow = merge.endRow;
      lastColumn = merge.endCol;
    }
  }
  return outlineBounds(ed, table, firstRow, firstColumn, lastRow, lastColumn);
}

export function cellMerge(ed: Editor, row: number, column: number): MergeRange | null {
  const book = ed.workbook;
  if (!book) {
    return null;
  }
  return book.cellMerge(ed.sheetIndex, row, column);
}

export function fillHandleBounds(ed: Editor, table: Rect): Rect {
  const none = { x: 0, y: 0, width: 0, height: 0 };
  if (
    ed.selectionAxis !== 0 ||
    ed.editFocused ||
    ed.sheetIndex !== ed.editSheet ||
    rowHidden(ed, selectionLastRow(ed))
  ) {
    return none;
  }
  const row = selectionLastRow(ed);
  const column = selectionLastColumn(ed);
  if (
    row < ed.scrollRow ||
    row >= ed.scrollRow + ed.visibleRows ||
    column < ed.scrollColumn ||
    column >= ed.scrollColumn + ed.visibleColumns
  ) {
    return none;
  }
  const x = columnX(ed, table, column) + gridColWidth(ed, column);
  const y = rowY(ed, table, row) + gridRowHeight(ed, row);
  return { x: x - 6, y: y - 6, width: 11, height: 11 };
}

export function fillOutline(ed: Editor, table: Rect): Rect {
  if (ed.dragMode !== DragFill || ed.fillAxis === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const top =
    ed.fillAxis === 1
      ? Math.min(selectionFirstRow(ed), ed.fillRow)
      : selectionFirstRow(ed);
  const bottom =
    ed.fillAxis === 1
      ? Math.max(selectionLastRow(ed), ed.fillRow)
      : selectionLastRow(ed);
  const left =
    ed.fillAxis === 2
      ? Math.min(selectionFirstColumn(ed), ed.fillColumn)
      : selectionFirstColumn(ed);
  const right =
    ed.fillAxis === 2
      ? Math.max(selectionLastColumn(ed), ed.fillColumn)
      : selectionLastColumn(ed);
  return outlineBounds(ed, table, top, left, bottom, right);
}

export interface ReferenceOutline {
  start: number;
  bounds: Rect;
  color: string;
}

export const ReferenceColors = [
  "#2f6fe0",
  "#e03c31",
  "#2ea04f",
  "#8e44ad",
  "#e67e22",
  "#16a085"
];

export function readReferenceOutline(
  ed: Editor,
  table: Rect,
  index: number
): ReferenceOutline | null {
  if (!formulaEditing(ed)) {
    return null;
  }
  const book = ed.workbook;
  if (!book) {
    return null;
  }
  const ref = formulaFindRef(sheetNames(ed), ed.edit, index);
  if (!ref) {
    return null;
  }
  const sheet = ref.sheet === -1 ? ed.editSheet : ref.sheet;
  let bounds: Rect = { x: 0, y: 0, width: 0, height: 0 };
  if (sheet === ed.sheetIndex) {
    bounds = outlineBounds(
      ed,
      table,
      Math.min(ref.row1, ref.row2),
      Math.min(ref.col1, ref.col2),
      Math.max(ref.row1, ref.row2),
      Math.max(ref.col1, ref.col2)
    );
  }
  return {
    start: ref.end,
    bounds,
    color: ReferenceColors[index % ReferenceColors.length]
  };
}

export function inlineBounds(ed: Editor, table: Rect, text: string): Rect {
  if (!ed.editFocused || ed.sheetIndex !== ed.editSheet) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  if (
    rowHidden(ed, ed.selectedRow) ||
    ed.selectedRow < ed.scrollRow ||
    ed.selectedRow >= ed.scrollRow + ed.visibleRows ||
    ed.selectedColumn < ed.scrollColumn ||
    ed.selectedColumn >= ed.scrollColumn + ed.visibleColumns
  ) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const x = columnX(ed, table, ed.selectedColumn);
  const y = rowY(ed, table, ed.selectedRow);
  const cellH = gridRowHeight(ed, ed.selectedRow);
  const colW = gridColWidth(ed, ed.selectedColumn);
  let width = glyphWidth(text) + 16;
  if (width < colW) {
    width = colW;
  }
  const limit = columnX(ed, table, ed.scrollColumn + ed.visibleColumns) - x;
  if (width > limit) {
    width = limit;
  }
  return { x, y, width, height: cellH };
}

/** Rough unbounded-edit-text width in pixels for the inline overlay. */
export function glyphWidth(text: string): number {
  let width = 0;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code >= 128) {
      width += 9;
    } else if (
      code === 105 ||
      code === 106 ||
      code === 108 ||
      code === 33 ||
      code === 46 ||
      code === 44 ||
      code === 58 ||
      code === 59 ||
      code === 124
    ) {
      width += 3;
    } else if (code === 109 || code === 87 || code === 77) {
      width += 9;
    } else if (code >= 48 && code <= 57) {
      width += 6;
    } else if (code >= 65 && code <= 90) {
      width += 8;
    } else {
      width += 6;
    }
  }
  return width;
}

/** One displayed cell: geometry and presentation for the grid view. */
export interface GridCellView {
  row: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
  display: string;
  fill: string;
  ink: string;
  bold: boolean;
  italic: boolean;
  align: number;
  fontSize: number;
  style: CellStyle | null;
}

export function readGridCell(
  ed: Editor,
  table: Rect,
  here: boolean,
  isOds: boolean,
  spans: boolean,
  row: number,
  column: number,
  y: number,
  rowH: number,
  colW: number
): GridCellView | null {
  const book = ed.workbook;
  if (!book) {
    return null;
  }
  let srcRow = row;
  let srcCol = column;
  let cellW = colW;
  let cellH = rowH;
  const merge = book.cellMerge(ed.sheetIndex, row, column);
  if (merge) {
    let visR0 = Math.max(merge.startRow, ed.scrollRow);
    while (visR0 <= merge.endRow && rowHidden(ed, visR0)) {
      visR0 += 1;
    }
    let visC0 = Math.max(merge.startCol, ed.scrollColumn);
    while (visC0 <= merge.endCol && colHidden(ed, visC0)) {
      visC0 += 1;
    }
    if (row !== visR0 || column !== visC0) {
      return null;
    }
    srcRow = merge.startRow;
    srcCol = merge.startCol;
    cellW = 0;
    let mc = visC0;
    const maxC = Math.min(merge.endCol, ed.scrollColumn + ed.visibleColumns - 1);
    while (mc <= maxC) {
      cellW += gridColWidth(ed, mc);
      mc += 1;
    }
    cellH = 0;
    let mr = visR0;
    const maxR = Math.min(merge.endRow, ed.scrollRow + ed.visibleRows - 1);
    while (mr <= maxR) {
      cellH += gridRowHeight(ed, mr);
      mr += 1;
    }
    if (cellW <= 0 || cellH <= 0) {
      return null;
    }
  }
  const display = book.cellDisplay(ed.sheetIndex, srcRow, srcCol);
  const style = book.cellStyle(ed.sheetIndex, srcRow, srcCol);
  let fill = "#ffffff";
  if (style && style.hasBg) {
    fill = packedToCss(style.bgRgba);
  }
  const active = row === ed.selectedRow && column === ed.selectedColumn;
  const firstRow = Math.min(ed.selectedRow, ed.rangeRow);
  const lastRow = Math.max(ed.selectedRow, ed.rangeRow);
  const firstColumn = Math.min(ed.selectedColumn, ed.rangeColumn);
  const lastColumn = Math.max(ed.selectedColumn, ed.rangeColumn);
  const inRows = ed.selectionAxis === 2 || (row >= firstRow && row <= lastRow);
  const inColumns =
    ed.selectionAxis === 1 || (column >= firstColumn && column <= lastColumn);
  if (here && inRows && inColumns && !(spans && active)) {
    if ((style && style.hasBg) || isOds) {
      if (spans || ed.selectionAxis !== 0) {
        fill = blendCss(fill, "#2563eb", 56);
      }
    } else {
      fill = "#e8f0fe";
    }
  }
  let ink = autoInk(fill);
  let bold = false;
  let italic = false;
  let align = 0;
  let fontSize = 14;
  if (style) {
    if (style.hasFg) {
      ink = packedToCss(style.fgRgba);
    } else if (style.hasBg || isOds) {
      ink = autoInk(fill);
    }
    bold = style.bold;
    italic = style.italic;
    if (style.alignH === 4) {
      align = 2;
    } else if (style.alignH === 8 || style.alignH === 64) {
      align = 1;
    } else if (style.alignH === 2) {
      align = 0;
    } else if (looksNumeric(display)) {
      align = 2;
    }
    if (style.fontSize > 0) {
      fontSize = Math.floor(style.fontSize * 1.33 + 0.5);
      fontSize = Math.max(6, Math.min(96, fontSize));
    }
  } else if (isOds) {
    ink = autoInk(fill);
  }
  return {
    row,
    column,
    x: columnX(ed, table, column),
    y,
    width: cellW,
    height: cellH,
    display,
    fill,
    ink,
    bold,
    italic,
    align,
    fontSize,
    style
  };
}

function hexByte(text: string, at: number): number {
  const high = hexDigit(text.charCodeAt(at));
  const low = hexDigit(text.charCodeAt(at + 1));
  return high * 16 + low;
}

function hexDigit(code: number): number {
  if (code >= 48 && code <= 57) {
    return code - 48;
  }
  if (code >= 97 && code <= 102) {
    return code - 87;
  }
  if (code >= 65 && code <= 70) {
    return code - 55;
  }
  return 0;
}

function blendCss(base: string, tint: string, weight: number): string {
  const br = hexByte(base, 1);
  const bg = hexByte(base, 3);
  const bb = hexByte(base, 5);
  const tr = hexByte(tint, 1);
  const tg = hexByte(tint, 3);
  const tb = hexByte(tint, 5);
  const inv = 255 - weight;
  const r = Math.floor((br * inv + tr * weight) / 255);
  const g = Math.floor((bg * inv + tg * weight) / 255);
  const b = Math.floor((bb * inv + tb * weight) / 255);
  return "rgb(" + String(r) + "," + String(g) + "," + String(b) + ")";
}

function rgbChannel(text: string, which: number): number {
  let at = 4;
  let channel = 0;
  let value = 0;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code >= 48 && code <= 57) {
      value = value * 10 + (code - 48);
      at += 1;
      continue;
    }
    if (channel === which) {
      return value;
    }
    if (code === 44) {
      channel += 1;
      value = 0;
    }
    at += 1;
  }
  return value;
}

function autoInk(background: string): string {
  if (background.slice(0, 4) === "rgb(") {
    const luma =
      (rgbChannel(background, 0) * 299 +
        rgbChannel(background, 1) * 587 +
        rgbChannel(background, 2) * 114) /
      1000;
    return luma < 140 ? "rgb(248,250,252)" : "rgb(17,24,39)";
  }
  const r = hexByte(background, 1);
  const g = hexByte(background, 3);
  const b = hexByte(background, 5);
  const luma = (r * 299 + g * 587 + b * 114) / 1000;
  return luma < 140 ? "rgb(248,250,252)" : "rgb(17,24,39)";
}

export function looksNumeric(text: string): boolean {
  if (text.length === 0) {
    return false;
  }
  let digits = 0;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code >= 48 && code <= 57) {
      digits += 1;
      continue;
    }
    if (
      code === 45 ||
      code === 43 ||
      code === 46 ||
      code === 44 ||
      code === 36 ||
      code === 37 ||
      code === 32 ||
      code === 40 ||
      code === 41
    ) {
      continue;
    }
    return false;
  }
  return digits > 0;
}
