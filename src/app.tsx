// Workbook: a spreadsheet application for Ziran. This entry opens the
// startup document, hosts dropped files and runs the geld profile's rate
// refresh; the views under views/ draw the window.

import { droppedFiles } from "ziran";
import { hasText, read, write } from "ziran/clipboard/clipboard";
import type { Workbook } from "ziran/gnumeric/workbook";
import { createWorkbook, openWorkbook } from "ziran/gnumeric/workbook";
import {
  access,
  mkdir,
  poll,
  rename,
  spawn,
  unlink,
  wait
} from "ziran/process/process";
import { adoptDocument, openDocument, saveDocument } from "./document";
import { cancelRefresh, pollRefresh, startRefresh } from "./geld/refresh";
import { styleProfileSheet } from "./geld/style";
import { choosePath, printDocument, saveAs, saveBeforeReplacing } from "./native-files";
import { fileName } from "./paths";
import { startupDocument } from "./profile";
import { createState, setStatus } from "./state";
import type { Host } from "./views/menus";
import { WorkbookView } from "./views/WorkbookView";
import "ziran/ui/popover.css";
import "./workbook.css";

const wb = createState(
  { hasText, read, write },
  { open: openWorkbook, access, mkdir, poll, rename, spawn, unlink, wait }
);
let finance = false;

// Opens the startup document. A file that exists but does not load, and a
// missing geld document, leave an empty workbook that never saves over it.
function openStartupDocument(): void {
  const startup = startupDocument();
  const exists = access(startup.path);
  let book: Workbook | null = null;
  if (exists) {
    book = openWorkbook(startup.path);
  }
  const failed = exists ? !book : startup.mustExist;
  if (!book) {
    book = createWorkbook();
  }
  if (!book) {
    adoptDocument(wb, null, "", true);
    setStatus(wb, "Could not create a workbook");
    return;
  }
  adoptDocument(wb, book, startup.path, failed);
  finance = startup.finance && !failed;
  if (finance) {
    if (!book.isOds() && styleProfileSheet(wb) > 0) {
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

const host: Host = {
  frame: (): boolean => {
    const dropped = droppedFiles();
    for (let index = 0; index < dropped.length; index += 1) {
      if (dropped[index].length > 0) {
        openDropped(dropped[index]);
      }
    }
    const refreshed = finance && pollRefresh(wb);
    return dropped.length > 0 || refreshed;
  },
  pickDocument: (save: boolean): void => {
    if (save) {
      const previous = wb.path;
      if (saveAs(wb) && finance && wb.path !== previous) {
        finance = false;
        cancelRefresh();
      }
    } else {
      const path = choosePath(wb, false);
      if (path) {
        openDropped(path);
      }
    }
  },
  print: (preview = false): void => printDocument(wb, preview),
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
    adoptDocument(wb, book, "", false);
    setStatus(wb, "New workbook. Press Ctrl+S to choose a file.");
  },
  notify: (message: string): void => {
    setStatus(wb, message);
  }
};

openStartupDocument();

// The brace child is evaluated on each refresh, once the UI host exists.
export default (
  <window title={fileName(wb.path)} w={1280} h={800}>
    {WorkbookView({ wb, host })}
  </window>
);
