import { native } from "ziran";
import { finishBackgroundSave, saveDocument } from "./document";
import { leaveEdit } from "./editing";
import { fileName, isDocumentPath } from "./paths";
import { printableSheet } from "./printing";
import { setStatus } from "./state";
import type { WorkbookState } from "./state";

const pickFile = native("gnumeric.pickFile") as (
  save: number,
  path: string
) => string | null;
const printSheet = native("gnumeric.printSheet") as (
  name: string,
  lines: string[][],
  preview: number
) => boolean;

export function choosePath(wb: WorkbookState, save: boolean): string {
  const path = pickFile(save ? 1 : 0, wb.path);
  if (path === null) {
    setStatus(wb, "Could not open the file chooser");
  } else if (path && !isDocumentPath(path)) {
    setStatus(wb, "Choose a .gnumeric, .ods or .csv file");
  } else if (path) {
    return path;
  }
  return "";
}

export function saveAs(wb: WorkbookState): boolean {
  const path = choosePath(wb, true);
  if (!path) {
    return false;
  }
  finishBackgroundSave(wb, true);
  const previousPath = wb.path;
  const failed = wb.saving.loadFailed;
  wb.saving.loadFailed = false;
  wb.path = path;
  if (!saveDocument(wb, true)) {
    wb.path = previousPath;
    wb.saving.loadFailed = failed;
    return false;
  }
  setStatus(wb, "Saved " + fileName(path));
  return true;
}

export function saveBeforeReplacing(wb: WorkbookState): boolean {
  leaveEdit(wb);
  finishBackgroundSave(wb, true);
  if (!wb.saving.dirty) {
    return true;
  }
  if (!wb.path || wb.saving.loadFailed) {
    return saveAs(wb);
  }
  return saveDocument(wb, false);
}

export function printDocument(wb: WorkbookState, preview: boolean): void {
  const sheet = printableSheet(wb);
  if (sheet && !printSheet(sheet.name, sheet.lines, preview ? 1 : 0)) {
    setStatus(wb, "Could not open the print dialog");
  }
}
