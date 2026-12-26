import { print } from "ziran";
import type { ChartPlot, ChartSeries } from "ziran/spreadsheet/workbook";
import { chartData, linearTrend } from "../../src/candidate/chart-data";

export function chartChecks(): void {
  const series: ChartSeries = {
    name: "Sales",
    color: "#004488",
    points: [{ index: 2, color: "#00aa55" }],
    labels: ["a", "b", "c"],
    x: [10, null, 30],
    values: [3, null, 7],
    sizes: [5, 6, 9],
    line: true,
    markers: true,
    smooth: false,
    width: 2,
    showValues: true,
    trend: "linear"
  };
  const plots: ChartPlot[] = [];
  for (const kind of [
    "bars",
    "columns",
    "areas",
    "lines",
    "pie",
    "ring",
    "radar",
    "scatter",
    "bubbles"
  ]) {
    plots.push({
      kind,
      grouping: kind === "columns" ? "percent" : "",
      second: kind === "lines",
      varied: false,
      filled: true,
      gap: 0,
      overlap: 0,
      hole: 0.5,
      angle: 15,
      series: [series]
    });
  }
  const result = chartData({
    left: 0,
    top: 0,
    right: 300,
    bottom: 200,
    title: "Quarter",
    legend: "top",
    axes: [],
    plots
  });
  const p = result.plots;
  if (
    result.heading !== "Quarter" ||
    p[0].bars[0].layout !== "horizontal" ||
    p[1].bars[0].stackOffset !== "expand" ||
    !p[2].lines[0].area ||
    p[3].lines[0].yAxisId !== "y2" ||
    p[4].pies[0].data[1].color !== "#00aa55" ||
    p[5].pies[0].innerRadius !== "50%" ||
    !p[6].radar[0].fillArea ||
    p[7].scatter[0].data.length !== 2 ||
    p[8].scatter[0].data[1].z !== 9
  ) {
    throw new Error("Spreadsheet chart series mismatch");
  }
  const category = p[3].trends[0],
    scatter = p[7].trends[0];
  if (
    !category ||
    !scatter ||
    category.x[1] !== 3 ||
    scatter.x[1] !== 30 ||
    scatter.y[0] !== 3
  ) {
    throw new Error("Trend coordinates mismatch");
  }
  series.x = [1, 1, 1];
  if (linearTrend(series, true) !== null) throw new Error("Vertical trend");
  series.x = [1000000000000, 1000000000001, 1000000000002];
  series.values = [1, 5, 3];
  const fitted = linearTrend(series, true);
  if (!fitted || fitted.y[0] !== 2 || fitted.y[1] !== 4) throw new Error("Centered fit");
  print("Nine plot kinds and linear trend checks passed");
}
