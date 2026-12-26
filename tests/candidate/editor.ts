import type { Workbook } from "ziran/spreadsheet/workbook";
import { candidateDocument } from "../../src/candidate/document";
import { adoptDocument, saveDocument } from "../../src/document";
import { beginEdit, commitEdit, endEdit } from "../../src/editing";
import { clearHistory } from "../../src/history";
import { selectCell, selectColumns, selectRows } from "../../src/selection";
import { createState } from "../../src/state";
import { editLines } from "../../src/structure";
import { undo, redo } from "../../src/undo";
import type { Book } from "../structure-cases";

// Exercise the actual editor commands without attaching production file services.
export function editor(book: Workbook) {
  const wb = createState({ hasText: () => false, read: () => "", write: () => false });
  let saved: Uint8Array | null = null;
  const messages: string[] = [];
  const document = candidateDocument(book, text => messages.push(text), text => {
    messages.push(text);
    return false;
  }, (path, bytes) => {
    if (path !== wb.path) throw new Error("Wrong save path");
    saved = bytes;
    return true;
  });
  adoptDocument(wb, document, "", false);
  const commands: Book = {
    setCell(sheet, row, column, text) {
      wb.view.sheet = sheet;
      selectCell(wb, row, column);
      beginEdit(wb);
      wb.edit.text = text;
      commitEdit(wb);
      endEdit(wb);
      return book.cellText(sheet, row, column) === text;
    },
    cellText: (sheet, row, column) => book.cellText(sheet, row, column),
    editStructure(sheet, at, count, rows, insert) {
      wb.view.sheet = sheet;
      if (rows) {
        selectRows(wb, at);
        wb.selection.endRow = at + count - 1;
      } else {
        selectColumns(wb, at);
        wb.selection.endColumn = at + count - 1;
      }
      const revision = wb.revision;
      editLines(wb, rows ? "rows" : "columns", insert ? "before" : "delete");
      return wb.revision === revision + 1 && wb.saving.dirty;
    }
  };
  return {
    commands,
    save(name: string): Uint8Array | null {
      wb.path = "original.XLSX";
      const count = messages.length;
      if (saveDocument(wb, true) || !wb.saving.dirty || saved !== null ||
          messages.length !== count + 1 || !messages[count].includes("Replace")) {
        throw new Error("Canceled Excel save changed the document or skipped confirmation");
      }
      wb.path = name;
      if (!saveDocument(wb, true) || wb.saving.dirty || wb.saving.count !== 1) {
        throw new Error("Editor save failed: " + wb.status);
      }
      return saved;
    },
    undo: () => undo(wb),
    redo: () => redo(wb),
    close: () => clearHistory(wb)
  };
}
