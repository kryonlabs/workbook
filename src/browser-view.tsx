import { hasText, read, write } from "ziran/clipboard/clipboard";
import { fileLibrary, type Workspace } from "ziran/files/workspace";
import { readText } from "ziran/process/process";
import { createWorkbook, openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { candidateDocument } from "./candidate/document";
import { gridCharts } from "./candidate/grid-charts";
import { openLegacyJson } from "./candidate/legacy";
import { transferPicker } from "./candidate/transfer";
import { adoptDocument, saveDocument } from "./document";
import { createState, setStatus } from "./state";
import { theme } from "./views/menu-state";
import { WorkbookView } from "./views/WorkbookView";
import "ziran/ui/popover.css";
import "./workbook.css";
import "./browser.css";

const wb = createState({ hasText, read, write });
const draft = "Workbook.gnumeric";
const limit = 16 * 1024 * 1024;
let library: Workspace | undefined;
let initialized = false;

function restore(): Workbook | null {
  library = fileLibrary("workbook");
  if (!library.list().some(file => file.name === draft)) {
    const old = readText("/tmp/workbook-v1.json", limit);
    if (old === undefined) throw new Error("Cannot read browser draft");
    return old === null ? createWorkbook() : openLegacyJson(old);
  }
  const file = library.open(draft, limit);
  try {
    const bytes = new Uint8Array(file.size());
    for (let at = 0; at < bytes.length;) {
      const chunk = file.read(at, Math.min(65536, bytes.length - at));
      if (!chunk.length) throw new Error("Short draft read");
      for (const byte of chunk) bytes[at++] = byte;
    }
    return openWorkbook(bytes, draft);
  } finally {
    file.close();
  }
}

function persist(_path: string, bytes: Uint8Array): boolean {
  if (!library || bytes.length > limit) return false;
  try {
    const file = library.create(draft, limit);
    try {
      for (let at = 0; at < bytes.length; at += 65536) {
        file.write(Array.from(bytes.subarray(at, at + 65536)));
      }
      file.finish();
      return true;
    } catch {
      file.abort();
    }
  } catch { /* Keep the dirty document open for export. */ }
  return false;
}

function mount(book: Workbook, failed: boolean): void {
  let notice = "";
  const doc = candidateDocument(book, text => { notice = text; }, () => false, persist);
  gridCharts(doc, book);
  const previous = wb.book;
  adoptDocument(wb, doc, draft, failed);
  previous?.free();
  if (notice) setStatus(wb, notice);
}

const host = transferPicker(wb, (book) => {
  mount(book, false);
  saveDocument(wb, false);
});
host.saveAsOnly = false;
host.newDocument = () => {
  if (!saveBrowserWorkbook()) return;
  const book = createWorkbook();
  if (!book) return;
  mount(book, false);
  saveDocument(wb, false);
};

export function browserWorkbook(embedded: boolean) {
  if (!initialized) {
    initialized = true;
    host.inheritTheme = embedded;
    theme.value = "auto";
    let book: Workbook | null = null;
    try { book = restore(); } catch { /* Leave unreadable drafts untouched. */ }
    const initial = book ?? createWorkbook();
    if (initial) mount(initial, !book);
    if (!book) setStatus(wb, "Could not restore the browser draft. Save a copy to keep new edits.");
  }
  return WorkbookView({ wb, host });
}

export function saveBrowserWorkbook(): boolean {
  return (!wb.edit.focused && !wb.saving.dirty) || saveDocument(wb, true);
}
