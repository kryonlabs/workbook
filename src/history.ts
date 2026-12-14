// Document undo: snapshots of the whole workbook taken before each change,
// kept within a step and cell budget. Typing into one cell is one step.

import { cellText } from "./state";
import type { EditorSnapshot, Selection, UndoStep, WorkbookState } from "./state";

const UndoLimit = 100;
const UndoCellBudget = 2000000;

function withoutFirst(steps: UndoStep[]): UndoStep[] {
  const kept: UndoStep[] = [];
  for (let index = 1; index < steps.length; index += 1) {
    kept.push(steps[index]);
  }
  return kept;
}

export function withoutLast(steps: UndoStep[]): UndoStep[] {
  const kept: UndoStep[] = [];
  for (let index = 0; index + 1 < steps.length; index += 1) {
    kept.push(steps[index]);
  }
  return kept;
}

export function copySelection(selection: Selection): Selection {
  return {
    sheet: selection.sheet,
    row: selection.row,
    column: selection.column,
    endRow: selection.endRow,
    endColumn: selection.endColumn,
    axis: selection.axis
  };
}

export function clearHistory(wb: WorkbookState): void {
  releaseSteps(wb.undo);
  releaseSteps(wb.redo);
  wb.undo = [];
  wb.redo = [];
  wb.edit.recorded = false;
  wb.edit.history = [];
  wb.edit.future = [];
  wb.edit.run = "none";
}

function releaseSteps(steps: UndoStep[]): void {
  for (let index = 0; index < steps.length; index += 1) {
    releaseStep(steps[index]);
  }
}

export function releaseStep(step: UndoStep): void {
  const release = step.snapshot.release;
  if (release !== undefined) {
    release();
  }
}

function cellsHeld(steps: UndoStep[]): number {
  let cells = 0;
  for (let index = 0; index < steps.length; index += 1) {
    cells += steps[index].snapshot.cells();
  }
  return cells;
}

// Keeps the document as it is now so the next change can be undone.
export function pushUndo(wb: WorkbookState): boolean {
  const snapshot = wb.book ? wb.book.snapshot() : null;
  if (!snapshot) {
    return false;
  }
  keepUndo(wb, snapshot);
  return true;
}

// Commit a snapshot only after a fallible change succeeds.
export function keepUndo(wb: WorkbookState, snapshot: EditorSnapshot): void {
  releaseSteps(wb.redo);
  wb.redo = [];
  wb.undo.push({ snapshot, selection: copySelection(wb.selection) });
  let cells = cellsHeld(wb.undo);
  while (wb.undo.length > 1 && cells > UndoCellBudget) {
    cells -= wb.undo[0].snapshot.cells();
    releaseStep(wb.undo[0]);
    wb.undo = withoutFirst(wb.undo);
  }
  while (wb.undo.length > UndoLimit) {
    releaseStep(wb.undo[0]);
    wb.undo = withoutFirst(wb.undo);
  }
}

// Ends the word-by-word history of the cell being edited. An edit that put
// the original text back leaves no document undo step behind.
export function finishEditStep(wb: WorkbookState): void {
  const edit = wb.edit;
  edit.history = [];
  edit.future = [];
  edit.run = "none";
  if (!edit.recorded) {
    return;
  }
  edit.recorded = false;
  const selection = wb.selection;
  const restored =
    cellText(wb, selection.sheet, selection.row, selection.column) === edit.original;
  if (wb.undo.length > 0 && restored) {
    releaseStep(wb.undo[wb.undo.length - 1]);
    wb.undo = withoutLast(wb.undo);
  }
}

// Closes any cell edit and records an undo step for the change about to run.
export function recordChange(wb: WorkbookState): boolean {
  finishEditStep(wb);
  return pushUndo(wb);
}
