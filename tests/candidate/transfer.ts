import { workspace } from "ziran/files/workspace";
import { createWorkbook } from "ziran/spreadsheet/workbook";
import { encodeUtf8 } from "ziran/text/utf8";
import { readTransfer, stageTransfer } from "../../src/candidate/transfer";
import { printableSheet } from "../../src/printing";
import { createState } from "../../src/state";
import { candidateDocument } from "../../src/candidate/document";
import { adoptDocument } from "../../src/document";
import { browser } from "./build/fixtures";
import { print } from "ziran";

const folder = workspace("workbook-test-io");
function incoming(bytes: number[]) {
  const file = folder.create("incoming", 200000);
  for (let i = 0; i < bytes.length; i += 65536) file.write(bytes.slice(i, i + 65536));
  file.finish();
}
incoming(encodeUtf8(browser));
const book = readTransfer(folder, "example.json");
book.setCell(0, 1, 2, "4");
if (book.cellValue(1, 0, 0) !== 45.5) throw new Error("JSON transfer lost formulas");
stageTransfer(folder, book, "example.json");
book.free();
const large = createWorkbook()!;
for (let row = 0; row < 180; row++) large.setCell(0, row, 0, "Käse".repeat(80));
large.setCell(0, 1, 1, "hidden");
large.setCell(0, 2, 2, "=1+2");
large.setRowsHidden(0, 1, 1, true);
large.setColumnsHidden(0, 1, 1, true);
const wb = createState({ read: () => "", write: () => false, hasText: () => false });
adoptDocument(
  wb,
  candidateDocument(
    large,
    () => {},
    () => false,
    () => false
  ),
  "large.gnumeric",
  false
);
const table = printableSheet(wb);
if (
  !table ||
  table.lines.length !== 179 ||
  table.lines[1].length !== 2 ||
  table.lines[1][1] !== "3"
)
  throw new Error("Print selection");
stageTransfer(folder, large, "large.gnumeric");
const output = folder.open("outgoing", 200000);
const bytes: number[] = [];
while (bytes.length < output.size()) {
  const chunk = output.read(bytes.length, 65536);
  if (!chunk.length) throw new Error("Incomplete export");
  for (const b of chunk) bytes.push(b);
}
output.close();
incoming(bytes);
const reopened = readTransfer(folder, "large.gnumeric");
if (
  reopened.cellText(0, 179, 0) !== large.cellText(0, 179, 0) ||
  reopened.cellValue(0, 2, 2) !== 3
)
  throw new Error("Export lost data");
reopened.free();
large.free();
incoming(encodeUtf8("abc,".repeat(8) + "test\n" + "data,".repeat(8) + "row\n"));
const csv = readTransfer(folder, "short.csv");
csv.addSheet("More");
let blocked = false;
try {
  stageTransfer(folder, csv, "short.csv");
} catch {
  blocked = true;
}
if (!blocked) throw new Error("Lossy CSV accepted");
csv.free();
folder.close();
print("Workspace import, export, refusal and visible print cells passed");
