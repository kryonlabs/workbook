import "./hierarchy";
import { rangeChecks } from "./ranges";
import { connectGuest } from "./guest";
if (connectGuest(() => undefined).open() !== undefined) throw new Error("Disconnected guest");
import "./legacy";
import { excelChecks } from "./excel";
import { print } from "ziran";
import { editor } from "./editor";
import { noticeChecks } from "./notices";
import { chartChecks } from "./charts";
import { cases, expect, finish } from "../structure-cases";
import { createWorkbook, openWorkbook } from "ziran/spreadsheet/workbook";

function spreadsheetBook() {
  const book = createWorkbook();
  if (!book || !book.renameSheet(0, "Übersicht") || !book.addSheet("Kurse")) {
    throw new Error("Spreadsheet setup failed");
  }
  return book;
}

for (const [name, run] of cases) {
  const book = spreadsheetBook();
  run(() => book, "spreadsheet " + name);
  book.free();
  const document = spreadsheetBook();
  const session = editor(document);
  run(() => session.commands, "editor " + name);
  session.close();
  document.free();
}

function roundTrip(name: string): void {
  const source = spreadsheetBook();
  source.setCell(0, 0, 0, "5");
  source.setCell(0, 1, 0, "10");
  source.setCell(0, 3, 0, "7");
  source.setCell(0, 4, 0, "=A1");
  source.setCell(0, 0, 1, "=SUM(A1,A2,A4)");
  source.setCell(0, 0, 2, "=AVERAGE(A1,A2,A4)");
  source.setCell(0, 0, 3, '=ATL_LAST("room")');
  source.setCell(0, 0, 4, '=GETENV("HOME")');
  source.setCell(1, 0, 0, "='Übersicht'!B1");
  if (!source.editStructure(0, 1, 1, true, false)) throw new Error(name + " delete failed");
  const bytes = source.fileBytes(name);
  source.free();
  if (!bytes) throw new Error(name + " save failed");
  const book = openWorkbook(bytes, name);
  if (book.cellDisplay(0, 0, 3) !== "#N/A" || book.cellDisplay(0, 0, 4) !== "#N/A") {
    throw new Error(name + " unexpected host access");
  }
  expect(book, name + " saved relative", 0, 3, 0, "=A1");
  expect(book, name + " saved sum", 0, 0, 1, "=SUM(A1,0,A3)");
  expect(book, name + " saved average", 0, 0, 2, "=AVERAGE(A1,A3)");
  if (book.cellValue(1, 0, 0) !== 12 || book.cellValue(0, 0, 2) !== 6) {
    throw new Error(name + " wrong values after reopen");
  }
  const before = book.snapshot();
  if (!before || !book.editStructure(0, 2, 1, true, false)) {
    throw new Error(name + " delete after reopen failed");
  }
  expect(book, name + " shifted", 0, 2, 0, "=A1");
  expect(book, name + " average", 0, 0, 2, "=AVERAGE(A1)");
  if (book.cellValue(1, 0, 0) !== 5) throw new Error(name + " stale sum");
  if (!book.restore(before)) throw new Error(name + " undo failed");
  before.release();
  expect(book, name + " restored position", 0, 3, 0, "=A1");
  expect(book, name + " restored sum", 0, 0, 1, "=SUM(A1,0,A3)");
  if (book.cellValue(1, 0, 0) !== 12) throw new Error(name + " stale undo");
  const session = editor(book);
  if (!session.commands.editStructure(0, 2, 1, true, false)) throw new Error(name + " editor delete");
  expect(book, name + " editor delete", 0, 0, 1, "=SUM(A1,0,0)");
  session.undo();
  expect(book, name + " editor undo", 0, 0, 1, "=SUM(A1,0,A3)");
  session.redo();
  if (book.cellValue(1, 0, 0) !== 5) throw new Error(name + " stale redo");
  session.commands.setCell(0, 0, 0, "11");
  const edited = session.save(name);
  session.close();
  book.free();
  if (!edited) throw new Error(name + " editor save");
  const final = openWorkbook(edited, name);
  expect(final, name + " editor reopen", 0, 0, 1, "=SUM(A1,0,0)");
  if (final.cellValue(1, 0, 0) !== 11) throw new Error(name + " stale editor result");
  final.free();
}

roundTrip("structure.gnumeric");
roundTrip("structure.ods");
finish();
chartChecks();
noticeChecks();
excelChecks();
rangeChecks();
print("XLSX editor replacement and refusal passed");
print("end");
