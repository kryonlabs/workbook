// The open document: adopting a loaded workbook, saving it, opening another
// file in its place and the autosave that runs shortly after each change.
import { closeSheetMenu } from "./views/menu-state";
import { dismissObject } from "./objects/pointer";
import { retrySaveLater } from "./changes";
import { forgetCopiedCells } from "./clipboard";
import { commitEdit, endEdit } from "./editing";
import { clearHistory, finishEditStep } from "./history";
import { fileName, folderOf, isCsvPath, isDocumentPath } from "./paths";
import { selectCell } from "./selection";
import { firstVisibleSheet } from "./sheets";
import { freshEdit, freshPick, invalidate, setStatus } from "./state";
import type { DocumentFiles, EditorDocument, WorkbookState } from "./state";
import { scrollToTop } from "./viewport";

// Makes `book` the open document with a fresh selection and history.
export function adoptDocument(
  wb: WorkbookState,
  book: EditorDocument | null,
  path: string,
  loadFailed: boolean
): void {
  closeSheetMenu();
  forgetCopiedCells(wb);
  clearHistory(wb);
  dismissObject();
  wb.book = book;
  wb.path = path;
  wb.status = book?.openNotice ?? "";
  wb.edit = freshEdit();
  wb.pick = freshPick();
  wb.drag = "none";
  wb.fill.axis = "none";
  wb.saving.dirty = false;
  wb.saving.loadFailed = loadFailed;
  wb.saving.retryAt = 0;
  wb.saving.count = 0;
  wb.view.showHiddenSheets = false;
  wb.view.tabScroll = 0;
  wb.clicks = { at: 0, row: -1, column: -1 };
  scrollToTop(wb);
  wb.view.sheet = 0;
  if (book) {
    if (book.sheetCount() === 0) {
      book.addSheet("Sheet1");
    }
    wb.view.sheet = firstVisibleSheet(wb);
    selectCell(wb, 0, 0);
  }
  invalidate(wb);
}

// Saves to the document's own path, first finishing a live edit when asked.
export function saveDocument(wb: WorkbookState, finishEdit: boolean): boolean {
  const book = wb.book;
  if (!book || wb.saving.loadFailed) {
    return false;
  }
  if (finishEdit && wb.edit.focused) {
    commitEdit(wb);
    endEdit(wb);
    selectCell(wb, wb.selection.row, wb.selection.column);
  }
  if (wb.path.length === 0) {
    return false;
  }
  // Undo can restore additional sheets even after saving a single sheet as CSV.
  if (wb.files && isCsvPath(wb.path) && book.sheetCount() > 1) {
    retrySaveLater(wb, "CSV only saves one sheet. Choose .gnumeric or .ods.");
    return false;
  }
  if ((wb.files && !ensureFolder(wb.files, wb.path)) || !book.save(wb.path)) {
    retrySaveLater(wb, "Could not save " + fileName(wb.path));
    return false;
  }
  wb.saving.dirty = false;
  wb.saving.retryAt = 0;
  wb.saving.count += 1;
  setStatus(wb, "");
  return true;
}

// Saves the current document, then opens `path` in its place. A file that
// fails to load leaves the current document, selection and history as they
// were.
export function openDocument(wb: WorkbookState, path: string): boolean {
  const files = wb.files;
  if (!files || !isDocumentPath(path)) {
    return false;
  }
  if (wb.edit.focused) {
    commitEdit(wb);
  }
  if (wb.saving.dirty && !wb.saving.loadFailed) {
    if (wb.path.length === 0 || !saveDocument(wb, false)) {
      return false;
    }
  }
  const next = files.open(path);
  if (!next) {
    setStatus(wb, "Could not open " + fileName(path));
    return false;
  }
  if (wb.edit.focused) {
    endEdit(wb);
  }
  finishEditStep(wb);
  const saves = wb.saving.count;
  const revision = wb.revision;
  const old = wb.book;
  adoptDocument(wb, next, path, false);
  old?.free();
  wb.saving.count = saves;
  wb.revision = revision;
  return true;
}

function ensureFolder(files: DocumentFiles, path: string): boolean {
  const folder = folderOf(path);
  for (let at = 1; at <= folder.length; at += 1) {
    if (at === folder.length || folder.charAt(at) === "/") {
      const prefix = folder.slice(0, at);
      if (!files.mkdir(prefix) && !files.access(prefix)) {
        return false;
      }
    }
  }
  return true;
}

export function autosave(wb: WorkbookState): void {
  const saving = wb.saving;
  const waiting =
    !saving.dirty ||
    saving.loadFailed ||
    wb.path.length === 0 ||
    Date.now() < saving.retryAt;
  if (waiting || (wb.book?.canAutosave && !wb.book.canAutosave(wb.path))) {
    return;
  }
  saveDocument(wb, false);
}
