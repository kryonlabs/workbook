import { createWorkbook } from "ziran/spreadsheet/workbook";
import { sortSelection } from "../../src/actions";
import { copyCells, pasteCells } from "../../src/clipboard";
import { adoptDocument } from "../../src/document";
import { selectCell } from "../../src/selection";
import { createState } from "../../src/state";
import { candidateDocument } from "../../src/candidate/document";

export function rangeChecks() {
  const book = createWorkbook()!;
  let text = "";
  let retained = 0;
  const wb = createState({
    hasText: () => !!text,
    read: () => text,
    write: (value) => {
      text = value;
      return true;
    }
  });
  const doc = candidateDocument(
    book,
    (message) => {
      throw new Error(message);
    },
    () => false,
    () => false
  );
  const copy = book.copyRange;
  doc.copyRange = (sheet, r0, c0, r1, c1) => {
    const range = copy(sheet, r0, c0, r1, c1);
    if (!range) return null;
    const release = range.release;
    retained++;
    range.release = () => {
      retained--;
      release();
    };
    return range;
  };
  adoptDocument(wb, doc, "example.gnumeric", false);
  for (let r = 0; r < 3; r++) {
    book.setCell(0, r, 0, String(3 - r));
    book.setCell(0, r, 1, "=A" + (r + 1) + "*2");
  }
  selectCell(wb, 0, 1);
  if (!copyCells(wb) || !copyCells(wb)) throw new Error("Range copy");
  selectCell(wb, 0, 0);
  wb.selection.endRow = 2;
  wb.selection.endColumn = 1;
  sortSelection(wb, false);
  if (retained !== 1 || book.cellValue(0, 0, 1) !== 2 || book.cellValue(0, 2, 1) !== 6)
    throw new Error("Sort lost ranges or formulas");
  selectCell(wb, 1, 2);
  pasteCells(wb);
  if (book.cellText(0, 1, 2) !== "=B2*2") throw new Error("Copy invalidated by sort");
  adoptDocument(wb, null, "", false);
  if (Number(retained) !== 0) throw new Error("Leaked copied range");
  book.free();
}
