import { jsonParity } from "./json-parity";
import { cachedResults, legacyParity } from "./legacy-parity";
import { env, unlink } from "ziran/process/process";
import type { Workbook } from "ziran/gnumeric/workbook";
import { createWorkbook, openWorkbook } from "ziran/gnumeric/workbook";
import { createDocument } from "ziran/gnumeric/document";

function form(tag: string, nativeText: string, builtinText: string): string {
  return tag.charAt(0) === "n" ? nativeText : builtinText;
}

interface Book {
  setCell(sheet: number, row: number, column: number, text: string): boolean;
  cellText(sheet: number, row: number, column: number): string;
  editStructure(
    sheet: number,
    at: number,
    count: number,
    rows: boolean,
    insert: boolean
  ): boolean;
}

let checks = 0;
let failures = 0;

function expect(
  book: Book,
  label: string,
  sheet: number,
  row: number,
  column: number,
  wanted: string
): void {
  checks++;
  const actual = book.cellText(sheet, row, column);
  if (actual !== wanted) {
    failures++;
    print("FAIL " + label + "\n  got  " + actual + "\n  want " + wanted);
  }
}

function nativeBook(): Workbook {
  const book = createWorkbook();
  if (!book) throw new Error("createWorkbook failed");
  if (!book.renameSheet(0, "Übersicht")) throw new Error("rename failed");
  if (!book.addSheet("Kurse")) throw new Error("addSheet failed");
  return book;
}

function documentBook(): Book {
  const book = createDocument(
    [
      { name: "Übersicht", cells: {} },
      { name: "Kurse", cells: {} }
    ],
    {
      calculate: (names: unknown, cells: unknown) => {
        const list = cells as unknown[];
        const results: unknown[] = [];
        for (let index = 0; index < list.length; index++) {
          results.push(null);
        }
        return results;
      }
    }
  ) as unknown as Book;
  if (!book) throw new Error("createDocument failed");
  return book;
}

function deleteRowShiftsBelow(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "5");
  book.setCell(0, 4, 0, "=A1");
  book.setCell(0, 5, 0, "=$A$1");
  book.setCell(0, 9, 0, "=SUM(A1:A10)");
  if (!book.editStructure(0, 1, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " relative", 0, 3, 0, "=A1");
  expect(book, tag + " absolute", 0, 4, 0, "=$A$1");
  expect(book, tag + " range", 0, 8, 0, form(tag, "=sum(A1:A9)", "=SUM(A1:A9)"));
}

function deleteReferencedRow(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "5");
  book.setCell(0, 4, 0, "=A1");
  book.setCell(0, 1, 1, "=SUM(A1:A10)");
  if (!book.editStructure(0, 0, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " cell", 0, 3, 0, "=#REF!");
  expect(book, tag + " clipped range", 0, 0, 1, form(tag, "=sum(A1:A9)", "=SUM(A1:A9)"));
}

function deleteSumInputs(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 9, 1, "=SUM(A1:A2,$A$3,A7)");
  book.setCell(0, 9, 2, "=SUM(A3:A4)");
  book.setCell(0, 9, 3, "=SUM(A3*2,A7)");
  book.setCell(1, 0, 0, "=SUM(A3,'Übersicht'!A3)");
  book.setCell(0, 9, 4, "=SUM(MAX(A1,A2),SUM(A3),A4)");
  if (!book.editStructure(0, 2, 2, true, false))
    throw new Error(tag + " delete failed");
  expect(book, tag, 0, 7, 1, form(tag, "=sum(A1:A2,0,A5)", "=SUM(A1:A2,0,A5)"));
  expect(book, tag, 0, 7, 2, form(tag, "=sum(0)", "=SUM(0)"));
  expect(book, tag, 0, 7, 3, form(tag, "=sum(#REF!*2,A5)", "=SUM(#REF!*2,A5)"));
  expect(book, tag, 1, 0, 0, form(tag, "=sum(A3,0)", "=SUM(A3,0)"));
  expect(
    book,
    tag,
    0,
    7,
    4,
    form(tag, "=sum(max(A1,A2),sum(0),0)", "=SUM(MAX(A1,A2),SUM(0),0)")
  );
}

function deleteInputs(make: () => Book, tag: string): void {
  const book = make();
  const examples = [
    ["AVERAGE(A1,A2,A3,A4)", "average(A1,A2)", "AVERAGE(A1,A2)"],
    ["MIN(A2,A3,A4)", "min(A2)", "MIN(A2)"],
    ["MAX(A1,A2,A3)", "max(A1)", "MAX(A1)"],
    ["COUNT(A2,A3)", "count()", "COUNT()"],
    ["PRODUCT(A2,A4)", "product(A2)", "PRODUCT(A2)"],
    ["MEDIAN(A1,A2:A3,A4)", "median(A1,A2)", "MEDIAN(A1,A2)"],
    ["AVERAGE(A2,A3)", "average(#REF!)", "AVERAGE(#REF!)"],
    ["IF(A4,A2,A1)", "if(A2,#REF!,A1)", "IF(A2,#REF!,A1)"],
    ["A4/A2", "A2/#REF!", "A2/#REF!"],
    ["A4/-A2", "A2/-#REF!", "A2/-#REF!"],
    ["VLOOKUP(A4,B1:C5,2,0)", "vlookup(A2,B1:C3,2,0)", "VLOOKUP(A2,B1:C3,2,0)"],
    ["AVERAGE(A2,A3,A4,A2,A3)", "average(A2)", "AVERAGE(A2)"],
    ["ROUND(A4,2)", "round(A2,2)", "ROUND(A2,2)"],
    ["A4-A2+A1", "A2-0+A1", "A2-0+A1"],
    ['A2&A4', '""&A2', '""&A2'],
    ["IF(A4,MAX(A2,A4),A1)", "if(A2,max(A2),A1)", "IF(A2,MAX(A2),A1)"],
    ["SUMIF(A1:A5,1,B1:B5)", "sumif(A1:A3,1,B1:B3)", "SUMIF(A1:A3,1,B1:B3)"]
  ];
  for (let i = 0; i < examples.length; ++i) {
    book.setCell(0, 8, i + 1, "=" + examples[i][0]);
  }
  if (!book.editStructure(0, 1, 2, true, false)) throw new Error(tag + " delete failed");
  for (let i = 0; i < examples.length; ++i) {
    const example = examples[i];
    expect(book, tag + example[0], 0, 6, i + 1, "=" + form(tag, example[1], example[2]));
  }
}

function deleteRangeStart(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "=SUM(A5:A8)");
  if (!book.editStructure(0, 4, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " shrink", 0, 0, 0, form(tag, "=sum(A5:A7)", "=SUM(A5:A7)"));
}

function deleteRangeEnd(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "=SUM(A2:A5)");
  if (!book.editStructure(0, 4, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " shrink", 0, 0, 0, form(tag, "=sum(A2:A4)", "=SUM(A2:A4)"));
}

function deleteSeveralRows(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 9, 1, "=A10+A2");
  book.setCell(0, 9, 3, "=SUM(A1:A10)");
  book.setCell(0, 9, 5, "=$A$10");
  if (!book.editStructure(0, 1, 3, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " dead ref", 0, 6, 1, "=A7+0");
  expect(book, tag + " range", 0, 6, 3, form(tag, "=sum(A1:A7)", "=SUM(A1:A7)"));
  expect(book, tag + " absolute", 0, 6, 5, "=$A$7");
}

function deleteRowMixedMarkers(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 6, "=A5+$A$5+B$5+$B5");
  if (!book.editStructure(0, 1, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " mixed", 0, 0, 6, "=A4+$A$4+B$4+$B4");
}

function deleteRowCrossSheet(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 2, "='Kurse'!A5");
  book.setCell(1, 0, 0, "='Übersicht'!A5");
  book.setCell(1, 1, 0, "='Übersicht'!$A$5");
  if (!book.editStructure(0, 1, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " other sheet", 1, 0, 0, form(tag, "=Übersicht!A4", "='Übersicht'!A4"));
  expect(book, tag + " other absolute", 1, 1, 0, form(tag, "=Übersicht!$A$4", "='Übersicht'!$A$4"));
  expect(book, tag + " home untouched", 0, 0, 2, form(tag, "=Kurse!A5", "='Kurse'!A5"));
}

function insertRowShiftsDown(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "5");
  book.setCell(0, 4, 0, "=A1");
  book.setCell(0, 9, 0, "=A5");
  book.setCell(0, 0, 1, "=SUM(A1:A10)");
  if (!book.editStructure(0, 1, 1, true, true)) throw new Error(tag + " insert failed");
  expect(book, tag + " above stays", 0, 5, 0, "=A1");
  expect(book, tag + " shifted ref", 0, 10, 0, "=A6");
  expect(book, tag + " range grows", 0, 0, 1, form(tag, "=sum(A1:A11)", "=SUM(A1:A11)"));
}

function insertTwoRows(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 9, 0, "=A5");
  if (!book.editStructure(0, 1, 2, true, true)) throw new Error(tag + " insert failed");
  expect(book, tag + " two rows", 0, 11, 0, "=A7");
}

function deleteColumn(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "1");
  book.setCell(0, 0, 1, "2");
  book.setCell(0, 0, 2, "=A1+B1");
  book.setCell(0, 0, 4, "=B1+C1");
  book.setCell(0, 0, 5, "=SUM(A1:C1)");
  if (!book.editStructure(0, 1, 1, false, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " dead ref", 0, 0, 1, "=A1+0");
  expect(book, tag + " shifted and dead", 0, 0, 3, "=0+B1");
  expect(book, tag + " range", 0, 0, 4, form(tag, "=sum(A1:B1)", "=SUM(A1:B1)"));
}

function insertColumn(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 0, "1");
  book.setCell(0, 0, 1, "2");
  book.setCell(0, 0, 2, "=A1+B1");
  book.setCell(0, 0, 4, "=B1+C1");
  book.setCell(0, 0, 5, "=SUM(A1:C1)");
  if (!book.editStructure(0, 1, 1, false, true)) throw new Error(tag + " insert failed");
  expect(book, tag + " shifted ref", 0, 0, 3, "=A1+C1");
  expect(book, tag + " both shift", 0, 0, 5, "=C1+D1");
  expect(book, tag + " range", 0, 0, 6, form(tag, "=sum(A1:D1)", "=SUM(A1:D1)"));
}

function keepsStringLiterals(make: () => Book, tag: string): void {
  const book = make();
  book.setCell(0, 0, 3, '="Höhe"&A5');
  book.setCell(0, 0, 4, '="A5"&A5');
  if (!book.editStructure(0, 1, 1, true, false)) throw new Error(tag + " delete failed");
  expect(book, tag + " umlaut literal", 0, 0, 3, '="Höhe"&A4');
  expect(book, tag + " ref-shaped literal", 0, 0, 4, '="A5"&A4');
}

function roundTripKeepsFormulas(tag: string): void {
  const book = nativeBook();
  book.setCell(0, 0, 0, "5");
  book.setCell(0, 4, 0, "=A1");
  book.setCell(1, 0, 0, "='Übersicht'!A1");
  book.setCell(0, 0, 1, "=SUM(A1,A2,A4)");
  if (!book.editStructure(0, 1, 1, true, false)) throw new Error(tag + " delete failed");
  const path = (env("TMPDIR") || "/tmp") + "/workbook-tests-roundtrip.gnumeric";
  if (!book.save(path)) throw new Error(tag + " save failed");
  book.free();
  const back = openWorkbook(path);
  unlink(path);
  if (!back) throw new Error(tag + " reopen failed");
  expect(back, tag + " saved relative", 0, 3, 0, "=A1");
  expect(back, tag + " saved sum", 0, 0, 1, "=sum(A1,0,A3)");
  expect(back, tag + " saved cross-sheet", 1, 0, 0, "=Übersicht!A1");

  const before = back.snapshot();
  if (!before || !back.editStructure(0, 1, 1, true, false)) {
    throw new Error(tag + " delete after reopen failed");
  }
  expect(back, tag + " shifted after reopen", 0, 2, 0, "=A1");
  if (!back.restore(before)) throw new Error(tag + " undo failed");
  back.evaluate();
  expect(back, tag + " restored position", 0, 3, 0, "=A1");
  expect(back, tag + " restored sum", 0, 0, 1, "=sum(A1,0,A3)");
  expect(back, tag + " restored cross-sheet", 1, 0, 0, "=Übersicht!A1");
  back.free();
}

const cases: Array<[string, (make: () => Book, tag: string) => void]> = [
  ["delete row shifts", deleteRowShiftsBelow],
  ["delete referenced row", deleteReferencedRow],
  ["delete inputs", deleteInputs],
  ["delete sum inputs", deleteSumInputs],
  ["delete range start", deleteRangeStart],
  ["delete range end", deleteRangeEnd],
  ["delete several rows", deleteSeveralRows],
  ["delete row mixed markers", deleteRowMixedMarkers],
  ["delete row cross sheet", deleteRowCrossSheet],
  ["insert row shifts", insertRowShiftsDown],
  ["insert two rows", insertTwoRows],
  ["delete column", deleteColumn],
  ["insert column", insertColumn],
  ["keep string literals", keepsStringLiterals]
];

for (const [name, run] of cases) {
  run(nativeBook, "native  " + name);
  run(documentBook, "builtin " + name);
}
roundTripKeepsFormulas("native  round trip");

print("checks: " + checks + ", failures: " + failures);
if (failures > 0) {
  throw new Error(failures + " structure test(s) failed");
}

const samples = env("WORKBOOK_SAMPLES");
if (samples) {
  const output = env("TMPDIR");
  if (!output) throw new Error("Set TMPDIR to a private output directory");
  legacyParity(samples, output, false);
  legacyParity(samples, output, true);
  jsonParity(samples);
  cachedResults("../../../ziran/modules/spreadsheet/tests/cases/kept.xlsx", output);
  print("Legacy workbook round trips passed");
}
