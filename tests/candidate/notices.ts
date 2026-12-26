import { print } from "ziran";
import { documentNotices } from "../../src/candidate/notices";
import { createWorkbook } from "ziran/spreadsheet/workbook";

export function noticeChecks(): void {
  const book = createWorkbook();
  if (!book) throw new Error("Notice setup failed");
  const messages: string[] = [];
  const toast = (text: string) => {
    messages.push(text);
  };
  documentNotices(book).onOpen(toast);
  book.setCell(0, 0, 0, "=SYNTHETICMISSING(1)");
  const notices = documentNotices(book);
  notices.onOpen(toast);
  notices.onOpen(toast);
  if (messages.length !== 1 || !messages[0].includes("SYNTHETICMISSING")) {
    throw new Error("Expected one unsupported function notice");
  }
  const deny = (text: string) => {
    messages.push(text);
    return false;
  };
  if (
    !notices.allowReplace("result.ods", deny) ||
    notices.allowReplace("original.XLSX", deny)
  ) {
    throw new Error("Unexpected replacement decision");
  }
  book.free();
  const imported = documentNotices({
    unsupportedFunctions: () => [],
    importOmissions: () => ["filterCriteria", "linkedPicture", "pivotTable"]
  });
  if (
    !imported.allowReplace(
      "book.xlsx",
      (text) =>
        text.includes("filter conditions") &&
        text.includes("linked pictures") &&
        text.includes("pivot table features")
    )
  ) {
    throw new Error("Missing Excel import warning");
  }
  print("Document notice and replacement checks passed");
}
