// Sheet tabs: which sheets show, switching between them, adding one and the
// tab colors a document sets.

import { cssColor, inkOn } from "./colors";
import { leaveEdit } from "./editing";
import { recordChange } from "./history";
import { selectCell, settleChange } from "./selection";
import { invalidate } from "./state";
import type { WorkbookState } from "./state";
import { scrollToTop } from "./viewport";

const MaxListedSheets = 64;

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
  for (let index = 0; index < count && listed.length < MaxListedSheets; index += 1) {
    if (wb.view.showHiddenSheets || (book && book.sheetVisible(index))) {
      listed.push(index);
    }
  }
  for (let index = 0; listed.length === 0 && index < count; index += 1) {
    if (index < MaxListedSheets) {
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

export function addSheet(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  recordChange(wb);
  book.addSheet("Sheet" + String(book.sheetCount() + 1));
  wb.view.sheet = book.sheetCount() - 1;
  scrollToTop(wb);
  settleChange(wb);
}

export function tabColors(wb: WorkbookState, sheet: number): TabColors {
  const color = wb.book ? wb.book.sheetTabColor(sheet) : null;
  if (color && color.hasBg) {
    return {
      fill: cssColor(color.bgRgba),
      ink: color.hasFg ? cssColor(color.fgRgba) : inkOn(color.bgRgba)
    };
  }
  if (sheet === wb.view.sheet) {
    return { fill: "var(--wb-field,#ffffff)", ink: "var(--wb-ink,#111827)" };
  }
  return { fill: "var(--wb-header,#eef1f5)", ink: "var(--wb-ink,#475569)" };
}
