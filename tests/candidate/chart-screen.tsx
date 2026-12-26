import { component, createRoot } from "ziran/react";
import type { ChartPlot, ChartAxis, SheetChart } from "ziran/spreadsheet/workbook";
import { CandidateChart } from "../../src/candidate/chart-view";

function axis(name: string, title: string, maximum: number | null): ChartAxis {
  return {
    name,
    title,
    minimum: maximum ? 0 : null,
    maximum,
    step: null,
    logarithmic: false,
    reversed: false,
    hidden: false,
    grid: name === "y",
    format: "",
  };
}
function plot(kind: string, second = false): ChartPlot {
  return {
    kind,
    second,
    grouping: "",
    varied: kind === "pie" || kind === "ring",
    gap: 0,
    overlap: 0,
    filled: true,
    hole: 0.5,
    angle: 0,
    series: [
      {
        name: second ? "Rate" : "Units",
        color: second ? "#c55328" : "#16699c",
        points: [],
        labels: ["Jan", "Feb", "Mar", "Apr"],
        values: second ? [10, 100, 10, 1000] : [2, 7, 4, 8],
        sizes: [1, 4, 2, 1],
        x: [1, 10, 100, 1000],
        line: true,
        markers: true,
        smooth: false,
        width: 2,
        showValues: false,
        trend: kind === "lines" || kind === "scatter" ? "linear" : "",
      },
    ],
  };
}
const charts: SheetChart[] = [];
for (const kind of ["columns", "bars", "lines", "areas", "scatter", "bubbles", "pie", "ring", "radar"]) {
  const i = charts.length,
    left = (i % 3) * 320,
    top = Math.floor(i / 3) * 240;
  const axes = [axis("x", "", null), axis("y", "Units", 10)];
  const plots = [plot(kind)];
  if (kind === "columns") {
    plots.push(plot("lines", true));
    plots[1].series[0].trend = "";
    axes.push(axis("x2", "", null), { ...axis("y2", "Rate", 1000), logarithmic: true, minimum: 1 });
  } else if (kind === "bars") {
    axes[0] = { ...axis("x", "Units", 10), reversed: true };
    axes[1] = { ...axis("y", "", null), grid: false };
  } else if (kind === "scatter" || kind === "bubbles") {
    axes[0] = { ...axis("x", "Distance", 10000), minimum: 0.1, logarithmic: true };
    if (kind === "scatter") plots[0].series[0].values[2] = null;
  } else if (kind === "areas") axes[0].hidden = true;
  charts.push({
    left,
    top,
    right: left + 312,
    bottom: top + 232,
    title: kind,
    legend: ["bottom", "right", "top", "", "bottom", "left", "bottom", "right", "top"][i],
    plots,
    axes: i >= 6 ? [] : axes,
  });
}
const render = createRoot(
  component(() => (
    <div style="position:relative;width:1200px;height:900px;background-color:#dbe4ed">
      {charts.map((chart) => (
        <CandidateChart chart={chart} scale={1.25} dx={5} dy={5} />
      ))}
    </div>
  )),
);
export default (
  <window title="Workbook chart acceptance" w={1200} h={900}>
    {render()}
  </window>
);
