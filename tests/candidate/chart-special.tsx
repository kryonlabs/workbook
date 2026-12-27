import { openWorkbook } from "ziran/spreadsheet/workbook";
import { regionMap } from "./build/fixtures";
import { cellContent } from "../../src/views/grid-cells";
import { component, createRoot } from "ziran/react";
import type { SheetChart, ChartSeries } from "ziran/spreadsheet/workbook";
import { ratingStar, ratingIcon } from "../../src/views/star";
import { boxSummary, histogram, categories, hierarchy } from "../../src/candidate/chart-ex";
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
charts.push({
  ...charts[0], left: 1005, right: 1275, top: 5, bottom: 285, title: "", legend: "", axes: [],
  plots: [{ ...charts[0].plots[0], kind: "waterfall", series: [{ ...series("Change", [7, -3, 4, 2]), points: [{ index: 2, color: "#728195" }] }] }],
});
const base = charts[0].plots[0];
const bins = histogram([0, 1, 2, 3, 4], { ...base, kind: "histogram", binCount: 2 });
const limits = { ...base, kind: "histogram", underflow: 11, overflow: 14, binWidth: 2 };
const grouped = histogram([12, 10, 11, 13, 15], limits);
const left = histogram([10, 11, 13, 14, 15], { ...limits, leftClosed: true });
if (grouped.map(b => b.count).join() !== "2,2,0,1" || left.map(b => b.count).join() !== "1,1,1,2")
  throw new Error("Histogram overflow boundaries");
const data = series("A", [8, 5, 2, 4, 6]);
const tree = { ...data, labels: ["A", "X", "a", "", "", "b", "", "Y", "c", "B", "Z", "", "", "W", "d"] };
const groups = hierarchy(tree);
if (groups.levels !== 3 || groups.root.children.length !== 2 || groups.root.children[0].value !== 15 ||
    groups.root.children[0].children[0].value !== 13 || groups.root.children[1].children[0].children.length)
  throw new Error("Sparse category hierarchy");
const sums = categories({ ...data, labels: ["A", "B", "B", "C", "B"] }, true);
if (sums.length !== 3 || sums[0].name !== "B" || sums[0].count !== 13) throw new Error("Category totals");
const box = boxSummary([1, 2, 3, 4, 5, 6, 7, 8, 90], false);
if (bins[0].count !== 3 || bins[1].count !== 2 || box.middle !== 5 || box.outliers[0] !== 90)
  throw new Error("Wrong interval boundary or whisker");
for (const kind of ["histogram", "pareto", "funnel", "boxWhisker", "treemap", "sunburst"]) {
  const i = charts.length - 7;
  const left = 1005 + 135 * (i % 2), top = 380 + Math.floor(i / 2) * 160;
  charts.push({
    ...charts[0], left, right: left + 132, top, bottom: top + 155, title: "", legend: "", axes: [],
    plots: [{ ...base, kind, binCount: 3, series: [kind === "treemap" || kind === "sunburst" ? tree : data] }],
  });
}
const atlas = openWorkbook(new Uint8Array(regionMap), "regions.xlsx");
const map = atlas.chart(0, 0)?.plots[0];
if (!map || map.kind !== "regionMap") throw new Error("Missing embedded region geometry");
charts.push({ ...charts[0], left: 5, right: 395, top: 870, bottom: 1015, title: "", legend: "", axes: [], plots: [map] });
atlas.free();
const render = createRoot(
  component(() => (
    <div style="position:relative;width:1280px;height:1020px;background-color:#dbe4ed">
      <div style="position:absolute;left:1010px;top:288px;width:240px;height:24px">
        {cellContent({
          style: { dataBarRgba: 0xc63c33ff, dataBarStart: .4, dataBarEnd: 0, hideValue: true },
          text: "-4", selected: false, fill: "", ink: "", bold: false, italic: false,
          underline: false, align: "right", fontSize: 14,
        }, 24)}
      </div>
      <div style="position:absolute;left:1010px;top:320px;display:flex;flex-direction:row">
        {ratingStar(0, 40)}{ratingStar(1, 40)}{ratingStar(2, 40)}
        {ratingIcon("3Triangles", 0, 40)}{ratingIcon("3Triangles", 2, 40)}{ratingIcon("5Boxes", 2, 40)}
      </div>
      <div style="position:absolute;left:1010px;top:360px;display:flex;flex-direction:row">
        {ratingIcon("3Signs", 0, 20)}{ratingIcon("4RedToBlack", 0, 20)}{ratingIcon("5Quarters", 1, 20)}
      </div>
      {charts.map((chart) => (
        <CandidateChart chart={chart} scale={1} dx={0} dy={0} />
      ))}
    </div>
  )),
);
export default (
  <window title="Workbook chart acceptance" w={1280} h={1020}>
    {render()}
  </window>
);
