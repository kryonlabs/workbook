import { print } from "ziran";
import { openWorkbook } from "ziran/spreadsheet/workbook";
import { large, over } from "../build/large-inputs";

// Force the formula allocation guard before opening a valid file in the same VM.
let refused = false;
try {
  const unexpected = openWorkbook(over, "over.ods");
  unexpected.free();
} catch (error) {
  print(String(error));
  refused = String(error).includes("too large");
}
if (!refused) throw new Error("Expected the ODS formula expansion limit");
const start = Date.now();
const book = openWorkbook(large, "large.ods");
const opened = Date.now();
if (book.cellCount() !== 100000 || book.cellValue(0, 24999, 3) !== 1 ||
    !book.setCell(0, 0, 4, "=SUM(A1:D25000)") || book.cellValue(0, 0, 4) !== 100000 ||
    !book.setCell(0, 24999, 3, "7") || book.cellValue(0, 0, 4) !== 100006) {
  throw new Error("Large sheet edit or sum failed");
}
const edited = Date.now();
const saved = book.fileBytes("large.ods");
if (!saved) throw new Error("Large sheet encode");
book.free();
const encoded = Date.now();
const back = openWorkbook(saved, "large.ods");
if (back.cellValue(0, 0, 4) !== 100006 || back.cellText(0, 0, 4) !== "=SUM(A1:D25000)") {
  throw new Error("Large sheet reopen");
}
back.free();
print(JSON.stringify({ cells: 100000, bytes: saved.length, openMs: opened - start,
  editMs: edited - opened, saveMs: encoded - edited, reopenMs: Date.now() - encoded }));
print("end");
