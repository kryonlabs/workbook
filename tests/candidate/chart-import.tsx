import { component, createRoot } from "ziran/react";
import { fileLibrary } from "ziran/files/workspace";
import { openWorkbook } from "ziran/spreadsheet/workbook";
import type { SheetChart } from "ziran/spreadsheet/workbook";
import { CandidateChart } from "../../src/candidate/chart-view";

const files = fileLibrary("workbook-chart-import");
const file = files.open("charts.xlsx", 262144);
const bytes: number[] = [];
while (bytes.length < file.size()) {
  const chunk = file.read(bytes.length, Math.min(65536, file.size() - bytes.length));
  if (!chunk.length) throw new Error("Short chart fixture");
  for (const byte of chunk) bytes.push(byte);
}
file.close();
files.close();
const book = openWorkbook(bytes, "charts.xlsx");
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
