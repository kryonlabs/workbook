// The geld profile's look: navy section bands with white bold text and light
// blue total bands with dark bold text.

import type { WorkbookState } from "../state";
import { ProfileSheet, scannedRows, sectionRow, StyledColumns, totalRow } from "./rows";

const SectionFill = 0x182b49ff;
const SectionInk = 0xffffffff;
const TotalFill = 0xddebf7ff;
const TotalInk = 0x17233bff;

// Styles the profile sheet's section and total rows; returns how many changed.
export function styleProfileSheet(wb: WorkbookState): number {
  const book = wb.book;
  if (!book || book.sheetCount() < 1) {
    return 0;
  }
  let styled = 0;
  const last = StyledColumns - 1;
  for (let row = 0; row < scannedRows(wb); row += 1) {
    let done = false;
    if (sectionRow(wb, row)) {
      done = book.styleRange(
        ProfileSheet,
        row,
        0,
        row,
        last,
        SectionFill,
        SectionInk,
        true
      );
    } else if (totalRow(wb, row)) {
      done = book.styleRange(
        ProfileSheet,
        row,
        0,
        row,
        last,
        TotalFill,
        TotalInk,
        true
      );
    }
    if (done) {
      styled += 1;
    }
  }
  return styled;
}
