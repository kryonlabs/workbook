import { openWorkbook } from "ziran/spreadsheet/workbook";
import { liveTree, deepTree, unevenTree } from "./build/fixtures";

for (const data of [liveTree, deepTree, unevenTree]) {
  const book = openWorkbook(new Uint8Array(data), "tree.xlsx");
  if (!book.setCell(0, 1, 1, "Edited") || !book.setCell(0, 1, 2, "Child"))
    throw new Error("Hierarchy source edit failed");
  const labels = book.chart(0, 0)?.plots[0].series[0].labels;
  if (data === liveTree && (!labels || labels.length !== 6 || labels[2] !== "Edited" || labels[3] !== "Child"))
    throw new Error("Live hierarchy did not refresh " + JSON.stringify(labels));
  if (data === deepTree && labels?.join("|") !== 'East|001|A & B||A,B|"Q"|West|C|')
    throw new Error("Cached hierarchy lost row alignment " + JSON.stringify(labels));
  if (data === unevenTree && labels?.length) throw new Error("Uneven hierarchy yielded partial labels");
  if (!book.importOmissions().includes("chart") || book.fileBytes("tree.xlsx") ||
      book.fileBytes("tree.ods") || book.fileBytes("tree.gnumeric") || book.cellValue(0, 1, 1) !== "Edited")
    throw new Error("Hierarchy export guard or draft retention failed");
  book.free();
}
