import type { SheetChart } from "ziran/spreadsheet/workbook";
import { BarChart, LineChart, PieChart, RadarChart, ScatterChart } from "ziran/charts/x-charts";
import type { XAxis, YAxis, ScatterChartProps } from "ziran/charts/x-charts";
import { specialLayer, specialPlot } from "./chart-special";
import { chartData } from "./chart-data";

const palette = ["#16699c", "#c55328", "#218166", "#8056ae", "#bd8022", "#bd4270", "#386e85", "#9b5235"];

function box(left: number, top: number, width: number, height: number) {
  return `position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
}

// Scatter coordinates are numeric. Category trends count from one, with a half
// category at either end for bands. Vertical bands run from top to bottom.
function numeric(axis: XAxis | YAxis, upright: boolean) {
  const band = axis.scaleType === "band";
  if (!band && axis.scaleType !== "point") return axis;
  return {
    ...axis,
    scaleType: "linear",
    data: undefined,
    min: band ? 0.5 : 1,
    max: (axis.data?.length ?? 0) + (band ? 0.5 : 0),
    reverse: upright && band ? !axis.reverse : axis.reverse,
  };
}

// All layers on a value axis need the same bounds, including the line-only
// scatter layer. Keep the engine's explicit limits and measure omitted ends.
function bounds(chart: SheetChart, second: boolean, log: boolean) {
  let low = log ? Infinity : 0,
    high = -Infinity;
  for (const plot of chart.plots) {
    if (plot.second !== second) continue;
    const totals: number[] = [],
      negatives: number[] = [];
    for (const series of plot.series) {
      for (let i = 0; i < series.values.length; i++) {
        let value = series.values[i];
        if (value == null || !Number.isFinite(value) || (log && value <= 0)) continue;
        if (plot.grouping === "percent") value = Math.sign(value);
        else if (plot.grouping) {
          const sums = value < 0 ? negatives : totals;
          value = sums[i] = (sums[i] ?? 0) + value;
        }
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
  }
  return { low, high: Math.max(high, log ? low : 0) };
}

// The sheet supplies viewport translation and pixels per point (including zoom).
export function CandidateChart({
  chart,
  scale,
  dx,
  dy,
}: {
  chart: SheetChart;
  scale: number;
  dx: number;
  dy: number;
}) {
  const data = chartData({ ...chart, plots: chart.plots.filter((p) => !specialPlot(p)) });
  const w = (chart.right - chart.left) * scale,
    h = (chart.bottom - chart.top) * scale;
  const side = data.legend === "left" || data.legend === "right";
  const title = data.heading ? 26 : 0;
  const legend = data.legend ? (side ? 84 : 24) : 0;
  const width = w - (side ? legend : 0),
    height = h - title - (side ? 0 : legend);
  const layers: JSX.Element[] = [],
    keys: JSX.Element[] = [];
  function key(label: string, color: string) {
    if (label && legend)
      keys.push(
        <div style="display:flex;flex-direction:row;align-items:center;gap:5px">
          <div style={`background-color:${color};width:10px;height:10px`} />
          {label}
        </div>,
      );
  }
  const common = { width, height, hideLegend: true, title: data.heading };
  const shown = (id: string) => data.axes.some((a) => a.name === id && !a.hidden);
  const frame = {
    left: shown("y") ? 61 : 12,
    right: shown("y2") ? 61 : data.plots.some((p) => p.scatter.length > 0) ? 26 : 16,
    top: shown("x2") ? 56 : 12,
    bottom: shown("x") ? 56 : 12,
  };
  const drawn: boolean[] = [false, false];
  let index = 0;
  let standard = 0;
  for (const plot of chart.plots) {
    if (specialPlot(plot)) {
      layers.push(specialLayer(plot, data.axes, width, height, key));
      continue;
    }
    const p = data.plots[standard++];
    if (!plot.series.length) continue;
    const colors: string[] = [];
    for (const s of plot.series) {
      const color = s.color || palette[index % palette.length];
      index++;
      colors.push(color);
      if (!p.pies.length) key(s.name, color);
    }
    let trend = 0;
    for (let i = 0; i < p.trends.length; i++) {
      if (p.trends[i] && trend < p.overlays.length) p.overlays[trend++].color = colors[i];
    }
    if (p.pies.length) {
      for (const pie of p.pies) {
        for (const slice of pie.data) {
          slice.color =
            slice.color ||
            (plot.varied ? palette[Number(slice.id) % palette.length] : pie.color) ||
            palette[Number(slice.id) % palette.length];
          if (pie === p.pies[0]) key(String(slice.label ?? ""), slice.color);
        }
      }
      layers.push(<PieChart {...common} colors={palette} margin={8} series={p.pies} />);
      continue;
    }
    if (p.radar.length) {
      layers.push(
        <RadarChart
          {...common}
          colors={colors}
          radar={{ metrics: plot.series[0].labels }}
          series={p.radar}
        />,
      );
      continue;
    }
    const pair = plot.second ? 1 : 0;
    const xid = pair ? "x2" : "x",
      yid = pair ? "y2" : "y";
    const x: XAxis = { ...data.xAxis.find((a) => a.id === xid), id: xid, height: 48 };
    const y: YAxis = { ...data.yAxis.find((a) => a.id === yid), id: yid, width: 54 };
    if (!shown(xid) || drawn[pair]) x.position = "none";
    if (!shown(yid) || drawn[pair]) y.position = "none";
    const margin = { ...frame };
    if (x.position === "bottom") margin.bottom -= 48;
    if (x.position === "top") margin.top -= 48;
    if (y.position === "left") margin.left -= 54;
    if (y.position === "right") margin.right -= 54;
    const grid = {
      horizontal: !drawn[pair] && data.axes.some((a) => a.name === yid && a.grid),
      vertical: !drawn[pair] && data.axes.some((a) => a.name === xid && a.grid),
    };
    drawn[pair] = true;
    const props = { ...common, colors, margin, grid, xAxis: [x], yAxis: [y] };
    if (p.scatter.length) {
      for (const series of p.scatter)
        for (const point of series.data) {
          if (point.radius != null) point.radius *= scale;
        }
      layers.push(
        <ScatterChart
          {...(props as Omit<ScatterChartProps, "series">)}
          series={[...p.scatter, ...p.overlays]}
        />,
      );
      continue;
    }
    const horizontal = plot.kind === "bars";
    const category = horizontal ? y : x,
      value = horizontal ? x : y;
    // The sheet can omit category strings or repeat a caption. X Charts
    // indexes bands by identity, so keep a distinct ordinal per source row.
    const rows: number[] = [];
    for (const series of plot.series) {
      while (rows.length < series.values.length) rows.push(rows.length + 1);
    }
    const labels = plot.series[0].labels;
    category.data = rows;
    category.valueFormatter = (row: number) => labels[row - 1] ?? String(row);
    category.scaleType = chart.plots.some((q) => q.kind === (horizontal ? "bars" : "columns"))
      ? "band"
      : "point";
    value.scaleType = value.scaleType === "log" ? "log" : "linear";
    const range = bounds(chart, plot.second, value.scaleType === "log");
    if (range.high > range.low) {
      value.min = value.min ?? range.low;
      value.max = value.max ?? range.high;
    }
    if (p.bars.length)
      layers.push(<BarChart {...props} layout={horizontal ? "horizontal" : "vertical"} series={p.bars} />);
    else layers.push(<LineChart {...props} series={p.lines} />);
    if (p.overlays.length) {
      const axes = {
        xAxis: [{ ...numeric(x, false), position: "none" }],
        yAxis: [{ ...numeric(y, true), position: "none" }],
      };
      layers.push(
        <ScatterChart
          {...common}
          {...(axes as Omit<ScatterChartProps, "series">)}
          margin={frame}
          series={p.overlays}
        />,
      );
    }
  }
  return (
    <div
      style={`${box(dx + chart.left * scale, dy + chart.top * scale, w, h)};overflow:hidden;background-color:white;color:#17212b`}
    >
      {title > 0 && (
        <div style={`${box(0, 0, w, title)};text-align:center;font-size:16px;font-weight:600`}>
          {data.heading}
        </div>
      )}
      {layers.map((layer) => (
        <div
          style={box(
            data.legend === "left" ? legend : 0,
            title + (data.legend === "top" ? legend : 0),
            width,
            height,
          )}
        >
          {layer}
        </div>
      ))}
      {legend > 0 && (
        <div
          style={`${box(data.legend === "right" ? width : 0, data.legend === "bottom" ? title + height : title, side ? legend : w, side ? height : legend)};display:flex;flex-direction:${side ? "column" : "row"};justify-content:center;align-items:center;gap:${side && keys.length > 6 ? 2 : 10}px;font-size:12px`}
        >
          {keys}
        </div>
      )}
    </div>
  );
}
