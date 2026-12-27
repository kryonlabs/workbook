import type { ChartPlot } from "ziran/spreadsheet/workbook";

const palette = ["#16699c", "#c55328", "#218166", "#8056ae", "#bd8022", "#bd4270"];
const ink = "#21394c";

export function extendedPlot(kind: string) {
  return ["funnel", "histogram", "pareto", "boxWhisker", "treemap", "sunburst"].includes(kind);
}

function numbers(values: (number | null)[]) {
  const result: number[] = [];
  for (const n of values) if (n != null && Number.isFinite(n)) result.push(n);
  return result;
}

function median(sorted: number[], first: number, end: number) {
  const mid = (first + end) / 2;
  return (sorted[Math.floor(mid)] + sorted[Math.ceil(mid) - 1]) / 2;
}

export function boxSummary(values: number[], inclusive: boolean) {
  const sorted = values.slice().sort((a, b) => a - b);
  const n = sorted.length;
  const half = Math.max(1, inclusive ? Math.ceil(n / 2) : Math.floor(n / 2));
  const q1 = median(sorted, 0, half), q3 = median(sorted, n - half, n);
  const fence = 1.5 * (q3 - q1);
  const inside = sorted.filter(v => v >= q1 - fence && v <= q3 + fence);
  return { q1, q3, middle: median(sorted, 0, n), low: inside[0], high: inside[inside.length - 1],
    mean: sorted.reduce((sum, v) => sum + v, 0) / n,
    outliers: sorted.filter(v => v < q1 - fence || v > q3 + fence) };
}

function label(v: number) {
  return String(Math.round(v * 100) / 100);
}

// Excel's automatic width uses Scott's normal reference rule. Bound the
// number of empty bins generated for very narrow explicit widths.
export function histogram(values: number[], plot: ChartPlot) {
  let lo = Infinity, hi = -Infinity, mean = 0, sum = 0, n = 0;
  for (const value of values) {
    lo = Math.min(lo, value);
    hi = Math.max(hi, value);
    const delta = value - mean;
    mean += delta / ++n;
    sum += delta * (value - mean);
  }
  if (!n) return [];
  const automatic = 3.5 * Math.sqrt(sum / Math.max(1, n - 1)) / Math.pow(n, 1 / 3);
  const width = plot.binWidth || (plot.binCount ? (hi - lo) / plot.binCount : automatic) || 1;
  const count = Math.max(1, Math.ceil((hi - lo) / width));
  if (!Number.isFinite(count) || count > 65536) return [];
  const bins = [];
  for (let i = 0; i < count; i++) {
    const start = lo + i * width, end = start + width;
    bins.push({ name: `${i && !plot.leftClosed ? "(" : "["}${label(start)}, ${label(end)}${plot.leftClosed && i + 1 < count ? ")" : "]"}`, count: 0 });
  }
  for (const value of values) {
    const x = (value - lo) / width;
    const index = plot.leftClosed ? Math.floor(x) : Math.ceil(x) - 1;
    bins[Math.max(0, Math.min(count - 1, index))].count++;
  }
  if (plot.kind === "pareto") bins.sort((a, b) => b.count - a.count);
  return bins;
}

export function extendedLayer(plot: ChartPlot, width: number, height: number) {
  const nodes: JSX.Element[] = [];
  const rows = plot.series, row = rows[0];
  const w = width - 60, h = height - 44;
  const x = 38, y = 12;
  function path(d: string, fill: string, stroke = "none") {
    nodes.push(<path d={d} fill={fill} stroke={stroke} stroke-width={1.5} />);
  }
  function rect(left: number, top: number, wide: number, tall: number, color: string) {
    path(`M${left} ${top}h${wide}v${tall}h${-wide}Z`, color);
  }
  function text(left: number, top: number, value: string, color = ink) {
    nodes.push(<text x={left} y={top} textAnchor="middle" font-size={11} fill={color}>{value}</text>);
  }
  if (!row || w <= 0 || h <= 0) return <svg width={width} height={height} />;
  const values = numbers(row.values);
  if (plot.kind === "histogram" || plot.kind === "pareto") {
    const bins = histogram(values, plot);
    const peak = bins.reduce((max, bin) => Math.max(max, bin.count), 1);
    const step = w / Math.max(1, bins.length);
    let cumulative = 0, line = "";
    for (let i = 0; i < bins.length; i++) {
      const bin = bins[i], bar = h * bin.count / peak, center = x + step * (i + 0.5);
      rect(x + i * step, y + h - bar, Math.max(step * .9, step - 1), bar, palette[0]);
      if (i % Math.max(1, Math.ceil(72 / step)) === 0) text(center, y + h + 16, bin.name);
      cumulative += bin.count;
      if (plot.kind === "pareto") line += `${i ? "L" : "M"}${center} ${y + h * (1 - cumulative / values.length)}`;
    }
    text(18, y + 5, String(peak));
    text(18, y + h, "0");
    if (line) {
      path(line, "none", palette[1]);
      text(width - 18, y, "100%");
    }
  } else if (plot.kind === "boxWhisker") {
    const groups = rows.map(r => numbers(r.values));
    let lo = Infinity, hi = -Infinity;
    for (const group of groups) for (const v of group) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!Number.isFinite(lo)) return <svg width={width} height={height} />;
    if (hi === lo) { hi++; lo--; }
    const pos = (v: number) => y + h * (hi - v) / (hi - lo);
    const step = w / groups.length;
    text(18, y + 4, label(hi));
    text(18, y + h, label(lo));
    for (let i = 0; i < groups.length; i++) {
      if (!groups[i].length) continue;
      const b = boxSummary(groups[i], !!plot.inclusiveQuartiles);
      const center = x + (i + .5) * step, half = step * .26, color = palette[i % palette.length];
      path(`M${center} ${pos(b.high)}V${pos(b.low)}`, "none", ink);
      for (const v of [b.low, b.high]) path(`M${center - half / 2} ${pos(v)}h${half}`, "none", ink);
      rect(center - half, pos(b.q3), 2 * half, Math.max(1, pos(b.q1) - pos(b.q3)), color);
      path(`M${center - half} ${pos(b.middle)}h${2 * half}`, "none", "#ffffff");
      path(`M${center - 3} ${pos(b.mean) - 3}l6 6m0 -6l-6 6`, "none", ink);
      for (const v of b.outliers) rect(center - 2, pos(v) - 2, 4, 4, color);
      text(center, y + h + 16, rows[i].name || String(i + 1));
    }
  } else {
    const parts = [];
    for (let i = 0; i < row.values.length; i++) {
      const v = row.values[i];
      if (v != null && Number.isFinite(v) && v > 0) parts.push({ value: v, name: row.labels[i] || String(i + 1) });
    }
    const total = parts.reduce((sum, p) => sum + p.value, 0);
    const max = parts.reduce((peak, p) => Math.max(peak, p.value), 0);
    let start = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], share = part.value / total, color = palette[i % palette.length];
      if (plot.kind === "funnel") {
        const step = h / parts.length, wide = w * part.value / max;
        rect(x + (w - wide) / 2, y + i * step, wide, step * .9, palette[0]);
        if (step > 14) {
          text(x / 2, y + (i + .45) * step + 4, part.name);
          if (wide > 30) text(x + w / 2, y + (i + .45) * step + 4, label(part.value), "white");
        }
      } else if (plot.kind === "treemap") {
        rect(x + w * start, y, w * share, h, color);
        if (w * share > 28) text(x + w * (start + share / 2), y + h / 2, part.name, "white");
      } else {
        const r = Math.min(w, h) / 2, cx = x + w / 2, cy = y + h / 2;
        let d = `M${cx} ${cy}`;
        const steps = Math.ceil(share * 96);
        for (let j = 0; j <= steps; j++) {
          const a = (start + share * j / steps) * Math.PI * 2;
          d += `L${cx + r * Math.sin(a)} ${cy - r * Math.cos(a)}`;
        }
        path(d + "Z", color, "white");
        const mid = (start + share / 2) * Math.PI * 2;
        if (share > .08) text(cx + r * .65 * Math.sin(mid), cy - r * .65 * Math.cos(mid), part.name, "white");
      }
      start += share;
    }
  }
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>{nodes}</svg>;
}
