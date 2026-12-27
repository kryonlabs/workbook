import { regionMap } from "./region-map";
import type { ChartPlot, ChartSeries } from "ziran/spreadsheet/workbook";

const palette = ["#16699c", "#c55328", "#218166", "#8056ae", "#bd8022", "#bd4270"];
const ink = "#21394c";

export function extendedPlot(kind: string) {
  return ["funnel", "histogram", "pareto", "boxWhisker", "treemap", "sunburst", "regionMap"].includes(kind);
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
  const low = plot.underflow, high = plot.overflow;
  const left = !!plot.leftClosed;
  if (low != null) lo = low;
  if (high != null) hi = high;
  const automatic = 3.5 * Math.sqrt(sum / Math.max(1, n - 1)) / Math.pow(n, 1 / 3);
  const outside = (low != null ? 1 : 0) + (high != null ? 1 : 0);
  const requested = plot.binCount ? Math.max(1, plot.binCount - outside) : 0;
  const width = plot.binWidth || (requested ? (hi - lo) / requested : automatic) || 1;
  const count = hi < lo ? 0 : requested || Math.max(1, Math.ceil((hi - lo) / width));
  if (!Number.isFinite(count) || count > 65536 || !Number.isFinite(width)) return [];
  const bins = [];
  if (low != null) bins.push({ name: `${left ? "<" : "≤"} ${label(low)}`, count: 0 });
  const offset = bins.length;
  for (let i = 0; i < count; i++) {
    const start = lo + i * width;
    const end = high != null && i + 1 === count ? high : start + width;
    const open = !left && (i > 0 || low != null);
    const closed = !left || (high == null && i + 1 === count);
    bins.push({ name: `${open ? "(" : "["}${label(start)}, ${label(end)}${closed ? "]" : ")"}`, count: 0 });
  }
  if (high != null) bins.push({ name: `${left ? "≥" : ">"} ${label(high)}`, count: 0 });
  for (const value of values) {
    if (low != null && (left ? value < low : value <= low)) bins[0].count++;
    else if (high != null && (left ? value >= high : value > high)) bins[bins.length - 1].count++;
    else {
      const x = (value - lo) / width;
      const index = left ? Math.floor(x) : Math.ceil(x) - 1;
      bins[offset + Math.max(0, Math.min(count - 1, index))].count++;
    }
  }
  if (plot.kind === "pareto") bins.sort((a, b) => b.count - a.count);
  return bins;
}

export function categories(row: ChartSeries, pareto: boolean) {
  const groups: { name: string; count: number }[] = [];
  const index: Record<string, number> = {};
  for (let i = 0; i < row.values.length; i++) {
    const value = row.values[i];
    if (value == null || !Number.isFinite(value)) continue;
    const name = row.labels[i] || "", key = "$" + name;
    if (index[key] == null) {
      index[key] = groups.length;
      groups.push({ name, count: 0 });
    }
    groups[index[key]].count += value;
  }
  if (pareto) groups.sort((a, b) => b.count - a.count);
  return groups;
}

interface Branch {
  name: string;
  value: number;
  children: Branch[];
  byName: Record<string, Branch>;
}

// Worksheet category ranges arrive in row order. Blank ancestors continue the
// preceding group until a new parent starts. A blank leaf ends a shorter path.
export function hierarchy(row: ChartSeries) {
  const root: Branch = { name: "", value: 0, children: [], byName: {} };
  const levels = row.values.length ? Math.max(1, row.labels.length / row.values.length) : 1;
  if (!Number.isInteger(levels) || levels > 64) return { root, levels: 0 };
  const names: string[] = [];
  for (let i = 0; i < row.values.length; i++) {
    const value = row.values[i];
    for (let j = 0; j < levels; j++) {
      const name = row.labels[i * levels + j];
      if (name && name !== "#N/A") {
        names.length = j;
        names[j] = name;
      } else if (j === levels - 1) names[j] = "";
    }
    if (value == null || !Number.isFinite(value) || value <= 0) continue;
    let parent = root;
    root.value += value;
    for (let j = 0; j < levels; j++) {
      const name = names[j] || (j === 0 ? String(i + 1) : "");
      if (!name) continue;
      const key = "$" + name;
      let child = parent.byName[key];
      if (!child) {
        child = { name, value: 0, children: [], byName: {} };
        parent.byName[key] = child;
        parent.children.push(child);
      }
      child.value += value;
      parent = child;
    }
  }
  return { root, levels };
}

export function extendedLayer(plot: ChartPlot, width: number, height: number) {
  if (plot.kind === "regionMap") return regionMap(plot, width, height);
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
    const bins = plot.aggregate ? categories(row, plot.kind === "pareto") : histogram(values, plot);
    const total = bins.reduce((sum, bin) => sum + bin.count, 0);
    const minimum = bins.reduce((min, bin) => Math.min(min, bin.count), 0);
    const peak = bins.reduce((max, bin) => Math.max(max, bin.count), 1);
    const step = w / Math.max(1, bins.length), scale = h / (peak - minimum);
    let cumulative = 0, line = "";
    for (let i = 0; i < bins.length; i++) {
      const bin = bins[i], bar = scale * bin.count, center = x + step * (i + 0.5);
      rect(x + i * step, y + peak * scale - Math.max(0, bar), Math.max(step * .9, step - 1), Math.abs(bar), palette[0]);
      if (i % Math.max(1, Math.ceil(72 / step)) === 0) text(center, y + h + 16, bin.name);
      cumulative += bin.count;
      if (plot.kind === "pareto" && total > 0 && minimum >= 0) line += `${i ? "L" : "M"}${center} ${y + h * (1 - cumulative / total)}`;
    }
    text(18, y + 5, String(peak));
    text(18, y + h, label(minimum));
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
  } else if (plot.kind === "funnel") {
    const max = values.reduce((peak, v) => Math.max(peak, v), 0);
    const step = h / Math.max(1, row.values.length);
    for (let i = 0; i < row.values.length; i++) {
      const v = row.values[i];
      if (v == null || v <= 0 || !Number.isFinite(v)) continue;
      const wide = w * v / max;
      rect(x + (w - wide) / 2, y + i * step, wide, step * .9, palette[0]);
      if (step > 14) {
        text(x / 2, y + (i + .45) * step + 4, row.labels[i] || String(i + 1));
        if (wide > 30) text(x + w / 2, y + (i + .45) * step + 4, label(v), "white");
      }
    }
  } else {
    const { root, levels } = hierarchy(row);
    const radius = Math.min(w, h) / 2, cx = x + w / 2, cy = y + h / 2;
    function draw(parent: Branch, depth: number, start: number, span: number,
                  left: number, top: number, wide: number, tall: number, shade: number) {
      let offset = 0;
      for (let i = 0; i < parent.children.length; i++) {
        const part = parent.children[i], share = part.value / parent.value;
        const tint = shade + i, color = palette[tint % palette.length];
        const from = start + offset * span, arc = share * span;
        if (plot.kind === "treemap") {
          const across = wide >= tall;
          const px = left + (across ? wide * offset : 0), py = top + (across ? 0 : tall * offset);
          const pw = across ? wide * share : wide, ph = across ? tall : tall * share;
          const header = part.children.length && ph >= 28 ? 14 : 0;
          rect(px, py, Math.max(0, pw - 1), Math.max(0, ph - 1), color);
          if (pw > 6 * part.name.length && ph > 13 && (header || !part.children.length))
            text(px + pw / 2, py + (header || ph) / 2 + 4, part.name, "white");
          if (pw > 4 && ph > header + 4) draw(part, depth + 1, from, arc, px + 1, py + header + 1, pw - 3, ph - header - 3, tint + 1);
        } else {
          const inner = radius * depth / levels, outer = radius * (depth + 1) / levels;
          const steps = Math.max(1, Math.ceil(arc * 96));
          let d = "";
          for (let j = 0; j <= steps * 2 + 1; j++) {
            const r = j <= steps ? outer : inner;
            const a = (from + arc * (j <= steps ? j : steps * 2 + 1 - j) / steps) * Math.PI * 2;
            d += `${j ? "L" : "M"}${cx + r * Math.sin(a)} ${cy - r * Math.cos(a)}`;
          }
          path(d + "Z", color, "white");
          const mid = (from + arc / 2) * Math.PI * 2, r = (inner + outer) / 2;
          if (outer - inner > 12 && arc * 6 * r > part.name.length * 7)
            text(cx + r * Math.sin(mid), cy - r * Math.cos(mid) + 4, part.name, "white");
          draw(part, depth + 1, from, arc, left, top, wide, tall, tint + 1);
        }
        offset += share;
      }
    }
    draw(root, 0, 0, 1, x, y, w, h, 0);
  }
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>{nodes}</svg>;
}
