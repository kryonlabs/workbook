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
    !notices.allowReplace("result.ods", deny, toast) ||
    notices.allowReplace("original.XLSX", deny, toast)
  ) {
    throw new Error("Unexpected replacement decision");
  }
  book.free();
  const imported = documentNotices({
    unsupportedFunctions: () => [],
    importOmissions: () => ["filterCriteria", "linkedPicture", "pivotTable"]
  });
  const warnings: string[] = [];
  const confirm = () => { throw new Error("Offered unsafe Excel replacement"); };
  if (imported.allowReplace("book.xlsx", confirm, text => warnings.push(text)) ||
      warnings.length !== 1 || !warnings[0].includes("filter conditions") ||
      !warnings[0].includes("linked pictures") || !warnings[0].includes("pivot table features")) {
    throw new Error("Missing Excel import warning");
  }
  print("Document notice and replacement checks passed");
}
