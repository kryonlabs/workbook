import { component, createRoot } from "ziran/react";
import type { SheetChart, ChartSeries } from "ziran/spreadsheet/workbook";
import { CandidateChart } from "../../src/candidate/chart-view";

function series(name: string, values: (number | null)[]): ChartSeries {
  return {
    name,
    values,
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    points: [],
    color: "#16699c",
    sizes: [],
    x: [],
    width: 1,
    line: true,
    smooth: false,
    markers: false,
    trend: "",
    showValues: false,
  };
}
const prices = [
  series("High", [8, 9, 7, 6, 9]),
  series("Low", [2, 3, 2, 1, 3]),
  series("Close", [7, 4, 6, 2, 8]),
];
const surface = [
  series("A", [0, 1, 2, 1, 0]),
  series("B", [1, 3, 6, 4, 1]),
  series("C", [2, 6, 10, 7, 2]),
  series("D", [1, 3, 5, 4, 1]),
  series("E", [0, 1, 2, 1, 0]),
];
const charts: SheetChart[] = [];
for (const title of ["HLC", "OHLC", "Contour", "Contour lines", "Surface", "Wireframe"]) {
  const i = charts.length,
    left = (i % 2) * 500 + 5,
    top = Math.floor(i / 2) * 290 + 5;
  const kind = i < 2 ? "stock" : i < 4 ? "surface" : "surface3d";
  const rows = i === 0 ? prices : i === 1 ? [series("Open", [3, 8, null, 5, 4]), ...prices] : surface;
  charts.push({
    left,
    top,
    right: left + 490,
    bottom: top + 280,
    title,
    legend: i === 5 || i === 3 ? "" : "right",
    axes: [
      {
        name: "y",
        title: "",
        minimum: 0,
        maximum: 10,
        step: null,
        grid: true,
        hidden: false,
        logarithmic: false,
        reversed: false,
        format: "",
      },
    ],
    plots: [
      {
        kind,
        series: rows,
        filled: i % 2 === 0,
        second: false,
        grouping: "",
        varied: false,
        hole: 0,
        gap: 0,
        overlap: 0,
        angle: 0,
      },
    ],
  });
}
const render = createRoot(
  component(() => (
    <div style="position:relative;width:1000px;height:870px;background-color:#dbe4ed">
      {charts.map((chart) => (
        <CandidateChart chart={chart} scale={1} dx={0} dy={0} />
      ))}
    </div>
  )),
);
export default (
  <window title="Workbook chart acceptance" w={1000} h={870}>
    {render()}
  </window>
);
