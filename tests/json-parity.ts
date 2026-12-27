// Read both historical draft shapes, then save through the production editor.
import { openLegacyJson } from "../src/candidate/legacy";
import { candidateDocument } from "../src/candidate/document";
import { openWorkbook, createWorkbook } from "ziran/spreadsheet/workbook";
import { adoptDocument, saveDocument } from "../src/document";
import { beginEdit } from "../src/editing";
import { selectCell } from "../src/selection";
import { createState } from "../src/state";

function check(ok: boolean, message: string) {
  if (!ok) throw new Error(message);
}

export function jsonParity(): void {
  const sheets = [
    { name: "Sales", visible: true, hidden: { 2: true }, cells: {
      0: { row: 0, column: 0, text: "14" },
      1: { row: 0, column: 1, text: "=A1*2" },
      2: { row: 0, column: 2, text: "'=Käse" },
      16385: { row: 1, column: 1, text: "", style: { format: 522, digits: 2, fontSize: 10, fontName: "Noto Sans" } }
    } },
    { name: "Summary", visible: true, tabColor: { hasBg: true, bgRgba: 862362111 },
      cells: { 0: { row: 0, column: 0, text: "=Sales!B1" } } }
  ];
  const path = "Workbook.gnumeric";
  for (const raw of [JSON.stringify(sheets), JSON.stringify({ name: path, sheets })]) {
    const book = openLegacyJson(raw);
    check(book.cellValue(1, 0, 0) === 28, "legacy reference");
    const wb = createState({ hasText: () => false, read: () => "", write: () => false });
    let saved: Uint8Array | null = null;
    const doc = candidateDocument(book, message => { throw new Error(message); }, () => false,
      (name, bytes) => { saved = bytes; return name === path; });
    adoptDocument(wb, doc, path, false);
    selectCell(wb, 0, 0);
    beginEdit(wb);
    wb.edit.text = "32";
    if (!saveDocument(wb, true) || !saved) throw new Error("pending edit save");
    adoptDocument(wb, null, "", false);
    book.free();
    const back = openWorkbook(saved, path);
    check(back.cellValue(1, 0, 0) === 64 && back.cellText(0, 0, 1) === "=A1*2", "edited formulas");
    check(back.cellValue(0, 0, 2) === "=Käse", "literal equals");
    check(back.rowHidden(0, 2) && back.sheetTabColor(1)?.bgRgba === 862362111, "sheet metadata");
    check(back.cellStyle(0, 1, 1)?.format === "$#,##0.00", "styled blank");
    back.free();
  }
  literalReferences();
}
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
