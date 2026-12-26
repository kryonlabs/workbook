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
    sizes: [4, 100, 9],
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
  plots[7].series.push({ ...series, markers: false, x: [3, 2, 1], values: [2, 3, 4], trend: "" });
  plots[7].series.push({ ...series, line: false, trend: "" });
  plots[8].series.push({
    ...series, x: [1, 2, 3, 4, 5, 6], values: [8, 90, 10, 70, 80, 99],
    sizes: [16, null, 4, 0, -1, Infinity], markers: false
  });
  const axis = {name: "x", title: "Value", minimum: 1, maximum: 1000, step: 10,
    logarithmic: true, reversed: true, hidden: false, grid: true, format: "0"};
  const result = chartData({
    left: 0,
    top: 0,
    right: 300,
    bottom: 200,
    title: "Quarter",
    legend: "top",
    axes: [axis, {...axis, name: "y", logarithmic: false, hidden: true},
           {...axis, name: "y2"}],
    plots
  });
  if (result.xAxis[0].scaleType !== "log" || result.xAxis[0].min !== 1 ||
      result.xAxis[0].max !== 1000 || !result.xAxis[0].reverse ||
      result.xAxis[0].tickMinStep !== undefined || result.yAxis[0].position !== "none" ||
      result.yAxis[0].scaleType !== "band" || result.yAxis[0].data?.[1] !== "b" ||
      result.yAxis[1].position !== "right" || result.yAxis[1].id !== "y2" ||
      result.yAxis[1].scaleType !== "log") throw new Error("Workbook chart axes");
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
    p[8].scatter[0].data[1].z !== 9
  ) {
    throw new Error("Spreadsheet chart series mismatch");
  }
  const joined = p[7].scatter[0], lineOnly = p[7].scatter[1], dots = p[7].scatter[2];
  if (
    !joined.line || joined.markerSize === 0 || joined.data.length !== 3 ||
    !Number.isNaN(joined.data[1].x) || joined.data[2].id !== 2 ||
    !lineOnly.line || lineOnly.markerSize !== 0 || lineOnly.data[0].x !== 3 ||
    dots.line || dots.data.length !== 2 || dots.data[0].radius !== undefined
  ) throw new Error("Scatter line, gap or marker mismatch");
  const small = p[8].scatter[0], large = p[8].scatter[1];
  if (
    small.line || small.data[0].radius !== 10 || small.data[1].radius !== 15 ||
    large.data.length !== 2 || large.data[0].radius !== 20 || large.data[1].id !== 2 ||
    p[8].overlays[1].data[1].y !== 10
  ) throw new Error("Bubble area scale or observation mismatch");
  const overlay = p[7].overlays[0];
  if (
    p[7].overlays.length !== 1 || !overlay.line || overlay.markerSize !== 0 ||
    overlay.id === joined.id || overlay.color !== series.color || overlay.data.length !== 2 ||
    overlay.data[0].x !== 10 || overlay.data[1].y !== 7 ||
    p[3].overlays[0].yAxisId !== "y2" || p[3].overlays[0].data[1].x !== 3 ||
    p[0].overlays[0].data[1].x !== 7 || p[0].overlays[0].data[1].y !== 3 ||
    p[4].overlays.length || p[5].overlays.length || p[6].overlays.length
  ) throw new Error("Linear overlay mismatch");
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
