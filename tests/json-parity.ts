// Candidate-only check: production JSON document/editor wiring stays unchanged.
import { parseJson } from "ziran";
import { createDocument } from "ziran/gnumeric/document";
import { createWorkbook } from "ziran/spreadsheet/workbook";
import { env, readText, unlink, writeNewText } from "ziran/process/process";
import { cellLook } from "../src/cells";
import { lookStyle } from "../src/views/grid-cells";
import { adoptDocument, saveDocument } from "../src/document";
import { beginEdit, commitEdit, endEdit } from "../src/editing";
import { clearHistory } from "../src/history";
import { tabColors } from "../src/sheets";
import { selectCell } from "../src/selection";
import { createState } from "../src/state";
import type { EditorDocument, WorkbookState } from "../src/state";
import { formatSelection } from "../src/structure";
import { drawings } from "../src/objects/model";
import type { Drawing } from "../src/objects/model";

interface JsonStyle {
  format: number;
  digits?: number;
  fontName: string;
  fontSize: number;
}
interface JsonCell {
  row: number;
  column: number;
  text: string;
  style?: JsonStyle;
}
interface JsonSheet {
  name: string;
  visible: boolean;
  cells: Record<string, JsonCell>;
}
interface JsonFile { name: string; sheets: JsonSheet[]; }
type InputCell = [number, number, number, string];

let checks = 0;
function check(ok: boolean, label: string): void {
  checks++;
  if (!ok) throw new Error("JSON parity: " + label);
}
function same(actual: unknown, wanted: unknown, label: string): void {
  check(
    JSON.stringify(actual) === JSON.stringify(wanted),
    label + ": got " + JSON.stringify(actual) + ", want " + JSON.stringify(wanted)
  );
}
function read(path: string): unknown {
  const text = readText(path, 1048576);
  check(typeof text === "string" && text.length > 0, "read " + path);
  const data = parseJson(text as string);
  check(data.ok, "parse " + path);
  return data.value;
}
function sheets(data: unknown): JsonSheet[] {
  return Array.isArray(data) ? data as JsonSheet[] : (data as JsonFile).sheets;
}
function edit(wb: WorkbookState, row: number, column: number, text: string): void {
  selectCell(wb, row, column);
  beginEdit(wb);
  wb.edit.text = text;
  commitEdit(wb);
  endEdit(wb);
  check(wb.saving.dirty, "editor schedules save");
}
function style(book: EditorDocument, row: number, column: number): JsonStyle {
  return book.cellStyle(0, row, column) as unknown as JsonStyle;
}

// B5 is a styled blank. Legacy files only store the properties they set.
function checkSparseStyle(wb: WorkbookState): void {
  const look = cellLook(wb, 4, 1);
  same(look.text, "", "styled blank text");
  same(look.fill, "", "automatic fill");
  same(look.ink, "", "automatic ink");
  same(look.bold, false, "default bold");
  same(look.italic, false, "default italic");
  same(look.underline, false, "default underline");
  same(look.fontSize, 13, "stored ten-point font");
  same(lookStyle(look, 22), "font-size:13px", "sparse grid style");
}

function fixture(samples: string, filename: string, wrapped: boolean): void {
  const original = read(samples + "/" + filename);
  check(Array.isArray(original) !== wrapped, filename + " envelope");
  const initial = sheets(original);
  same(initial.length, 2, "fixture sheets");
  if (wrapped) same((original as JsonFile).name, "Workbook.gnumeric", "browser name");
  const originalSource = JSON.stringify(original);
  let input: InputCell[] = [];
  let results: unknown[] = [];
  let evaluations = 0;
  const temporary = env("TMPDIR");
  if (!temporary) throw new Error("JSON parity requires a private TMPDIR");
  const path = temporary + "/json-parity-" + filename;
  let wrote = false;
  let saveCalls = 0;
  const services = {
    calculate: (names: string[], cells: InputCell[]): unknown[] => {
      const candidate = createWorkbook();
      if (!candidate) throw new Error("JSON candidate createWorkbook failed");
      try {
        for (let i = 0; i < names.length; i++) {
          const added = i === 0
            ? candidate.renameSheet(0, names[i])
            : candidate.addSheet(names[i]);
          check(added, "candidate sheet " + names[i]);
        }
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i];
          check(candidate.setCell(cell[0], cell[1], cell[2], cell[3]), "candidate input");
        }
        candidate.evaluate();
        const output: unknown[] = [];
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i];
          const value = candidate.cellValue(cell[0], cell[1], cell[2]);
          // Match gnumeric.calculate's scalar contract, including visible errors.
          output.push(value !== null && typeof value === "object" ? value.error : value);
        }
        input = cells;
        results = output;
        evaluations++;
        return output;
      } finally { candidate.free(); }
    },
    save: (name: string, data: JsonSheet[]): boolean => {
      same(name, path, "editor save target");
      saveCalls++;
      const output = wrapped ? { name: "Workbook.gnumeric", sheets: data } : data;
      const ok = writeNewText(name, JSON.stringify(output));
      if (ok) wrote = true;
      return ok;
    }
  };
  function cached(sheet: number, row: number, column: number, wanted: unknown): void {
    for (let i = 0; i < input.length; i++) {
      const cell = input[i];
      if (cell[0] === sheet && cell[1] === row && cell[2] === column) {
        const actual = results[i];
        if (typeof actual === "number" && typeof wanted === "number") {
          check(
            Math.abs(actual - wanted) < 1e-10,
            "cached numeric result " + row + "," + column
          );
        } else same(actual, wanted, "cached result " + row + "," + column);
        return;
      }
    }
    check(false, "missing cached cell");
  }
  const wb = createState({ hasText: () => false, read: () => "", write: () => false });
  try {
    const book = createDocument(initial, services) as EditorDocument;
    adoptDocument(wb, book, path, false);
    checkSparseStyle(wb);
    same(book.sheetCount(), 2, "loaded sheets");
    same(book.sheetName(1), "Second one", "sheet name");
    check(book.sheetVisible(0) && book.sheetVisible(1), "sheet visibility");
    check(book.rowHidden(0, 2) && !book.rowHidden(0, 1), "hidden row");
    const color = book.sheetTabColor(1);
    check(!!color && color.hasBg && color.bgRgba === 862362111, "tab color");
    same(book.cellText(0, 3, 0), "Käse, alt", "Unicode literal");
    same(book.cellText(0, 4, 3), "=SUM(D2:D4)", "formula text");
    same(style(book, 1, 1).format, 522, "currency format");
    same(style(book, 1, 1).digits, 2, "currency digits");
    same(style(book, 1, 1).fontName, "Noto Sans", "font");
    same(style(book, 1, 1).fontSize, 10, "font size");
    same(style(book, 4, 1).format, 522, "blank cell style");
    same(drawings(wb).length, 0, "fixtures have no drawings");
    cached(0, 1, 3, 7.5);
    cached(0, 4, 3, 20.25);
    cached(1, 0, 0, 40.5);
    same(book.cellDisplay(1, 0, 0), "40.5", "initial editor cache");
    edit(wb, 1, 1, "3.75");
    cached(0, 1, 3, 11.25);
    cached(0, 4, 3, 24);
    cached(1, 0, 0, 48);
    same(book.cellDisplay(1, 0, 0), "48", "edited editor cache");
    // The fixture has literal backslashes in IF: retain its original source,
    // then edit a valid formula for the roundtrip instead of changing fixtures.
    same(
      book.cellText(0, 5, 1), initial[0].cells["81921"].text, "original IF text"
    );
    edit(wb, 5, 1, '=IF(D5>20,"yes","no")');
    cached(0, 5, 1, "yes");
    same(book.cellDisplay(0, 5, 1), "yes", "edited editor string cache");
    edit(wb, 6, 0, "literal =SUM(A1), café");
    selectCell(wb, 1, 1);
    formatSelection(wb, 521);
    same(style(book, 1, 1).format, 521, "editor number format");
    const objectBook = book as unknown as {
      setObjects: (sheet: number, objects: Drawing[]) => boolean;
    };
    check(objectBook.setObjects(0, [{
      kind: 5, row: 7, column: 1, endRow: 8, endColumn: 2,
      value: 1, label: "Checkbox"
    }]), "document checkbox inserted");
    const objects = JSON.stringify(drawings(wb));
    same(drawings(wb).length, 1, "editor object inserted");
    same(drawings(wb)[0].value, 1, "checkbox edited");
    selectCell(wb, 6, 1);
    beginEdit(wb);
    wb.edit.text = "saved pending edit";
    check(saveDocument(wb, true), "editor save");
    same(saveCalls, 1, "save service called");
    check(!wb.saving.dirty && !wb.edit.focused, "save completes edit");
    const saved = read(path);
    // Compare every original cell, including styled blanks, rather than only
    // representative cells. The two edited cells have explicit checks below.
    const untouched = sheets(read(samples + "/" + filename));
    const stored = sheets(saved);
    for (let sheet = 0; sheet < untouched.length; sheet++) {
      const keys = Object.keys(untouched[sheet].cells);
      for (let index = 0; index < keys.length; index++) {
        const key = keys[index];
        if (sheet === 0 && (key === "16385" || key === "81921")) continue;
        same(
          stored[sheet].cells[key], untouched[sheet].cells[key],
          "saved original cell " + sheet + ":" + key
        );
      }
    }
    check(Array.isArray(saved) !== wrapped, "saved envelope");
    const reopened = createDocument(sheets(saved), services) as EditorDocument;
    const priorEvaluations = evaluations;
    adoptDocument(wb, reopened, path, false);
    checkSparseStyle(wb);
    same(reopened.cellText(0, 1, 1), "3.75", "reopened edited number");
    same(
      reopened.cellText(0, 4, 3), "=SUM(D2:D4)", "reopened formula remains formula"
    );
    same(reopened.cellText(0, 6, 0), "literal =SUM(A1), café", "reopened literal");
    same(reopened.cellText(0, 6, 1), "saved pending edit", "reopened pending edit");
    same(style(reopened, 1, 1).format, 521, "reopened number format");
    same(style(reopened, 4, 1).format, 522, "reopened blank cell style");
    same(style(reopened, 1, 1).fontName, "Noto Sans", "reopened font");
    check(reopened.rowHidden(0, 2), "reopened hidden row");
    same(reopened.sheetTabColor(1), color, "reopened tab color");
    same(JSON.stringify(drawings(wb)), objects, "reopened objects");
    cached(0, 4, 3, 24);
    cached(1, 0, 0, 48);
    cached(0, 5, 1, "yes");
    same(reopened.cellDisplay(1, 0, 0), "48", "editor reads cached result");
    reopened.evaluateChanged(0);
    check(evaluations > priorEvaluations, "reopened evaluation runs");
    cached(1, 0, 0, 48);
    same(
      JSON.stringify(read(samples + "/" + filename)), originalSource,
      "source fixture unchanged"
    );
    // A browser XML import only includes the tab colors present in the file.
    const tabs = createDocument([
      { name: "Background", visible: true, cells: {},
        tabColor: { hasBg: true, bgRgba: 862362111 } },
      { name: "Foreground", visible: true, cells: {},
        tabColor: { hasFg: true, fgRgba: 255 } }
    ], services) as EditorDocument;
    const tabState = createState(wb.clipboard);
    tabState.book = tabs;
    same(tabColors(tabState, 0), tabColors(wb, 1), "background-only tab");
    same(tabColors(tabState, 1), null, "tab with no fill");
    tabs.free();
    print("PASS JSON candidate editor roundtrip " + filename);
  } finally {
    clearHistory(wb);
    if (wb.book) wb.book.free();
    if (wrote) check(unlink(path), "remove JSON test output");
  }
}

// Match the legacy adapter's 4 KiB cases in gnumeric/tests/calculation.c.
function literalReferences(): void {
  const book = createWorkbook();
  if (!book) throw new Error("Cannot create literal reference workbook");
  try {
    const literals = ["=IF(D5>20,\"yes\",\"no\")", "'word", "0012", "TRUE",
      "=" + "x".repeat(4096), "0".repeat(4096),
      "=" + "x".repeat(1022) + '"' + "x".repeat(1023) + "\\" + "x".repeat(2047) + '"'];
    for (let row = 0; row < literals.length; row++) {
      check(book.setCell(0, row, 0, "'" + literals[row]), "literal input");
      check(book.setCell(0, row, 1, "=A" + String(row + 1)), "reference input");
    }
    book.evaluate();
    for (let row = 0; row < literals.length; row++) {
      check(book.cellValue(0, row, 0) === literals[row], "literal value " + row);
      check(book.cellValue(0, row, 1) === literals[row], "literal reference " + row);
    }
  } finally { book.free(); }
}

export function jsonParity(samples: string): void {
  checks = 0;
  literalReferences();
  fixture(samples, "android-workbook.json", false);
  fixture(samples, "browser-localstorage.json", true);
  print("JSON candidate parity: " + String(checks) + " checks");
}
