// Charts: the document's embedded charts drawn over the grid, and the
// formula chart Workbook builds from a selected label and value column.

import type { Element } from "ziran";
import type { ImageHandleLike } from "./state";
import { columnName, sheetPrefix } from "ziran/formula/reference";
import { leaveEdit } from "./editing";
import { recordChange } from "./history";
import { pointsToX, pointsToY } from "./layout";
import { settleChange } from "./selection";
import { canEditSheets } from "./sheets";
import { setStatus } from "./state";
import type { ChartImage, WorkbookState } from "./state";
import { scrollToTop } from "./viewport";

const MaxCharts = 24;
const MaxChartRows = 24;
const BarWidth = 30;

export interface ChartPlacement {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  image: ImageHandleLike | null;
  view: Element | null;
}

function withoutIndex(images: ChartImage[], gone: number): ChartImage[] {
  const kept: ChartImage[] = [];
  for (let index = 0; index < images.length; index += 1) {
    if (index !== gone) {
      kept.push(images[index]);
    }
  }
  return kept;
}

// The chart rendered at this size for the current revision, kept in a small
// most-recently-used cache so scrolling does not render it again.
function chartImage(
  wb: WorkbookState,
  index: number,
  width: number,
  height: number
): ImageHandleLike | null {
  const book = wb.book;
  if (!book) {
    return null;
  }
  for (let at = 0; at < wb.charts.length; at += 1) {
    const cached = wb.charts[at];
    if (
      cached.sheet === wb.view.sheet &&
      cached.index === index &&
      cached.revision === wb.revision &&
      cached.width === width &&
      cached.height === height
    ) {
      wb.charts = withoutIndex(wb.charts, at);
      wb.charts.push(cached);
      return cached.image;
    }
  }
  const image = book.chartPng(wb.view.sheet, index, width, height);
  if (!image) {
    return null;
  }
  wb.charts.push({
    sheet: wb.view.sheet,
    index,
    revision: wb.revision,
    width,
    height,
    image
  });
  while (wb.charts.length > MaxCharts) {
    if (book.releaseChart) {
      book.releaseChart(wb.charts[0].image);
    }
    wb.charts = withoutIndex(wb.charts, 0);
  }
  return image;
}

// Where each embedded chart of the shown sheet appears on screen.
export function chartPlacements(wb: WorkbookState): ChartPlacement[] {
  const placements: ChartPlacement[] = [];
  const book = wb.book;
  if (!book) {
    return placements;
  }
  const layout = wb.view.layout;
  const count = Math.min(book.chartCount(wb.view.sheet), MaxCharts);
  for (let index = 0; index < count; index += 1) {
    const bounds = book.chartBounds(wb.view.sheet, index);
    if (!bounds) {
      continue;
    }
    const left = pointsToX(wb, layout, bounds.leftPts);
    const top = pointsToY(wb, layout, bounds.topPts);
    const right = pointsToX(wb, layout, bounds.rightPts);
    const bottom = pointsToY(wb, layout, bounds.bottomPts);
    if (right - left < 24 || bottom - top < 24) {
      continue;
    }
    const renderWidth = Math.max(80, Math.min(1280, Math.floor(right - left + 0.5)));
    const renderHeight = Math.max(60, Math.min(960, Math.floor(bottom - top + 0.5)));
    const view = book.chartView
      ? book.chartView(wb.view.sheet, index, Math.floor(right - left), Math.floor(bottom - top))
      : null;
    const image = book.chartView ? null : chartImage(wb, index, renderWidth, renderHeight);
    if (image || view) {
      placements.push({
        key: `chart${index}_${wb.revision}`,
        x: left,
        y: top,
        width: Math.floor(right - left),
        height: Math.floor(bottom - top),
        image,
        view
      });
    }
  }
  return placements;
}

function cellName(row: number, column: number): string {
  return columnName(column) + String(row + 1);
}

// Adds a sheet that charts the selection's first two columns as labels and
// values, with a bar of squares per row scaled to the largest value.
export function createFormulaChart(wb: WorkbookState): void {
  const book = wb.book;
  if (!book || !canEditSheets(wb)) {
    return;
  }
  leaveEdit(wb);
  const selection = wb.selection;
  const top = Math.min(selection.row, selection.endRow);
  const bottom = Math.max(selection.row, selection.endRow);
  const left = Math.min(selection.column, selection.endColumn);
  const right = Math.max(selection.column, selection.endColumn);
  if (right <= left) {
    setStatus(wb, "Select label and value columns to create a chart");
    return;
  }
  const count = Math.min(MaxChartRows, bottom - top + 1);
  recordChange(wb);
  if (!book.addSheet("Chart " + String(book.sheetCount() + 1))) {
    setStatus(wb, "Could not add a chart sheet");
    return;
  }
  const chart = book.sheetCount() - 1;
  const source = "=" + sheetPrefix(book.sheetName(wb.view.sheet));
  book.setCell(chart, 0, 0, "Formula chart");
  book.setCell(chart, 1, 0, "Label");
  book.setCell(chart, 1, 1, "Value");
  book.setCell(chart, 1, 2, "Visual bar");
  const values = `$B$3:$B$${count + 2}`;
  for (let offset = 0; offset < count; offset += 1) {
    const row = offset + 2;
    book.setCell(chart, row, 0, source + cellName(top + offset, left));
    book.setCell(chart, row, 1, source + cellName(top + offset, left + 1));
    book.setCell(
      chart,
      row,
      2,
      `=REPT("■",ROUND(MAX(0,B${row + 1})/MAX(1,MAX(${values}))*${BarWidth},0))`
    );
  }
  wb.view.sheet = chart;
  scrollToTop(wb);
  settleChange(wb);
}
