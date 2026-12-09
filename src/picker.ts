// Picking references while editing a formula: clicking or dragging over cells
// writes their reference at the caret, and every reference in the formula is
// outlined on the grid in its own color.

import { columnName, findReference, sheetPrefix } from "ziran/formula/reference";
import { rememberText, spliceText } from "./editing";
import { rangeBounds } from "./layout";
import { formulaEditing, invalidate, NoRect, sheetNames } from "./state";
import type { Rect, WorkbookState } from "./state";

export interface ReferenceOutline {
  bounds: Rect;
  color: string;
}

const ReferenceColors = [
  "#2f6fe0",
  "#e03c31",
  "#2ea04f",
  "#8e44ad",
  "#e67e22",
  "#16a085"
];
const MaxOutlines = 32;

// Characters after which a reference may start, and that may follow one.
const OperandMarks = "=(,;+-*/^&<>:";

function continuesName(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 36 ||
    code === 95 ||
    code === 46 ||
    code === 39
  );
}

function insideString(text: string, end: number): boolean {
  let quotes = 0;
  for (let at = 0; at < end; at += 1) {
    if (text.charAt(at) === '"') {
      quotes += 1;
    }
  }
  return quotes % 2 !== 0;
}

function caretSpan(wb: WorkbookState): { start: number; end: number } {
  const edit = wb.edit;
  return {
    start: Math.min(edit.caret, edit.anchor),
    end: Math.max(edit.caret, edit.anchor)
  };
}

// The caret sits right after the reference the last click wrote.
function caretAfterPick(wb: WorkbookState): boolean {
  const pick = wb.pick;
  return pick.start >= 0 && wb.edit.caret === pick.end && wb.edit.anchor === pick.end;
}

// True when a click on a cell should write its reference into the formula:
// the caret follows an operator or opening bracket outside a string.
export function canPick(wb: WorkbookState): boolean {
  if (!formulaEditing(wb)) {
    return false;
  }
  if (caretAfterPick(wb)) {
    return true;
  }
  const text = wb.edit.text;
  const span = caretSpan(wb);
  if (span.start < 1 || span.end > text.length || insideString(text, span.start)) {
    return false;
  }
  let before = span.start - 1;
  while (before > 0 && text.charAt(before) === " ") {
    before -= 1;
  }
  if (!OperandMarks.includes(text.charAt(before))) {
    return false;
  }
  return span.end >= text.length || !continuesName(text.charCodeAt(span.end));
}

function writePick(
  wb: WorkbookState,
  start: number,
  end: number,
  newStep: boolean
): void {
  const pick = wb.pick;
  let reference = "";
  if (pick.sheet !== wb.selection.sheet && wb.book) {
    reference += sheetPrefix(wb.book.sheetName(pick.sheet));
  }
  const top = Math.min(pick.anchorRow, pick.row);
  const left = Math.min(pick.anchorColumn, pick.column);
  const bottom = Math.max(pick.anchorRow, pick.row);
  const right = Math.max(pick.anchorColumn, pick.column);
  reference += columnName(left) + String(top + 1);
  if (bottom !== top || right !== left) {
    reference += ":" + columnName(right) + String(bottom + 1);
  }
  if (newStep) {
    rememberText(wb, "other", start, end, reference);
  }
  spliceText(wb, start, end, reference);
  pick.start = start;
  pick.end = start + reference.length;
  invalidate(wb);
}

// A click on a cell while picking. Clicking again right after a pick replaces
// that reference; with Shift it stretches it into a range.
export function startPick(
  wb: WorkbookState,
  row: number,
  column: number,
  extend: boolean
): void {
  const pick = wb.pick;
  const replacing = caretAfterPick(wb);
  const span = replacing ? { start: pick.start, end: pick.end } : caretSpan(wb);
  if (!(replacing && extend && pick.sheet === wb.view.sheet)) {
    pick.anchorRow = row;
    pick.anchorColumn = column;
  }
  pick.sheet = wb.view.sheet;
  pick.row = row;
  pick.column = column;
  writePick(wb, span.start, span.end, true);
}

export function dragPick(wb: WorkbookState, row: number, column: number): void {
  const pick = wb.pick;
  if (pick.start < 0 || (row === pick.row && column === pick.column)) {
    return;
  }
  pick.row = row;
  pick.column = column;
  writePick(wb, pick.start, pick.end, false);
}

// One colored outline per reference in the formula being edited.
export function referenceOutlines(wb: WorkbookState): ReferenceOutline[] {
  const outlines: ReferenceOutline[] = [];
  if (!formulaEditing(wb)) {
    return outlines;
  }
  const names = sheetNames(wb);
  let at = 0;
  while (outlines.length < MaxOutlines) {
    const found = findReference(wb.edit.text, at, names);
    if (!found) {
      break;
    }
    const sheet = found.sheet === -1 ? wb.selection.sheet : found.sheet;
    const bounds =
      sheet === wb.view.sheet
        ? rangeBounds(
            wb.view.layout,
            found.firstRow,
            found.firstColumn,
            found.lastRow,
            found.lastColumn
          )
        : NoRect;
    outlines.push({
      bounds,
      color: ReferenceColors[outlines.length % ReferenceColors.length]
    });
    at = found.end;
  }
  return outlines;
}
