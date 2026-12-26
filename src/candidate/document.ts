import type { Workbook } from "ziran/spreadsheet/workbook";
import type { EditorDocument } from "../state";
import { isDocumentPath } from "../paths";
import { documentNotices } from "./notices";

// Keep host I/O outside the engine. Each open gets its own notices and writer.
export function candidateDocument(
  book: Workbook,
  toast: (message: string) => void,
  confirm: (message: string) => boolean,
  write: (path: string, bytes: Uint8Array) => boolean
): EditorDocument {
  const notices = documentNotices(book);
  const document = book as unknown as EditorDocument;
  document.chartBounds = (sheet, index) => {
    const chart = book.chart(sheet, index);
    return chart && {
      leftPts: chart.left,
      topPts: chart.top,
      rightPts: chart.right,
      bottomPts: chart.bottom
    };
  };
  // Excel replacement needs explicit confirmation. Never prompt on a timer.
  document.canAutosave = isDocumentPath;
  document.save = (path) => {
    const excel = path.toLowerCase().endsWith(".xlsx");
    if (excel && book.importOmissions().length) return false;
    if (!notices.allowReplace(path, confirm)) return false;
    const bytes = book.fileBytes(path);
    return bytes !== null && write(path, bytes);
  };
  notices.onOpen(toast);
  return document;
}
