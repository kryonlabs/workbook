// Editing the selected cell. Every change writes through to the document at
// once, so formulas recalculate while typing. Text undo inside an edit groups
// typing by words and deleting by runs.

import { noteChange } from "./changes";
import { pushUndo } from "./history";
import { selectCell } from "./selection";
import { cellText, invalidate } from "./state";
import type { EditKind, TextState, WorkbookState } from "./state";
import { scrollToTop } from "./viewport";

const TextHistoryLimit = 64;

function withoutLast(states: TextState[]): TextState[] {
  const kept: TextState[] = [];
  for (let index = 0; index + 1 < states.length; index += 1) {
    kept.push(states[index]);
  }
  return kept;
}

function withoutFirst(states: TextState[]): TextState[] {
  const kept: TextState[] = [];
  for (let index = 1; index < states.length; index += 1) {
    kept.push(states[index]);
  }
  return kept;
}

function wordCharacter(code: number): boolean {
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

function currentText(wb: WorkbookState): TextState {
  return { text: wb.edit.text, caret: wb.edit.caret, anchor: wb.edit.anchor };
}

export function beginEdit(wb: WorkbookState): void {
  wb.edit.focused = true;
}

// Writes the edit text into the selected cell when it differs. The first
// write of an edit records the undo step for the whole edit.
export function commitEdit(wb: WorkbookState): void {
  const book = wb.book;
  const selection = wb.selection;
  if (!book) {
    return;
  }
  if (cellText(wb, selection.sheet, selection.row, selection.column) === wb.edit.text) {
    return;
  }
  if (!wb.edit.recorded) {
    pushUndo(wb);
    wb.edit.recorded = true;
  }
  book.setCell(selection.sheet, selection.row, selection.column, wb.edit.text);
  book.evaluateChanged(selection.sheet);
  noteChange(wb);
}

// Leaves edit mode and returns to the sheet the edited cell lives on.
export function endEdit(wb: WorkbookState): void {
  wb.edit.focused = false;
  wb.pick.start = -1;
  if (wb.view.sheet !== wb.selection.sheet) {
    wb.view.sheet = wb.selection.sheet;
    scrollToTop(wb);
  }
}

export function leaveEdit(wb: WorkbookState): void {
  if (wb.edit.focused) {
    commitEdit(wb);
    endEdit(wb);
  }
}

// Escape: puts the original text back and leaves edit mode.
export function cancelEdit(wb: WorkbookState): void {
  const edit = wb.edit;
  edit.text = edit.original;
  edit.caret = edit.text.length;
  edit.anchor = edit.caret;
  commitEdit(wb);
  endEdit(wb);
  selectCell(wb, wb.selection.row, wb.selection.column);
  invalidate(wb);
}

// Replaces text[start, end) and writes the result to the cell.
export function spliceText(
  wb: WorkbookState,
  start: number,
  end: number,
  replacement: string
): void {
  const edit = wb.edit;
  edit.text = edit.text.slice(0, start) + replacement + edit.text.slice(end);
  edit.caret = start + replacement.length;
  edit.anchor = edit.caret;
  commitEdit(wb);
}

function continuesRun(
  wb: WorkbookState,
  kind: EditKind,
  start: number,
  end: number,
  replacement: string
): boolean {
  const edit = wb.edit;
  if (
    kind === "typing" &&
    edit.run === "typing" &&
    start === end &&
    start === edit.runEnd
  ) {
    const previous = start > 0 ? edit.text.charCodeAt(start - 1) : 0;
    const first = replacement.length > 0 ? replacement.charCodeAt(0) : 0;
    const startsWord = start > 0 && !wordCharacter(previous) && wordCharacter(first);
    return !startsWord;
  }
  return (
    kind === "deleting" &&
    edit.run === "deleting" &&
    replacement.length === 0 &&
    (end === edit.runEnd || start === edit.runEnd)
  );
}

// Keeps the text before a change for text undo, unless the change continues
// the current word or deletion run.
export function rememberText(
  wb: WorkbookState,
  kind: EditKind,
  start: number,
  end: number,
  replacement: string
): void {
  const edit = wb.edit;
  const continued = continuesRun(wb, kind, start, end, replacement);
  edit.run = kind;
  edit.runEnd = start + replacement.length;
  if (continued) {
    return;
  }
  edit.future = [];
  while (edit.history.length >= TextHistoryLimit) {
    edit.history = withoutFirst(edit.history);
  }
  edit.history.push(currentText(wb));
}

export function replaceText(
  wb: WorkbookState,
  kind: EditKind,
  start: number,
  end: number,
  replacement: string
): void {
  rememberText(wb, kind, start, end, replacement);
  spliceText(wb, start, end, replacement);
}

function restoreText(wb: WorkbookState, state: TextState): void {
  const edit = wb.edit;
  edit.text = state.text;
  edit.caret = state.caret;
  edit.anchor = state.anchor;
  edit.run = "none";
  wb.pick.start = -1;
  commitEdit(wb);
  invalidate(wb);
}

export function undoText(wb: WorkbookState): boolean {
  const edit = wb.edit;
  if (edit.history.length === 0) {
    return false;
  }
  const state = edit.history[edit.history.length - 1];
  edit.history = withoutLast(edit.history);
  edit.future.push(currentText(wb));
  restoreText(wb, state);
  return true;
}

export function redoText(wb: WorkbookState): boolean {
  const edit = wb.edit;
  if (edit.future.length === 0) {
    return false;
  }
  const state = edit.future[edit.future.length - 1];
  edit.future = withoutLast(edit.future);
  edit.history.push(currentText(wb));
  restoreText(wb, state);
  return true;
}

// The formula bar reports its whole new value; the changed span decides
// whether this was typing, deleting or another kind of edit.
export function applyInput(wb: WorkbookState, value: string): void {
  const old = wb.edit.text;
  if (value === old) {
    return;
  }
  let start = 0;
  const limit = Math.min(old.length, value.length);
  while (start < limit && old.charAt(start) === value.charAt(start)) {
    start += 1;
  }
  let oldEnd = old.length;
  let newEnd = value.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    old.charAt(oldEnd - 1) === value.charAt(newEnd - 1)
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  let kind: EditKind = "other";
  if (newEnd === start) {
    kind = "deleting";
  } else if (newEnd - start === 1) {
    kind = "typing";
  }
  wb.pick.start = -1;
  replaceText(wb, kind, start, oldEnd, value.slice(start, newEnd));
}

// A printable key on the grid starts editing the selected cell with it.
export function typeIntoCell(wb: WorkbookState, typed: string): void {
  const selection = wb.selection;
  selection.axis = "cells";
  selection.endRow = selection.row;
  selection.endColumn = selection.column;
  beginEdit(wb);
  wb.edit.run = "none";
  replaceText(wb, "typing", wb.edit.text.length, wb.edit.text.length, typed);
}

export function selectText(wb: WorkbookState, anchor: number, caret: number): void {
  wb.edit.anchor = anchor;
  wb.edit.caret = caret;
}
