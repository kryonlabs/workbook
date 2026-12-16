import { native, parseJson } from "ziran";
import { createCsvDocument, createDocument } from "ziran/gnumeric/document";
import { beginBytes } from "ziran/zip/zip";
import { pasteCells } from "./clipboard";
import { adoptDocument, saveDocument } from "./document";
import { printableSheet } from "./printing";
import { focusGrid } from "./input/pointer";
import { createState, setStatus } from "./state";
import type { EditorDocument } from "./state";
import { theme } from "./views/menu-state";
import type { Host } from "./views/menus";
import { WorkbookView } from "./views/WorkbookView";
import "ziran/ui/popover.css";
import "./workbook.css";
import "./browser.css";

const calculate = native("gnumeric.calculate");
const files = native("gnumeric.files") as (
  operation: string,
  payload: string
) => string;
const wb = createState({
  hasText: () => files("clipboard", "").length > 0,
  read: () => files("clipboard", ""),
  write: (text: string) => files("copy", text) === "ok"
});
const untitled = "Workbook.gnumeric";

interface FileData {
  name: string;
  sheets: unknown[];
  csv?: string;
  archiveSize?: number;
  error?: string;
}

function save(name: string, sheets: unknown[]): boolean {
  return files("save", JSON.stringify({ name, sheets })) === "ok";
}

function formatNumber(value: number, look: { format: number; digits: number }): string {
  return files(
    "format",
    JSON.stringify({ value, format: look.format, digits: look.digits })
  );
}

const services = { calculate, formatNumber, save };

function readOds(size: number): unknown[] | null {
  const input = beginBytes(size);
  if (!input) {
    return null;
  }
  for (let pos = 0; pos < size; pos += 65536) {
    const block = parseJson(files("chunk", String(pos)));
    if (!block.ok || !input.append(block.value as number[])) {
      input.close();
      return null;
    }
  }
  const archive = input.finish();
  if (!archive) {
    return null;
  }
  const source = archive.readText("content.xml", 1048576);
  archive.close();
  if (!source) {
    return null;
  }
  const parsed = parseJson(files("ods", source));
  return parsed.ok ? (parsed.value as unknown[]) : null;
}

function load(data: FileData): void {
  if (data.error) {
    setStatus(wb, data.error);
    return;
  }
  let sheets = data.sheets;
  if (data.archiveSize !== undefined) {
    const imported = readOds(data.archiveSize);
    if (!imported) {
      setStatus(
        wb,
        "Cannot import this ODS file. Check the archive and 1 MiB content.xml limit."
      );
      return;
    }
    sheets = imported;
  }
  let book: EditorDocument;
  try {
    book = (
      data.csv === undefined
        ? createDocument(sheets, services)
        : createCsvDocument(data.csv, services)
    ) as EditorDocument;
  } catch (error) {
    setStatus(wb, String(error));
    return;
  }
  adoptDocument(wb, book, data.name, false);
}

function receive(source: string): void {
  const parsed = parseJson(source);
  if (parsed.ok) {
    load(parsed.value as FileData);
  } else {
    setStatus(wb, "Cannot read Workbook data");
  }
}

function newDocument(): void {
  if (!files("replace", "")) {
    return;
  }
  load({ name: untitled, sheets: [] });
  saveDocument(wb, false);
  focusGrid();
}

function printDocument(preview = false): void {
  const sheet = printableSheet(wb);
  if (sheet) {
    files(preview ? "preview" : "print", JSON.stringify(sheet));
  }
}

function pickDocument(saveAs: boolean): void {
  if (!saveDocument(wb, true) && !saveAs) {
    return;
  }
  if (!saveAs) {
    files("open", "");
    return;
  }
  const name = files("filename", wb.path);
  if (!name || !wb.book) {
    return;
  }
  if (name.toLowerCase().endsWith(".csv")) {
    const csv = wb.book.csvText();
    if (csv === null) {
      setStatus(wb, "Sheet is too large to export as CSV");
      return;
    }
    files("csv", JSON.stringify({ name, csv }));
  } else {
    files("download", name);
  }
}

const host: Host = {
  saveTheme: (mode) => {
    if (files("theme", mode) !== "ok") {
      setStatus(wb, "Could not save theme preference");
    }
  },
  notify: (message: string) => setStatus(wb, message),
  newDocument,
  print: printDocument,
  frame: () => {
    const incoming = files("poll", "");
    if (!incoming) {
      return false;
    }
    if (incoming === "paste") {
      pasteCells(wb);
      return true;
    }
    receive(incoming);
    if (!wb.status) {
      saveDocument(wb, false);
    }
    focusGrid();
    return true;
  },
  pickDocument
};

let initialized = false;

function initialize(embedded: boolean): void {
  const stored = files("init", embedded ? "embedded" : "");
  host.inheritTheme = embedded;
  theme.value = embedded ? "auto" : files("theme", "");
  if (stored) {
    receive(stored);
  }
  if (!wb.book) {
    load({ name: untitled, sheets: [] });
    if (stored) {
      setStatus(wb, "Could not restore the saved workbook");
    }
  }
}

export function browserWorkbook(embedded: boolean) {
  if (!initialized) {
    initialize(embedded);
    initialized = true;
  }
  return WorkbookView({ wb, host });
}

export function saveBrowserWorkbook(): boolean {
  return (
    !initialized ||
    (!wb.edit.focused && !wb.saving.dirty && wb.saving.writer === null) ||
    saveDocument(wb, true)
  );
}
