import type { Workbook } from "ziran/spreadsheet/workbook";

// The engine returns stable IDs, shared by all file pickers.
function omissionName(id: string): string {
  switch (id) {
    case "colorScale":
      return "color scales";
    case "dataBar":
      return "data bars";
    case "iconSet":
      return "icon sets";
    case "filterCriteria":
      return "filter conditions";
    case "table":
      return "Excel tables";
    case "pivotTable":
      return "pivot table features";
    case "groupedShapes":
      return "grouped shapes";
    case "linkedPicture":
      return "linked pictures";
    case "chart":
      return "chart features";
    case "externalWorkbook":
      return "links to other workbooks";
    case "vbaProject":
      return "VBA macros";
    default:
      return id;
  }
}

// Create one instance per opened document. Check the current list again on
// each save attempt because editing a pivot source can change the result.
export function documentNotices(
  book: Pick<Workbook, "unsupportedFunctions" | "importOmissions">
) {
  let shown = false;
  return {
    onOpen(toast: (text: string) => void): void {
      if (shown) return;
      shown = true;
      const names = book.unsupportedFunctions();
      if (names.length) toast("Workbook can’t calculate " + names.join(", ") + ".");
    },
    allowReplace(target: string, confirm: (text: string) => boolean): boolean {
      if (!target.toLowerCase().endsWith(".xlsx")) return true;
      const skipped = book.importOmissions().map(omissionName);
      const warning = skipped.length
        ? "Workbook couldn’t import some content, including " + skipped.join(", ") + ". "
        : "Some Excel features may be lost. ";
      return confirm(warning + "Replace the original Excel file?");
    }
  };
}
