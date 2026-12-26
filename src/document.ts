// The open document: adopting a loaded workbook, saving it, opening another
// file in its place and the autosave that runs shortly after each change.
// ODS documents autosave through a short-lived `cell copy-ods` process, so
// compressing the archive never blocks editing.

import { closeSheetMenu } from "./views/menu-state";
import { dismissObject } from "./objects/pointer";
import { retrySaveLater } from "./changes";
import { forgetCopiedCells } from "./clipboard";
import { commitEdit, endEdit } from "./editing";
import { clearHistory, finishEditStep } from "./history";
import { fileName, folderOf, isCsvPath, isDocumentPath, isOdsPath } from "./paths";
import { selectCell } from "./selection";
import { firstVisibleSheet } from "./sheets";
import { freshEdit, freshPick, invalidate, setStatus } from "./state";
import type { DocumentFiles, EditorDocument, WorkbookState } from "./state";
import { scrollToTop } from "./viewport";

const OdsWriter = "cell";
const Saving = "Saving…";
const AutosaveFailed = "Could not autosave workbook";

// Makes `book` the open document with a fresh selection and history.
export function adoptDocument(
  wb: WorkbookState,
  book: EditorDocument | null,
  path: string,
  loadFailed: boolean
): void {
  finishBackgroundSave(wb, true);
  closeSheetMenu();
  forgetCopiedCells(wb);
  clearHistory(wb);
  dismissObject();
  wb.book = book;
  wb.path = path;
  wb.status = "";
  wb.edit = freshEdit();
  wb.pick = freshPick();
  wb.drag = "none";
  wb.fill.axis = "none";
  wb.charts = [];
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
  const writing = wb.saving.writer !== null;
  finishBackgroundSave(wb, true);
  if (writing && !wb.saving.dirty) {
    return true;
  }
  if (!book.save(wb.path)) {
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
  adoptDocument(wb, next, path, false);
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

function removeFile(files: DocumentFiles, path: string): void {
  if (path.length > 0) {
    files.unlink(path);
  }
}

// Writes the document as .gnumeric next to its target and lets `cell` turn
// it into the ODS archive while editing goes on.
function startBackgroundSave(wb: WorkbookState, files: DocumentFiles): void {
  const book = wb.book;
  if (!book || !ensureFolder(files, wb.path)) {
    retrySaveLater(wb, AutosaveFailed);
    return;
  }
  const suffix = String(Date.now()) + "-" + String(wb.saving.count);
  const input = wb.path + ".autosave-" + suffix + ".gnumeric";
  const output = wb.path + ".tmp-" + suffix + ".ods";
  if (!book.save(input)) {
    removeFile(files, input);
    retrySaveLater(wb, AutosaveFailed);
    return;
  }
  const pid = files.spawn(OdsWriter, ["copy-ods", input, output]);
  if (pid <= 0) {
    removeFile(files, input);
    retrySaveLater(wb, AutosaveFailed);
    return;
  }
  wb.saving.writer = { pid, target: wb.path, input, output, revision: wb.revision };
  if (wb.status === "" || wb.status === AutosaveFailed) {
    setStatus(wb, Saving);
  }
}

// Collects a finished background save and moves its archive onto the
// document, as long as the document is still the one it was written for.
export function finishBackgroundSave(wb: WorkbookState, block: boolean): void {
  const writer = wb.saving.writer;
  const files = wb.files;
  if (!writer || !files) {
    return;
  }
  let status = files.poll(writer.pid);
  if (status === -1 && block) {
    status = files.wait(writer.pid);
  }
  if (status === -1) {
    return;
  }
  wb.saving.writer = null;
  removeFile(files, writer.input);
  if (
    status !== 0 ||
    writer.target !== wb.path ||
    !files.rename(writer.output, writer.target)
  ) {
    removeFile(files, writer.output);
    retrySaveLater(wb, AutosaveFailed);
    return;
  }
  wb.saving.count += 1;
  if (wb.revision === writer.revision) {
    wb.saving.dirty = false;
    wb.saving.retryAt = 0;
  }
  if (wb.status === Saving) {
    wb.status = "";
  }
  invalidate(wb);
}

// Runs every frame: collects a finished background save and starts the next
// save once the document has been quiet for the autosave delay.
export function autosave(wb: WorkbookState): void {
  finishBackgroundSave(wb, false);
  const saving = wb.saving;
  const waiting =
    saving.writer !== null ||
    !saving.dirty ||
    saving.loadFailed ||
    wb.path.length === 0 ||
    Date.now() < saving.retryAt;
  if (waiting || (wb.book?.canAutosave && !wb.book.canAutosave(wb.path))) {
    return;
  }
  if (wb.files && isOdsPath(wb.path)) {
    startBackgroundSave(wb, wb.files);
    return;
  }
  saveDocument(wb, false);
}
