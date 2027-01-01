// Workbook: a spreadsheet application for Ziran. This entry opens the
// startup document, hosts dropped files and runs the geld profile's rate
// refresh; the views under views/ draw the window.

import { droppedFiles } from "ziran";
import { hasText, read, write } from "ziran/clipboard/clipboard";
import { createWorkbook } from "ziran/spreadsheet/workbook";
import { access, mkdir } from "ziran/process/process";
import { mountTransfer, transferPicker } from "./candidate/transfer";
import { adoptDocument, openDocument, saveDocument } from "./document";
import { cancelRefresh, pollRefresh, startRefresh } from "./geld/refresh";
import { styleProfileSheet } from "./geld/style";
import { openPath, pathDocument, saveBeforeReplacing } from "./native-files";
import { fileName, isOdsPath } from "./paths";
import { startupDocument } from "./profile";
import { createState, setStatus } from "./state";
import type { Host } from "./views/menus";
import { WorkbookView } from "./views/WorkbookView";
import "ziran/ui/popover.css";
import "./workbook.css";

const wb = createState(
  { hasText, read, write },
  { open: openPath, access, mkdir }
);
let finance = false;

// Opens the startup document. A file that exists but does not load, and a
// missing geld document, leave an empty workbook that never saves over it.
function openStartupDocument(): void {
  const startup = startupDocument();
  const exists = access(startup.path);
  let book = exists ? openPath(startup.path) : null;
  const failed = exists ? !book : startup.mustExist;
  if (!book) {
    const fresh = createWorkbook();
    book = fresh && pathDocument(fresh);
  }
  if (!book) {
    adoptDocument(wb, null, "", true);
    setStatus(wb, "Could not create a workbook");
    return;
  }
  adoptDocument(wb, book, startup.path, failed);
  finance = startup.finance && !failed;
  if (finance) {
    if (!isOdsPath(startup.path) && styleProfileSheet(wb) > 0) {
      saveDocument(wb, true);
    }
    startRefresh(wb);
  }
  if (failed) {
    setStatus(wb, "Could not open " + fileName(startup.path));
  }
}

// A dropped document replaces the open one; the geld refresh belongs to the
// profile document only.
function openDropped(path: string): void {
  if (saveBeforeReplacing(wb) && openDocument(wb, path) && finance) {
    finance = false;
    cancelRefresh();
  }
}

const picker = transferPicker(wb, (book, path) => {
  mountTransfer(wb, book, path);
  finance = false;
  cancelRefresh();
});
const host: Host = {
  frame: (): boolean => {
    const dropped = droppedFiles();
    for (let index = 0; index < dropped.length; index += 1) {
      if (dropped[index].length > 0) {
        openDropped(dropped[index]);
      }
    }
    const refreshed = finance && pollRefresh(wb);
    return picker.frame() || dropped.length > 0 || refreshed;
  },
  pickDocument: (save: boolean): void => {
    if (save || saveBeforeReplacing(wb)) picker.pickDocument(save);
  },
  print: picker.print,
  exportCsv: picker.exportCsv,
  newDocument: (): void => {
    if (!saveBeforeReplacing(wb)) {
      return;
    }
    const book = createWorkbook();
    if (!book) {
      setStatus(wb, "Could not create a workbook");
      return;
    }
    if (finance) {
      finance = false;
      cancelRefresh();
    }
    const old = wb.book;
    adoptDocument(wb, pathDocument(book), "", false);
    old?.free();
    setStatus(wb, "New workbook. Press Ctrl+S to choose a file.");
  },
  notify: (message: string): void => {
    setStatus(wb, message);
  }
};

openStartupDocument();

// The brace child is evaluated on each refresh, once the UI host exists.
export default (
  <window title={fileName(wb.path)} w={1280} h={800} severalWindows={true}>
    {WorkbookView({ wb, host })}
  </window>
);
