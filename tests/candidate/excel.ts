import { createWorkbook, openWorkbook } from "ziran/spreadsheet/workbook";
import { cellLook } from "../../src/cells";
import { lookStyle } from "../../src/views/grid-cells";
import { tableLight11, tableMedium9, extendedRules, waterfall, missingSource, histogram, aggregate, treemap, cachedTree, clearMap, noMap, regionMap, customIcons } from "./build/fixtures";
import { candidateDocument } from "../../src/candidate/document";
import { adoptDocument, saveDocument } from "../../src/document";
import { beginEdit, commitEdit, endEdit } from "../../src/editing";
import { clearHistory } from "../../src/history";
import { selectCell } from "../../src/selection";
import { createState } from "../../src/state";
import { formatSelection } from "../../src/structure";

export function excelChecks(): void {
  const name = "Book.XLSX";
  for (const light of [true, false]) {
    const input = openWorkbook(new Uint8Array(light ? tableLight11 : tableMedium9), name);
    const grid = createState({ hasText: () => false, read: () => "", write: () => false });
    adoptDocument(grid, candidateDocument(input, () => {}, () => false, () => false), name, false);
    grid.view.sheet = 1;
    const rule = lookStyle(cellLook(grid, light ? 3 : 0, 1));
    const expected = light ? "border-top:3px double rgb(155,187,89)" : "border-bottom:3px solid rgb(255,255,255)";
    if (!rule.includes(expected)) throw new Error("Excel table divider missing: " + rule);
    input.free();
  }
  const source = createWorkbook()!;
  source.renameSheet(0, "First sheet");
  source.addSheet("Totals");
  source.setCell(0, 0, 0, "6");
  source.setCell(0, 1, 0, "'=literal");
  source.setCell(1, 0, 0, "='First sheet'!A1*2");
  const original = source.fileBytes(name);
  source.free();
  if (!original) throw new Error("Excel encoding failed");
  const book = openWorkbook(original, name);
  const wb = createState({ hasText: () => false, read: () => "", write: () => false });
  const writes: Uint8Array[] = [];
  let confirmed = false;
  const warnings: string[] = [];
  const document = candidateDocument(book, message => warnings.push(message),
    () => confirmed, (path, bytes) => {
      if (path !== name) throw new Error("Wrong Excel destination");
      writes.push(bytes);
      return true;
    });
  adoptDocument(wb, document, name, false);
  selectCell(wb, 0, 0);
  beginEdit(wb);
  wb.edit.text = "9";
  commitEdit(wb);
  endEdit(wb);
  if (saveDocument(wb, true) || !wb.saving.dirty || writes.length) throw new Error("Excel cancellation");
  confirmed = true;
  if (!saveDocument(wb, true) || wb.saving.dirty || writes.length !== 1) throw new Error("Excel replacement");
  formatSelection(wb, 500);
  if (saveDocument(wb, true) || !wb.saving.dirty || writes.length !== 1) throw new Error("Lossy replacement");
  if (warnings.length !== 1 || !warnings[0].includes("unchanged")) throw new Error("Missing XLSX refusal reason");
  clearHistory(wb);
  book.free();
  const back = openWorkbook(writes[0], name);
  if (back.cellValue(1, 0, 0) !== 18 || back.cellValue(0, 1, 0) !== "=literal") {
    throw new Error("Excel editor reopen");
  }
  back.free();

  const extended = openWorkbook(new Uint8Array(extendedRules), name);
  const rating = extended.cellStyle(0, 2, 0);
  if (rating?.iconSet !== "3Stars" || rating.iconIndex !== 1) throw new Error("Missing half star");
  const messages: string[] = [];
  const unexpected = () => { throw new Error("Offered unsafe Excel replacement"); };
  const guarded = candidateDocument(extended, text => messages.push(text), unexpected, unexpected);
  adoptDocument(wb, guarded, name, false);
  selectCell(wb, 0, 0);
  beginEdit(wb);
  wb.edit.text = "42";
  commitEdit(wb);
  endEdit(wb);
  if (saveDocument(wb, true) || !wb.saving.dirty || extended.cellValue(0, 0, 0) !== 42 ||
      messages.length !== 2 || !messages[0].includes("conditional formatting") ||
      !messages[1].includes("unchanged")) throw new Error("Extended Excel rule protection");
  clearHistory(wb);
  if (extended.cellStyle(0, 2, 0)?.iconIndex !== 0) throw new Error("Stale rating");
  extended.free();

  const changes = openWorkbook(new Uint8Array(waterfall), name);
  const plot = changes.chart(0, 0)?.plots[0];
  if (plot?.kind !== "waterfall" || plot.series[0].values[1] !== -3 || plot.series[0].labels[2] !== "gain")
    throw new Error("Missing waterfall data");
  changes.setCell(0, 1, 0, "-5");
  if (changes.chart(0, 0)?.plots[0].series[0].values[1] !== -5 || changes.fileBytes(name))
    throw new Error("Waterfall refresh or export guard failed");
  changes.free();
  const missing = openWorkbook(new Uint8Array(missingSource), name);
  const cache = missing.chart(0, 0)?.plots[0].series[0];
  if (!cache || cache.values.length !== 4 || cache.values[0] !== 9 || cache.values[1] != null ||
      cache.values[2] !== -2 || cache.points[0].index !== 3 || cache.labels[0] !== "001" ||
      cache.labels[3] !== 'Net "total"' || missing.fileBytes(name)) throw new Error("Cached subtotal series " + JSON.stringify(cache));
  missing.free();
  const mixed = openWorkbook(new Uint8Array(customIcons), name);
  const hidden = mixed.cellStyle(0, 2, 0);
  if (hidden?.iconSet || !hidden?.hideValue || mixed.cellStyle(0, 0, 0)?.iconIndex !== 4 || mixed.fileBytes(name))
    throw new Error("Custom Excel icon list");
  mixed.free();
  const uncached = openWorkbook(new Uint8Array(noMap), name);
  if (uncached.chartCount(0) || !uncached.importOmissions().includes("chart"))
    throw new Error("Missing map boundaries were not reported");
  if (!uncached.setCell(0, 0, 0, "42") || uncached.fileBytes(name) ||
      uncached.fileBytes("map.ods") || uncached.fileBytes("map.gnumeric"))
    throw new Error("Missing map exported after edit");
  uncached.free();
  for (const data of [histogram, aggregate, treemap, cachedTree, clearMap, regionMap]) {
    const input = openWorkbook(new Uint8Array(data), name);
    const plot = input.chart(0, 0)?.plots[0];
    if (!plot || (data === histogram && (plot.underflow !== 0 || plot.overflow !== 5 || plot.binWidth !== 2)) ||
        (data === aggregate && !plot.aggregate) || (data === treemap && plot.series[0].labels.length !== 6) ||
        (data === cachedTree && plot.series[0].labels.join("|") !== "East|001||A,B|West|C") ||
        ((data === clearMap || data === regionMap) && !plot.geography?.includes("p\told\tM0 0L100000 0")) ||
        input.fileBytes(name) || input.fileBytes("chart.ods") || input.fileBytes("chart.gnumeric"))
      throw new Error("ChartEx layout or unsafe export " + JSON.stringify(plot?.series[0].labels));
    input.free();
  }
}
