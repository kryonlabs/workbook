import { checkDialogs } from "./dialogs";
import { transferHost } from "../../src/candidate/transfer";
import { exchangeGnumeric, exchangePivot } from "./exchange";
// Isolated device acceptance. Only the private test library and synthetic cells
// are used. The second process must read the bytes the first process committed.
import { print } from "ziran";
import { fileLibrary } from "ziran/files/workspace";
import { createWorkbook, openWorkbook } from "ziran/spreadsheet/workbook";
import { candidateDocument } from "../../src/candidate/document";
import { adoptDocument, saveDocument } from "../../src/document";
import { beginEdit, commitEdit, endEdit } from "../../src/editing";
import { selectCell } from "../../src/selection";
import { createState } from "../../src/state";
import { WorkbookView } from "../../src/views/WorkbookView";
import "ziran/ui/popover.css";
import "../../src/workbook.css";

const path = "acceptance.xlsx";
const files = fileLibrary("workbook-candidate-test");
const limit = 65536;
function read(name: string) {
  const file = files.open(name, limit);
  try {
    const bytes = file.read(0, limit);
    if (bytes.length !== file.size()) throw new Error("Short workbook read");
    return bytes;
  } finally {
    file.close();
  }
}
function write(name: string, bytes: Uint8Array): boolean {
  if (name !== path || bytes.length > limit || files.list().length) return false;
  const file = files.create(path, limit);
  try {
    const data: number[] = [];
    for (let i = 0; i < bytes.length; i++) data.push(bytes[i]);
    file.write(data);
    file.finish();
    return true;
  } catch (error) {
    file.abort();
    throw error;
  }
}
const wb = createState({ hasText: () => false, read: () => "", write: () => false });
const fail = (message: string) => { throw new Error(message); };
const fresh = files.list().length === 0;
if (fresh) {
  const book = createWorkbook()!;
  book.setCell(0, 0, 0, "1");
  book.setCell(0, 1, 0, "=A1*2");
  book.setCell(0, 0, 1, "'=literal");
  book.addSheet("Totals");
  book.setCell(1, 0, 0, "=Sheet1!A2");
  adoptDocument(wb, candidateDocument(book, fail, () => true, write), path, false);
  selectCell(wb, 0, 0);
  beginEdit(wb);
  wb.edit.text = "321";
  commitEdit(wb);
  endEdit(wb);
  if (!saveDocument(wb, true)) throw new Error("Candidate write failed");
  adoptDocument(wb, null, "", false);
  book.free();
}
function store(name: string, bytes: number[]) {
  if (files.list().some(file => file.name === name)) throw new Error("Existing private file");
  const file = files.create(name, limit);
  try {
    file.write(bytes);
    file.finish();
  } catch (error) {
    file.abort();
    throw error;
  }
}
exchangeGnumeric(fresh, store, read, files.list().some(file => file.name === "test-gnumeric"));
exchangePivot(fresh, store, read);
print("Four Gnumeric files and pivot verified");
const saved = openWorkbook(read(path), path);
if (saved.cellText(0, 1, 0) !== "=A1*2" || saved.cellValue(0, 1, 0) !== 642 ||
    saved.cellValue(0, 0, 1) !== "=literal" || saved.cellValue(1, 0, 0) !== 642) {
  throw new Error("Candidate restart lost cells");
}
const host = transferHost(wb, saved, path);
if (!fresh && files.list().some(file => file.name === "test-dialogs")) checkDialogs(wb, host);
print(fresh ? "Workbook XLSX saved 642" : "Workbook XLSX restarted 642");
export default (
  <window title="Workbook acceptance" w={960} h={640}>
    {WorkbookView({ wb, host })}
  </window>
);
