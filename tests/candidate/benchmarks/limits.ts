import { print } from "ziran";
import { decodeHex } from "ziran/bytes/hex";
import { openWorkbook } from "ziran/spreadsheet/workbook";
import { cases } from "../build/limits-inputs";

let opened = 0, refused = 0;
for (const sample of cases) {
  const data = decodeHex(sample.parts.join(""));
  if (!data) throw new Error("Invalid test bytes");
  print(sample.name);
  let book;
  try {
    book = openWorkbook(data, sample.name);
  } catch (error) {
    if (sample.name === "rule-with-areas.xlsx") throw error;
    const reason = String(error);
    if (!reason.includes("nested too deeply") && !reason.includes("An entity") &&
        !reason.includes("The file") && !reason.includes("The document") &&
        !reason.includes("The workbook") && !reason.includes("Text stands outside the document") &&
        !reason.includes("There is not enough memory")) throw error;
    print("Refused " + sample.name + " " + reason);
    refused++;
    continue;
  }
  if (!book || book.sheetCount() < 1) throw new Error("Invalid result for " + sample.name);
  book.free();
  opened++;
}
if (!opened || !refused || opened + refused !== cases.length) throw new Error("Incomplete corpus");
print(JSON.stringify({ opened, refused }));
print("end");
