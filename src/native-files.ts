import { candidateDocument } from "./candidate/document";
import { gridCharts } from "./candidate/grid-charts";
import { readBook, writeBook } from "./path-io";
import { saveDocument } from "./document";
import { leaveEdit } from "./editing";
import type { Workbook } from "ziran/spreadsheet/workbook";
import type { WorkbookState } from "./state";
import { setStatus } from "./state";

export function pathDocument(book: Workbook) {
  let notice = "";
  const doc = candidateDocument(book, text => { notice = text; }, () => false, writeBook);
  doc.openNotice = notice;
  gridCharts(doc, book);
  return doc;
}

export function openPath(path: string) {
  const book = readBook(path);
  return book && pathDocument(book);
}

export function saveBeforeReplacing(wb: WorkbookState): boolean {
  leaveEdit(wb);
  if (!wb.saving.dirty) return true;
  if (!wb.path || wb.saving.loadFailed || wb.book?.canAutosave?.(wb.path) === false) {
    setStatus(wb, "Save a copy before opening another workbook.");
    return false;
  }
  return saveDocument(wb, false);
}
