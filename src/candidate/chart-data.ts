import type { ChartPlot, ChartSeries, SheetChart } from "ziran/spreadsheet/workbook";
import type {
  BarSeries,
  LineSeries,
  PieItem,
  PieSeries,
  RadarSeries,
  ScatterItem,
  ScatterSeries
} from "ziran/charts/x-charts";

export interface Trend {
  x: number[];
  y: number[];
}

function visibleBubble(series: ChartSeries, index: number): boolean {
  const size = series.sizes[index];
  return size != null && size > 0 && Number.isFinite(size) &&
    Number.isFinite(series.x[index]) && Number.isFinite(series.values[index]);
}

// Ordinary least squares with centered sums (Welford's online recurrence).
// Category positions include blanks. A scatter point needs both coordinates.
export function linearTrend(series: ChartSeries, numericX: boolean, bubbles = false): Trend | null {
  let count = 0,
    meanX = 0,
    meanY = 0,
    xx = 0,
    xy = 0;
  let low = Infinity,
    high = -Infinity;
  for (let i = 0; i < series.values.length; i++) {
    if (bubbles && !visibleBubble(series, i)) continue;
    const x = numericX ? series.x[i] : i + 1;
    const y = series.values[i];
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    low = Math.min(low, x);
    high = Math.max(high, x);
    count++;
    const dx = x - meanX;
    meanX += dx / count;
    meanY += (y - meanY) / count;
    xx += dx * (x - meanX);
    xy += dx * (y - meanY);
  }
  if (count < 2 || xx <= 0) return null;
  const slope = xy / xx;
  const first = meanY + slope * (low - meanX);
  const last = meanY + slope * (high - meanX);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  return { x: [low, high], y: [first, last] };
}

export interface PlotData {
  plot: ChartPlot;
  bars: BarSeries[];
  lines: LineSeries[];
  scatter: ScatterSeries[];
  pies: PieSeries[];
  radar: RadarSeries[];
  trends: (Trend | null)[];
  overlays: ScatterSeries[];
}

// Keep plot order and the source metadata for placement, legends and axes.
function plotData(plot: ChartPlot, position: number, maxRadius: number): PlotData {
  const data: PlotData = {
    plot,
    bars: [],
    lines: [],
    scatter: [],
    pies: [],
    radar: [],
    trends: [],
    overlays: []
  };
  const kind = plot.kind;
  const numeric = kind === "scatter" || kind === "bubbles";
  const bubbles = kind === "bubbles";
  // One area scale across all series in this plot.
  let maxSize = 0;
  if (bubbles) {
    for (const series of plot.series) {
      for (let j = 0; j < series.values.length; j++) {
        const size = series.sizes[j];
        if (size != null && visibleBubble(series, j)) maxSize = Math.max(maxSize, size);
      }
    }
  }
  for (let i = 0; i < plot.series.length; i++) {
    const source = plot.series[i];
    const id = String(position) + "-" + String(i);
    const label = source.name;
    const color = source.color || undefined;
    const xAxisId = plot.second ? "x2" : "x";
    const yAxisId = plot.second ? "y2" : "y";
    const stack = plot.grouping ? String(position) : undefined;
    const stackOffset = plot.grouping === "percent" ? "expand" : undefined;
    const trend = source.trend === "linear" ? linearTrend(source, numeric, bubbles) : null;
    data.trends.push(trend);
    if (trend && (numeric || kind === "bars" || kind === "columns" || kind === "lines" || kind === "areas")) {
      const endpoints: ScatterItem[] = [];
      for (let j = 0; j < 2; j++) {
        const x = trend.x[j], y = trend.y[j];
        endpoints.push(kind === "bars" ? { x: y, y: x } : { x, y });
      }
      data.overlays.push({
        id: id + "-trend", color, xAxisId, yAxisId, line: true, markerSize: 0, data: endpoints
      });
    }
    if (kind === "bars" || kind === "columns") {
      data.bars.push({
        id,
        label,
        color,
        xAxisId,
        yAxisId,
        stack,
        stackOffset,
        data: source.values,
        layout: kind === "bars" ? "horizontal" : "vertical",
        barLabel: source.showValues ? "value" : undefined
      });
    } else if (kind === "lines" || kind === "areas") {
      data.lines.push({
        id,
        label,
        color,
        xAxisId,
        yAxisId,
        stack,
        stackOffset,
        data: source.values,
        area: kind === "areas",
        showMark: source.markers,
        curve: source.smooth ? "natural" : "linear"
      });
    } else if (numeric) {
      const points: ScatterItem[] = [];
      const line = !bubbles && source.line;
      for (let j = 0; j < source.values.length; j++) {
        const x = source.x[j], y = source.values[j];
        if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) {
          // Charts breaks a path at nonfinite coordinates.
          if (line) points.push({ id: j, x: NaN, y: NaN });
          continue;
        }
        if (bubbles) {
          const z = source.sizes[j];
          if (z == null || !visibleBubble(source, j)) continue;
          points.push({ id: j, x, y, z, radius: maxRadius * Math.sqrt(z / maxSize) });
        } else {
          points.push({ id: j, x, y });
        }
      }
      data.scatter.push({
        id, label, color, xAxisId, yAxisId, data: points, line,
        markerSize: !bubbles && !source.markers ? 0 : undefined
      });
    } else if (kind === "pie" || kind === "ring") {
      const slices: PieItem[] = [];
      const colors: Record<number, string> = {};
      for (const point of source.points) colors[point.index] = point.color;
      for (let j = 0; j < source.values.length; j++) {
        const value = source.values[j];
        if (value == null) continue;
        slices.push({ id: j, value, label: source.labels[j], color: colors[j] });
      }
      const hole = kind === "ring" ? plot.hole : 0;
      const width = (1 - hole) / plot.series.length;
      data.pies.push({
        id,
        data: slices,
        color,
        startAngle: plot.angle,
        endAngle: plot.angle + 360,
        innerRadius: String((hole + i * width) * 100) + "%",
        outerRadius: String((hole + (i + 1) * width) * 100) + "%",
        arcLabel: source.showValues ? "value" : undefined
      });
    } else if (kind === "radar") {
      data.radar.push({
        id,
        label,
        color,
        data: source.values,
        fillArea: plot.filled,
        hideMark: !source.markers
      });
    } else {
      throw new Error("Unknown spreadsheet plot " + kind);
    }
  }
  return data;
}

export function chartData(chart: SheetChart) {
  const plots: PlotData[] = [];
  // Limit the largest bubble diameter to one fifth of the shorter chart side.
  const maxRadius = Math.min(chart.right - chart.left, chart.bottom - chart.top) / 10;
  for (let i = 0; i < chart.plots.length; i++) plots.push(plotData(chart.plots[i], i, maxRadius));
  return { heading: chart.title, legend: chart.legend, axes: chart.axes, plots };
}
