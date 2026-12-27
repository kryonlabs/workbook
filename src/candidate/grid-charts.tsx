import type { Element } from "ziran";
import { component, createRoot } from "ziran/react";
import type { Workbook } from "ziran/spreadsheet/workbook";
import type { EditorDocument } from "../state";
import { CandidateChart } from "./chart-view";

// The existing grid resolves anchor points through row and column sizing.
// Fit the plot to that exact rectangle, including nonuniform cell dimensions.
export function gridCharts(document: EditorDocument, book: Pick<Workbook, "revision" | "chart">): void {
  // Keep one React root per visible plot across the renderer’s measurement passes.
  const roots: { key: string; render: () => Element }[] = [];
  document.chartView = (sheet, index, width, height) => {
    const key = `${sheet}/${book.revision()}/${width}/${height}`;
    const existing = roots[index];
    if (existing && existing.key === key) return existing.render();
    const chart = book.chart(sheet, index);
    if (!chart) return null;
    const scale = Math.min(width / (chart.right - chart.left), height / (chart.bottom - chart.top));
    if (!Number.isFinite(scale) || scale <= 0) return null;
    const positioned = { ...chart, left: 0, top: 0, right: width / scale, bottom: height / scale };
    const render = createRoot(component(() => (
      <div style={`position:relative;width:${width}px;height:${height}px;overflow:hidden`}>
        <CandidateChart chart={positioned} scale={scale} dx={0} dy={0} />
      </div>
    )));
    roots[index] = { key, render };
    return render();
  };
}
