// Undo and redo. While a cell is being edited they step through its text
// first; otherwise they restore whole-document snapshots.

import { noteChange } from "./changes";
import { endEdit, redoText, undoText } from "./editing";
import { copySelection, finishEditStep, releaseStep, withoutLast } from "./history";
import { dismissObject } from "./objects/pointer";
import { firstVisibleSheet } from "./sheets";
import { selectCell } from "./selection";
import { clamp, invalidate, setStatus } from "./state";
import type { UndoStep, WorkbookState } from "./state";
import { revealSelection, scrollToTop } from "./viewport";

export function canUndo(wb: WorkbookState): boolean {
  return wb.edit.focused ? wb.edit.history.length > 0 : wb.undo.length > 0;
}

export function canRedo(wb: WorkbookState): boolean {
  return wb.edit.focused ? wb.edit.future.length > 0 : wb.redo.length > 0;
}

function restore(wb: WorkbookState, step: UndoStep): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  dismissObject();
  wb.view.tabSheet = -1;
  const selected = clamp(step.selection.sheet, 0, book.sheetCount() - 1);
  const sheet =
    wb.view.showHiddenSheets || book.sheetVisible(selected)
      ? selected
      : firstVisibleSheet(wb);
  if (sheet !== wb.view.sheet) {
    wb.view.sheet = sheet;
    scrollToTop(wb);
  }
  book.evaluate();
  selectCell(wb, step.selection.row, step.selection.column);
  wb.selection.endRow = step.selection.endRow;
  wb.selection.endColumn = step.selection.endColumn;
  wb.selection.axis = step.selection.axis;
  noteChange(wb);
  revealSelection(wb);
  invalidate(wb);
}

// Moves one step from `from` to `to`, keeping the current document in `to`.
function travel(wb: WorkbookState, backwards: boolean): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  if (wb.edit.focused) {
    endEdit(wb);
  }
  finishEditStep(wb);
  const from = backwards ? wb.undo : wb.redo;
  if (from.length === 0) {
    return;
  }
  const current = book.snapshot();
  if (!current) {
    setStatus(
      wb,
      backwards ? "Could not restore undo state" : "Could not restore redo state"
    );
    return;
  }
  const step = from[from.length - 1];
  const kept = {
    snapshot: current,
    cells: current.cells(),
    selection: copySelection(wb.selection)
  };
  if (!book.restore(step.snapshot)) {
    current.release?.();
    setStatus(wb, "Could not restore the workbook");
    return;
  }
  if (backwards) {
    wb.undo = withoutLast(wb.undo);
    wb.redo.push(kept);
  } else {
    wb.redo = withoutLast(wb.redo);
    wb.undo.push(kept);
  }
  restore(wb, step);
  releaseStep(step);
}

export function undo(wb: WorkbookState): void {
  if (wb.edit.focused && undoText(wb)) {
    return;
  }
  if (wb.undo.length > 0) {
    travel(wb, true);
  }
}

export function redo(wb: WorkbookState): void {
  if (wb.edit.focused && redoText(wb)) {
    return;
  }
  if (wb.redo.length > 0) {
    travel(wb, false);
  }
}
