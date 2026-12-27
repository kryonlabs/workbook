import { clearHistory, keepUndo } from "../src/history";
import { createState } from "../src/state";
import type { EditorDocument, EditorSnapshot } from "../src/state";
import { editLines, formatSelection, setRowsHidden } from "../src/structure";
import { createWorkbook } from "ziran/spreadsheet/workbook";

const wb = createState({ read: () => "", write: () => false, hasText: () => false });
let released = 0;
let reads = 0;
function snapshot(count: number): EditorSnapshot {
  let live = true;
  return {
    cells: () => {
      if (!live) throw new Error("read after release");
      reads += 1;
      return count;
    },
    uri: () => "",
    release: () => {
      if (!live) throw new Error("double release");
      live = false;
      released += 1;
    }
  };
}

for (let i = 0; i < 110; i += 1) {
  wb.selection.row = i;
  keepUndo(wb, snapshot(1));
}
if (
  reads !== 110 ||
  released !== 10 ||
  wb.undo.length !== 100 ||
  wb.undo[0].selection.row !== 10
) {
  throw new Error("undo step limit or repeated native cell count");
}
wb.redo.push({ snapshot: snapshot(1), cells: 1, selection: wb.selection });
wb.book = {
  snapshot: () => snapshot(1),
  editStructure: () => false,
  setRowsHidden: () => false,
  formatRange: () => false
} as unknown as EditorDocument;
for (let i = 0; i < 130; i += 1) editLines(wb, "rows", "delete");
setRowsHidden(wb, 0, 1, true);
formatSelection(wb, -1);
if (released !== 142 || wb.undo.length !== 100 || wb.redo.length !== 1) {
  throw new Error("failed changes leaked snapshots or displaced history");
}
keepUndo(wb, snapshot(1999998));
if (wb.undo.length !== 3 || wb.redo.length !== 0 || wb.undo[0].selection.row !== 108) {
  throw new Error("cell budget boundary");
}
keepUndo(wb, snapshot(2000001));
if (wb.undo.length !== 1 || released !== 244) throw new Error("oversize document");
clearHistory(wb);
if (released !== 245) throw new Error("history cleanup");

const book = createWorkbook();
if (!book || !book.setCell(0, 0, 0, "17")) throw new Error("native document");
const before = book.snapshot();
const range = book.copyRange(0, 0, 0, 0, 0);
if (!before || !range || !book.restore(before)) throw new Error("native snapshot");
keepUndo(wb, before);
clearHistory(wb);
range.release();
function releasedHandle(read: () => unknown): void {
  try {
    read();
  } catch {
    return;
  }
  throw new Error("released handle still active");
}
releasedHandle(() => before.cells());
releasedHandle(() => range.rows());
releasedHandle(() => book.restore(before));
releasedHandle(() => book.pasteRange(0, 1, 0, range));
book.free();
console.log("history limits, failed changes and native release passed");
