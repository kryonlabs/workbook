// Offline conversion of the four synthetic fixtures. Never search a user's library.
import { atomicWrite, env, readRegular } from "ziran/process/process";
import { decodeUtf8 } from "ziran/text/utf8";
import { openWorkbook } from "ziran/spreadsheet/workbook";
import { openLegacyJson } from "../src/candidate/legacy";
import { print } from "ziran";

const folder = env("WORKBOOK_SAMPLES");
const output = env("WORKBOOK_OUTPUT");
if (!folder || !output) throw new Error("Set WORKBOOK_SAMPLES and WORKBOOK_OUTPUT");
for (const [source, name] of [
  ["android-workbook.json", "android.gnumeric"],
  ["browser-localstorage.json", "browser.gnumeric"],
  ["werkzeug-0.4.7-workbook.gnumeric", "werkzeug.gnumeric"],
  ["linux-workbook.gnumeric", "linux.gnumeric"]
]) {
  const data = readRegular(folder + "/" + source, 65536);
  if (!data) throw new Error(source);
  const book = source.endsWith(".json")
    ? openLegacyJson(decodeUtf8(Array.from(data))!)
    : openWorkbook(data, source);
  const bytes = book.fileBytes(name);
  if (!bytes) throw new Error("Cannot convert " + name);
  const reopened = openWorkbook(bytes, name);
  if (reopened.sheetCount() !== book.sheetCount()) throw new Error(name);
  for (let i = 0; i < book.sheetCount(); i++) {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 4; c++) {
        if (reopened.cellText(i, r, c) !== book.cellText(i, r, c) ||
            reopened.cellDisplay(i, r, c) !== book.cellDisplay(i, r, c))
          throw new Error("Changed cell in " + name + " at " + r + "," + c);
      }
    }
  }
  reopened.free();
  book.free();
  atomicWrite(output + "/" + name, bytes);
  print(name);
}
