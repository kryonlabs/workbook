import { openWorkbook } from "ziran/gnumeric/workbook";
import type { Workbook } from "ziran/gnumeric/workbook";

const TwoDecimals = 521;
const Bold = 500;

function equal(label: string, actual: string, expected: string): void {
  if (actual !== expected) {
    throw new Error(label + " expected " + expected + ", got " + actual);
  }
}

function load(path: string): Workbook {
  const book = openWorkbook(path);
  if (!book) throw new Error("Cannot open " + path);
  return book;
}

function reopen(book: Workbook, path: string): Workbook {
  if (!book.save(path)) throw new Error("Cannot save " + path);
  book.free();
  return load(path);
}

// Read the current results without forcing a fresh calculation on open.
function checkShop(book: Workbook, stage: string, edited: boolean): void {
  equal(stage + " sheet", book.sheetName(0), "shop.csv");
  equal(stage + " A4", book.cellText(0, 3, 0), "Käse, alt");
  equal(stage + " C3", book.cellText(0, 2, 2), edited ? "5" : "4");
  // D3 and D4 have only an ExprID pointing back to D2 in the source.
  equal(stage + " D2 formula", book.cellText(0, 1, 3), "=B2*C2");
  equal(stage + " D3 formula", book.cellText(0, 2, 3), "=B3*C3");
  equal(stage + " D4 formula", book.cellText(0, 3, 3), "=B4*C4");
  equal(stage + " D5 formula", book.cellText(0, 4, 3), "=sum(D2:D4)");
  equal(stage + " D2", book.cellDisplay(0, 1, 3), "7.50");
  equal(stage + " D3", book.cellDisplay(0, 2, 3), edited ? "6.00" : "4.80");
  equal(stage + " D4", book.cellDisplay(0, 3, 3), "7.95");
  equal(stage + " D5", book.cellDisplay(0, 4, 3), edited ? "21.45" : "20.25");
  const literal = '=IF(D5>20,"yes","no")';
  equal(stage + " B6 editor", book.cellText(0, 5, 1), "'" + literal);
  equal(stage + " B6 grid", book.cellDisplay(0, 5, 1), literal);
}

function checkWerkzeug(book: Workbook, stage: string, edited: boolean): void {
  equal(stage + " sheet", book.sheetName(0), "Sheet1");
  equal(stage + " A1", book.cellText(0, 0, 0), edited ? "125" : "123");
  equal(stage + " A2 formula", book.cellText(0, 1, 0), "=A1*2");
  equal(stage + " A2", book.cellDisplay(0, 1, 0), edited ? "250" : "246");
  equal(stage + " A3", book.cellText(0, 2, 0), "hello");
  const style = book.cellStyle(0, 2, 0);
  if ((style !== null && style.bold) !== edited) {
    throw new Error(stage + " unexpected A3 bold style");
  }
}

export function legacyParity(samples: string, output: string): void {
  const shop = load(samples + "/linux-workbook.gnumeric");
  checkShop(shop, "Linux original", false);
  const editorText = shop.cellText(0, 5, 1);
  if (!shop.setCell(0, 5, 1, editorText)) throw new Error("Linux B6 edit failed");
  shop.evaluateChanged(0);
  checkShop(shop, "Linux after committing B6", false);
  if (!shop.setCell(0, 2, 2, "5")) throw new Error("Linux C3 edit failed");
  shop.evaluateChanged(0);
  if (!shop.formatRange(0, 1, 3, 3, 3, TwoDecimals)) {
    throw new Error("Linux D2:D4 format failed");
  }
  checkShop(shop, "Linux edited", true);
  const savedShop = reopen(shop, output + "/linux-edited.gnumeric");
  checkShop(savedShop, "Linux reopened", true);
  savedShop.free();

  const tool = load(samples + "/werkzeug-0.4.7-workbook.gnumeric");
  checkWerkzeug(tool, "Werkzeug original", false);
  if (!tool.setCell(0, 0, 0, "125")) throw new Error("Werkzeug A1 edit failed");
  tool.evaluateChanged(0);
  if (!tool.formatRange(0, 2, 0, 2, 0, Bold)) {
    throw new Error("Werkzeug A3 format failed");
  }
  checkWerkzeug(tool, "Werkzeug edited", true);
  const savedTool = reopen(tool, output + "/werkzeug-edited.gnumeric");
  checkWerkzeug(savedTool, "Werkzeug reopened", true);
  savedTool.free();
}
