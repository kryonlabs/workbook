// Document undo: snapshots of the whole workbook taken before each change,
// kept within a step and cell budget. Typing into one cell is one step.

import { cellText } from "./state";
import type { EditorSnapshot, Selection, UndoStep, WorkbookState } from "./state";

const UndoLimit = 100;
const UndoCellBudget = 2000000;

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
  step.snapshot.release?.();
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
  if (wb.redo.length > 0) {
    releaseSteps(wb.redo);
    wb.redo = [];
  }
  // A snapshot is immutable. Read its native cell count once and keep the
  // newest step even if that document alone exceeds the cell budget.
  let cells = snapshot.cells();
  const steps = wb.undo;
  steps.push({ snapshot, cells, selection: copySelection(wb.selection) });
  let first = steps.length - 1;
  while (first > 0 && steps.length - first < UndoLimit) {
    const next = steps[first - 1].cells;
    if (cells + next > UndoCellBudget) {
      break;
    }
    cells += next;
    first -= 1;
  }
  if (first > 0) {
    for (let index = 0; index < first; index += 1) {
      releaseStep(steps[index]);
    }
    const kept: UndoStep[] = [];
    for (let index = first; index < steps.length; index += 1) {
      kept.push(steps[index]);
    }
    wb.undo = kept;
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
