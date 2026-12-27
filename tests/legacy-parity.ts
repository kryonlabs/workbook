import { openWorkbook } from "ziran/gnumeric/workbook";
import type { Workbook as NativeBook } from "ziran/gnumeric/workbook";
import { openWorkbook as openBytes, type Workbook as PortableBook } from "ziran/spreadsheet/workbook";
import { atomicWrite, readRegular } from "ziran/process/process";

type Workbook = NativeBook | PortableBook;

const TwoDecimals = 521;
const Bold = 500;

function equal(label: string, actual: string, expected: string): void {
  if (actual !== expected) {
    throw new Error(label + " expected " + expected + ", got " + actual);
  }
}

function load(path: string, portable: boolean): Workbook {
  if (portable) {
    const bytes = readRegular(path, 1024 * 1024);
    if (!bytes) throw new Error("Cannot read " + path);
    return openBytes(bytes, path);
  }
  const book = openWorkbook(path);
  if (!book) throw new Error("Cannot open " + path);
  return book;
}

function save(book: Workbook, path: string): void {
  if ("fileBytes" in book) {
    const bytes = book.fileBytes(path);
    if (!bytes) throw new Error("Cannot encode " + path);
    atomicWrite(path, bytes);
  } else if (!book.save(path)) {
    throw new Error("Cannot save " + path);
  }
  book.free();
}

// Reopen in the original engine, then edit in the other engine and bring
// that save back. Both readers must see the same formulas and formatting.
function exchange(
  book: Workbook,
  path: string,
  portable: boolean,
  expected: string,
  check: (book: Workbook, stage: string, edited: boolean) => void
): void {
  save(book, path);
  const original = load(path, portable);
  check(original, "same engine reopen", true);
  original.free();

  const other = load(path, !portable);
  check(other, "other engine reopen", true);
  if (!other.setCell(0, 7, 0, "=A2&A3")) throw new Error("A8 edit failed");
  other.evaluateChanged(0);
  equal("A8 after edit", other.cellDisplay(0, 7, 0), expected);
  save(other, path);
  const back = load(path, portable);
  check(back, "return to original engine", true);
  equal("A8 formula", back.cellText(0, 7, 0), "=A2&A3");
  equal("A8 value", back.cellDisplay(0, 7, 0), expected);
  back.free();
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

export function legacyParity(samples: string, output: string, portable: boolean): void {
  const shop = load(samples + "/linux-workbook.gnumeric", portable);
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
  exchange(shop, output + "/linux-edited.gnumeric", portable, "BreadMilk", checkShop);

  const tool = load(samples + "/werkzeug-0.4.7-workbook.gnumeric", portable);
  checkWerkzeug(tool, "Werkzeug original", false);
  if (!tool.setCell(0, 0, 0, "125")) throw new Error("Werkzeug A1 edit failed");
  tool.evaluateChanged(0);
  if (!tool.formatRange(0, 2, 0, 2, 0, Bold)) {
    throw new Error("Werkzeug A3 format failed");
  }
  checkWerkzeug(tool, "Werkzeug edited", true);
  exchange(tool, output + "/werkzeug-edited.gnumeric", portable, "250hello", checkWerkzeug);
}

// The JSON samples contain formulas but no serialized results. Use an XLSX
// fixture with an unknown formula to distinguish a saved result from a fresh calculation.
export function cachedResults(path: string, output: string): void {
  let book = load(path, true);
  equal("saved B2", book.cellDisplay(0, 1, 1), "77");
  equal("saved dependent C2", book.cellDisplay(0, 1, 2), "154");
  if (!book.setCell(0, 8, 5, "1")) throw new Error("F9 edit failed");
  book.evaluateChanged(0);
  equal("unrelated edit", book.cellDisplay(0, 1, 1), "77");
  const saved = output + "/cached.gnumeric";
  save(book, saved);
  book = load(saved, true);
  equal("saved cache after reopen", book.cellDisplay(0, 1, 1), "77");
  equal("saved dependent after reopen", book.cellDisplay(0, 1, 2), "154");
  equal("saved unrelated edit", book.cellText(0, 8, 5), "1");
  if (!book.setCell(0, 0, 0, "13")) throw new Error("A1 edit failed");
  book.evaluateChanged(0);
  equal("invalidated B2", book.cellDisplay(0, 1, 1), "#NAME?");
  equal("dependent C2", book.cellDisplay(0, 1, 2), "#NAME?");
  const formulas = [
    '=TEXT(_xlfn.NORM.DIST(A12,0,1,TRUE),"0.00000000")',
    '=TEXT(_xlfn.T.TEST(A12:A14,B12:B14,2,1),"0.00000000")',
    "=_xlfn.NORM.DIST(A12,0,0,TRUE)",
    "=_xlfn.T.TEST(A12:A14,B12:B13,2,1)",
    '=_xlfn.REGEXTEST("abc42","[0-9]+")',
    '=_xlfn.REGEXEXTRACT("abc42","[0-9]+")',
    '=_xlfn.REGEXREPLACE("abc42","[0-9]+","!")',
    "=_xlfn.LET(x,B14,x+1)",
    "=SUM(_xlfn._xlws.FILTER(B12:B14,B12:B14>2))",
    "=_xlfn.AGGREGATE(9,4,B12:B14)",
    "=LET(x,1/0,x+1)",
    "=FILTER(B12:B14,B12:B14>10)",
    "=AGGREGATE(14,6,B12:B14,4)"
  ];
  const expected = ["0.84134475", "0.15672596", "#NUM!", "#N/A", "TRUE", "42", "abc!",
                    "9", "12", "14", "#DIV/0!", "#CALC!", "#NUM!"];
  for (let row = 0; row < 3; row++) {
    if (!book.setCell(0, 11 + row, 0, String(row + 1)) ||
        !book.setCell(0, 11 + row, 1, ["2", "4", "8"][row])) throw new Error("Sample edit failed");
  }
  for (let i = 0; i < formulas.length; i++) {
    if (!book.setCell(0, 9, i, formulas[i])) throw new Error(formulas[i]);
  }
  if (!book.setCell(0, 8, 1, "=NO_SUCH_FUNCTION(A1)")) throw new Error("Formula edit failed");
  book.evaluateChanged(0);
  save(book, saved);
  book = load(saved, true);
  for (let i = 0; i < formulas.length; i++) {
    equal(formulas[i], book.cellDisplay(0, 9, i), expected[i]);
  }
  if (!book.setCell(0, 13, 1, "6")) throw new Error("B14 edit failed");
  book.evaluateChanged(0);
  equal("recalculated paired test", book.cellDisplay(0, 9, 1), "0.07417990");
  save(book, saved);
  book = load(saved, true);
  equal("reopened paired test", book.cellDisplay(0, 9, 1), "0.07417990");
  equal("reopened LET", book.cellDisplay(0, 9, 7), "7");
  equal("reopened FILTER sum", book.cellDisplay(0, 9, 8), "10");
  equal("reopened AGGREGATE", book.cellDisplay(0, 9, 9), "12");
  equal("reopened invalidated cache", book.cellDisplay(0, 1, 1), "#NAME?");
  equal("reopened invalidated dependent", book.cellDisplay(0, 1, 2), "#NAME?");
  equal("unknown function", book.cellDisplay(0, 8, 1), "#NAME?");
  book.free();
}
