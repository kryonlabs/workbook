import { component, createRoot } from "ziran/react";
import type { SheetChart } from "ziran/spreadsheet/workbook";
import { CandidateChart } from "../../src/candidate/chart-view";

import { sampleCharts } from "./sample-charts";

const book = sampleCharts();
const charts: SheetChart[] = [];
const names = [
  "combo",
  "bar clustered",
  "line standard",
  "area standard",
  "trend",
  "bubble",
  "pie",
  "ring",
  "radar filled",
];
const kinds = ["columns", "bars", "lines", "areas", "scatter", "bubbles", "pie", "ring", "radar"];
for (let i = 0; i < names.length; i++) {
  let sheet = 0;
  while (sheet < book.sheetCount() && book.sheetName(sheet) !== names[i]) sheet++;
  if (sheet === book.sheetCount() || !book.chartCount(sheet)) throw new Error("Missing " + names[i]);
  const chart = book.chart(sheet, 0);
  if (!chart || chart.plots[0].kind !== kinds[i]) throw new Error("Unexpected plot " + names[i]);
  if (!i && !chart.plots.some((plot) => plot.second && plot.kind === "lines"))
    throw new Error("Missing second plot");
  charts.push(chart);
}
// The original sheets named surface and surface3d contain bar3DChart XML.
// Use a distinct, explicitly generated surface workbook for those two kinds.
const surfaces = sampleCharts("surfaces.xlsx");
for (const kind of ["stock", "surface", "surface3d"]) {
  const source = kind === "stock" ? book : surfaces;
  let sheet = 0;
  while (sheet < source.sheetCount() && source.sheetName(sheet) !== kind) sheet++;
  if (sheet === source.sheetCount()) throw new Error("Missing " + kind);
  const plot = source.chart(sheet, 0)?.plots[0];
  if (!plot || plot.kind !== kind || plot.series.length < 2 || !plot.series[0].values.length) {
    throw new Error("Invalid imported " + kind);
  }
}
surfaces.free();
book.free();
const render = createRoot(
  component(() => (
    <div style="position:relative;width:1200px;height:900px;background-color:#dbe4ed">
      {charts.map((chart, i) => {
        const scale = Math.min(390 / (chart.right - chart.left), 290 / (chart.bottom - chart.top));
        return (
          <CandidateChart
            chart={chart}
            scale={scale}
            dx={5 + 400 * (i % 3) - chart.left * scale}
            dy={5 + 300 * Math.floor(i / 3) - chart.top * scale}
          />
        );
      })}
    </div>
  )),
);
export default (
  <window title="Workbook chart acceptance" w={1200} h={900}>
    {render()}
  </window>
);
