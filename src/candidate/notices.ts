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
    case "conditionalFormatting":
      return "extended conditional formatting";
    case "pictureTransform":
      return "rotated or mirrored pictures";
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
  function allowExport(target: string, toast: (text: string) => void): boolean {
    if (!target.toLowerCase().endsWith(".xlsx")) return true;
    const skipped = book.importOmissions().map(omissionName);
    if (skipped.length) {
      toast(
        "Workbook can’t fully preserve " +
          skipped.join(", ") +
          ". The original Excel file is unchanged."
      );
      return false;
    }
    return true;
  }
  return {
    allowExport,
    onOpen(toast: (text: string) => void): void {
      if (shown) return;
      shown = true;
      const names = book.unsupportedFunctions();
      const skipped = book.importOmissions().map(omissionName);
      const warnings: string[] = [];
      if (names.length)
        warnings.push("Workbook can’t calculate " + names.join(", ") + ".");
      if (skipped.length)
        warnings.push("Workbook can’t fully preserve " + skipped.join(", ") + ".");
      if (warnings.length) toast(warnings.join(" "));
    },
    allowReplace(
      target: string,
      confirm: (text: string) => boolean,
      toast: (text: string) => void
    ): boolean {
      if (!allowExport(target, toast)) return false;
      if (!target.toLowerCase().endsWith(".xlsx")) return true;
      return confirm("Replace the original Excel file?");
    }
  };
}
