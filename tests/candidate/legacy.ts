import { openLegacyJson, legacyJson } from "../../src/candidate/legacy";
import { openWorkbook } from "ziran/spreadsheet/workbook";
import { print } from "ziran";
import { encodeUtf8 } from "ziran/text/utf8";
import { pivot } from "./build/fixtures";

function check(condition: boolean, label: string) {
  if (!condition) throw new Error(label);
}
const sheets = [
  {
    name: "T & <U>",
    visible: true,
    cells: {
      "0": {
        row: 0,
        column: 0,
        text: "2.50",
        style: {
          format: 522,
          digits: 3,
          italic: true,
          fontName: "Noto Sans",
          fontSize: 10
        }
      },
      "1": { row: 0, column: 1, text: "'=A1" },
      "16385": { row: 1, column: 1, text: "", style: { format: 522, digits: 2 } },
      "32769": { row: 2, column: 1, text: "=Totals!A1" }
    },
    hidden: { "4": true },
    hiddenColumns: { "5": true },
    widths: { "2": 99 },
    heights: { "1": 21 },
    merges: [{ startRow: 3, startCol: 1, endRow: 3, endCol: 2 }]
  },
  {
    name: "Totals",
    visible: true,
    hidden: {},
    cells: { "0": { row: 0, column: 0, text: "='T & <U>'!A1*2" } }
  }
];
for (const data of [sheets, { name: "test.gnumeric", sheets }]) {
  const book = openLegacyJson(JSON.stringify(data));
  check(
    book.cellValue(0, 2, 1) === 5 && book.cellValue(0, 0, 1) === "=A1",
    "references and literal"
  );
  check(
    book.cellStyle(0, 0, 0)?.italic === true && book.cellDisplay(0, 0, 0) === "$2.500",
    "custom precision"
  );
  check(book.cellStyle(0, 1, 1)?.format === "$#,##0.00", "styled blank");
  check(
    book.rowHidden(0, 4) && book.colHidden(0, 5) && book.colWidth(0, 2) === 132,
    "hidden and sizes"
  );
  check(book.cellMerge(0, 3, 1)?.endCol === 2, "merge");
  check(
    book.setCell(0, 0, 0, "4") && book.setCell(1, 1000000, 16383, "=A1+1"),
    "sparse edits"
  );
  const json = legacyJson(book);
  check(json.startsWith(Array.isArray(data) ? "[" : "{"), "envelope");
  const next = openLegacyJson(json);
  check(
    next.cellValue(1, 1000000, 16383) === 9 && next.cellValue(0, 2, 1) === 8,
    "reopen"
  );
  check(next.cellStyle(0, 1, 1)?.format === "$#,##0.00", "reopen blank");
  const file = next.fileBytes("converted.gnumeric")!;
  const converted = openWorkbook(file, "converted.gnumeric");
  check(
    converted.cellValue(0, 0, 1) === "=A1" && converted.cellValue(0, 2, 1) === 8,
    "file conversion"
  );
  converted.free();
  next.free();
  book.free();
}
for (const damage of [
  { cells: { "1": { row: 0, column: 0, text: "1" } } },
  { cells: { "0": null } },
  { cells: { "-1": { row: 0, column: -1, text: "1" } } },
  { cells: {}, heights: { "01": 3 } },
  { cells: {}, hidden: { "2": "false" } },
  { cells: {}, merges: [{ startRow: 2, endRow: 1, startCol: 0, endCol: 1 }] }
]) {
  let refused = false;
  try {
    openLegacyJson(JSON.stringify([{ name: "Broken", ...damage }])).free();
  } catch {
    refused = true;
  }
  check(refused, "malformed legacy data accepted");
}
// Legacy sheets have no storage for these live relationships. Displayed
// values alone would look plausible until the next edit.
function rejectLoss(bytes: number[] | Uint8Array, name: string) {
  const book = openWorkbook(bytes, name);
  let refused = false;
  try {
    legacyJson(book);
  } catch {
    refused = true;
  }
  check(refused, "lossy JSON conversion accepted for " + name);
  book.free();
}
rejectLoss(pivot, "report.xlsx");
for (const [name, names, attrs] of [
  ["array", "", ' Rows="2" Cols="1"'],
  [
    "names",
    "<Names><Name><name>Amount</name><value>1</value><position>A1</position></Name></Names>",
    ""
  ]
]) {
  const xml =
    `<Workbook xmlns="http://www.gnumeric.org/v10.dtd">${names}` +
    `<Sheets><Sheet><Name>S</Name><Cells><Cell Row="0" Col="0"${attrs}>=1+2</Cell>` +
    "</Cells></Sheet></Sheets></Workbook>";
  rejectLoss(encodeUtf8(xml), name + ".gnumeric");
}
print("Legacy JSON sparse conversion and loss prevention passed");

import { exchangeGnumeric, exchangePivot } from "./exchange";
const files: Record<string, number[]> = {};
exchangeGnumeric(
  true,
  (name, bytes) => {
    files[name] = bytes;
  },
  (name) => files[name]
);
print("Four Gnumeric references passed");
exchangePivot(
  true,
  (name, bytes) => {
    files[name] = bytes;
  },
  (name) => files[name]
);
print("Confirmed pivot export passed");
