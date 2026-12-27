// Sheet tabs: which sheets show, switching between them, adding one and the
// tab colors a document sets.

import type { TabColor } from "ziran/spreadsheet/workbook";
import { cssColor, inkOn } from "./colors";
import { leaveEdit } from "./editing";
import { dismissObject } from "./objects/pointer";
import { finishEditStep, keepUndo } from "./history";
import { isCsvPath } from "./paths";
import { selectCell, settleChange } from "./selection";
import { invalidate, setStatus } from "./state";
import type { WorkbookState } from "./state";
import { scrollToTop } from "./viewport";

export interface TabColors {
  fill: string;
  ink: string;
}

export function sheetCount(wb: WorkbookState): number {
  return wb.book ? wb.book.sheetCount() : 0;
}

export function hiddenSheetCount(wb: WorkbookState): number {
  const book = wb.book;
  let hidden = 0;
  for (let index = 0; index < sheetCount(wb); index += 1) {
    if (book && !book.sheetVisible(index)) {
      hidden += 1;
    }
  }
  return hidden;
}

export function firstVisibleSheet(wb: WorkbookState): number {
  const book = wb.book;
  for (let index = 0; index < sheetCount(wb); index += 1) {
    if (book && book.sheetVisible(index)) {
      return index;
    }
  }
  return 0;
}

// The sheets the tab strip lists. A document whose sheets are all hidden
// still lists every sheet.
export function listedSheets(wb: WorkbookState): number[] {
  const book = wb.book;
  const listed: number[] = [];
  const count = sheetCount(wb);
  for (let index = 0; index < count; index += 1) {
    if (wb.view.showHiddenSheets || (book && book.sheetVisible(index))) {
      listed.push(index);
    }
  }
  if (listed.length === 0) {
    for (let index = 0; index < count; index += 1) {
      listed.push(index);
    }
  }
  return listed;
}

export function showSheet(wb: WorkbookState, index: number): void {
  if (index < 0 || index >= sheetCount(wb)) {
    return;
  }
  leaveEdit(wb);
  wb.view.sheet = index;
  scrollToTop(wb);
  selectCell(wb, 0, 0);
  invalidate(wb);
}

export function setShowHiddenSheets(wb: WorkbookState, show: boolean): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  wb.view.showHiddenSheets = show;
  wb.view.tabScroll = 0;
  if (!show && !book.sheetVisible(wb.view.sheet)) {
    showSheet(wb, firstVisibleSheet(wb));
    return;
  }
  invalidate(wb);
}

// Native CSV autosave writes only sheet zero. Browser storage keeps the whole
// document, even when its original import was a CSV file.
export function canEditSheets(wb: WorkbookState): boolean {
  if (wb.files && isCsvPath(wb.path)) {
    setStatus(wb, "Save as .gnumeric or .ods to edit sheet tabs");
    return false;
  }
  return !!wb.book;
}

export function sheetNameError(wb: WorkbookState, sheet: number, name: string): string {
  if (!name.trim() || name.length > 31) {
    return "Use 1 to 31 characters";
  }
  if (name.startsWith("'") || name.endsWith("'")) {
    return "Remove the leading or trailing apostrophe";
  }
  for (let i = 0; i < name.length; i += 1) {
    if (name.charCodeAt(i) < 32 || "[]:*?/\\".indexOf(name.charAt(i)) >= 0) {
      return "Invalid character in sheet name";
    }
  }
  const book = wb.book;
  if (book) {
    for (let i = 0; i < book.sheetCount(); i += 1) {
      if (i !== sheet && book.sheetName(i).toLowerCase() === name.toLowerCase()) {
        return "A sheet already has this name";
      }
    }
  }
  return "";
}

function newName(wb: WorkbookState, source: string): string {
  const count = sheetCount(wb);
  if (source) {
    for (let n = 2; n <= count + 2; n += 1) {
      const suffix = " (" + String(n) + ")";
      let end = 31 - suffix.length;
      // Never split a UTF-16 surrogate pair in a long name.
      if (
        source.charCodeAt(end - 1) >= 0xd800 &&
        source.charCodeAt(end - 1) <= 0xdbff
      ) {
        end -= 1;
      }
      const name = source.slice(0, end) + suffix;
      if (!sheetNameError(wb, -1, name)) {
        return name;
      }
    }
  }
  let n = count + 1;
  while (sheetNameError(wb, -1, "Sheet" + String(n))) {
    n += 1;
  }
  return "Sheet" + String(n);
}

// Keep the pre-change selection with the snapshot. A failed command must not
// discard the redo stack or leave an appended sheet behind after a failed move.
function changeSheet(
  wb: WorkbookState,
  change: () => boolean,
  next: number,
  reset = false
): void {
  const book = wb.book;
  if (!book || !canEditSheets(wb)) {
    return;
  }
  leaveEdit(wb);
  finishEditStep(wb);
  const snapshot = book.snapshot();
  if (!snapshot) {
    setStatus(wb, "Could not save the undo state for this sheet");
    return;
  }
  const count = book.sheetCount();
  if (!change()) {
    if (book.sheetCount() !== count && !book.restore(snapshot)) {
      keepUndo(wb, snapshot);
      settleChange(wb);
      setStatus(wb, "Could not position the new sheet. Use Undo to remove it.");
      return;
    }
    snapshot.release?.();
    setStatus(wb, "Could not change this sheet");
    return;
  }
  keepUndo(wb, snapshot);
  dismissObject();
  wb.view.tabSheet = -1;
  if (reset) {
    showSheet(wb, next);
  } else {
    wb.view.sheet = next;
  }
  settleChange(wb);
  setStatus(wb, "");
}

export function addSheet(wb: WorkbookState, before = sheetCount(wb)): void {
  const book = wb.book;
  if (book) {
    const count = book.sheetCount();
    const name = newName(wb, "");
    changeSheet(
      wb,
      () => book.addSheet(name) && (before === count || book.moveSheet(count, before)),
      before,
      true
    );
  }
}

export function renameSheet(wb: WorkbookState, sheet: number, name: string): void {
  const book = wb.book;
  if (book && name !== book.sheetName(sheet) && !sheetNameError(wb, sheet, name)) {
    changeSheet(wb, () => book.renameSheet(sheet, name), sheet);
  }
}

export function duplicateSheet(wb: WorkbookState, sheet: number): void {
  const book = wb.book;
  if (book) {
    const name = newName(wb, book.sheetName(sheet));
    changeSheet(wb, () => book.duplicateSheet(sheet, name), sheet + 1, true);
  }
}

export function moveSheet(wb: WorkbookState, sheet: number, to: number): void {
  const book = wb.book;
  if (book && to >= 0 && to < book.sheetCount() && to !== sheet) {
    changeSheet(wb, () => book.moveSheet(sheet, to), to);
  }
}

// Imported sheets can specify either tab color independently.
function tabStyle(wb: WorkbookState, sheet: number): Partial<TabColor> | null {
  return wb.book ? wb.book.sheetTabColor(sheet) : null;
}

export function colorSheet(wb: WorkbookState, sheet: number, rgba: number): void {
  const book = wb.book;
  if (book) {
    const current = tabStyle(wb, sheet);
    if (current?.hasFg || (current?.hasBg ? current.bgRgba : 0) !== rgba) {
      changeSheet(wb, () => book.setSheetTabColor(sheet, rgba), sheet);
    }
  }
}

export function unhideSheet(wb: WorkbookState, sheet: number): void {
  const book = wb.book;
  if (book && !book.sheetVisible(sheet)) {
    changeSheet(wb, () => book.setSheetVisible(sheet, true), sheet, true);
  }
}

// Prefer the next visible sheet on the right, then the closest on the left.
export function replacementSheet(wb: WorkbookState, sheet: number): number {
  const book = wb.book;
  let left = -1;
  if (book) {
    for (let i = 0; i < book.sheetCount(); i += 1) {
      if (i !== sheet && book.sheetVisible(i)) {
        if (i > sheet) {
          return i;
        }
        left = i;
      }
    }
  }
  return left;
}

export function removeTab(wb: WorkbookState, sheet: number, destroy: boolean): void {
  const book = wb.book;
  const next = replacementSheet(wb, sheet);
  if (!book || next < 0) {
    return;
  }
  if (destroy) {
    changeSheet(
      wb,
      () => book.deleteSheet(sheet),
      next > sheet ? next - 1 : next,
      true
    );
  } else if (book.sheetVisible(sheet)) {
    changeSheet(wb, () => book.setSheetVisible(sheet, false), next, true);
  }
}

export function tabColors(wb: WorkbookState, sheet: number): TabColors | null {
  const color = tabStyle(wb, sheet);
  if (color?.hasBg && color.bgRgba !== undefined) {
    return {
      fill: cssColor(color.bgRgba),
      ink: color.hasFg && color.fgRgba !== undefined
        ? cssColor(color.fgRgba)
        : inkOn(color.bgRgba)
    };
  }
  return null;
}
