import { extendedLayer, extendedPlot } from "./chart-ex";
import type { ChartPlot, ChartAxis } from "ziran/spreadsheet/workbook";

export function specialPlot(p: ChartPlot) {
  return extendedPlot(p.kind) || p.kind === "waterfall" || p.kind === "stock" || p.kind === "surface" || p.kind === "surface3d";
}

interface Vertex {
  x: number;
  y: number;
  z: number;
}

// Sutherland–Hodgman clipping, using the scalar height as the plane coordinate.
// Triangulating each grid cell makes the contours linear inside each triangle.
function clip(points: Vertex[], level: number, above: boolean) {
  const result: Vertex[] = [];
  let a = points[points.length - 1];
  for (const b of points) {
    const inside = b.z >= level === above;
    if ((a.z >= level === above) !== inside) {
      const t = (level - a.z) / (b.z - a.z);
      result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: level });
    }
    if (inside) result.push(b);
    a = b;
  }
  return result;
}

const bands = ["#245292", "#2889ac", "#34b49a", "#a5c955", "#edb64a", "#cf542c"];
const ink = "#21394c";
function label(n: number) {
  return String(Math.round(n * 100) / 100);
}

export function specialLayer(
  plot: ChartPlot,
  axes: ChartAxis[],
  width: number,
  height: number,
  key: (label: string, color: string) => void,
) {
  if (extendedPlot(plot.kind)) return extendedLayer(plot, width, height);
  const rows = plot.series,
    stock = plot.kind === "stock",
    projected = plot.kind === "surface3d";
  const xAxis = axes.find((a) => a.name === (plot.second ? "x2" : "x"));
  const yAxis = axes.find((a) => a.name === (plot.second ? "y2" : "y"));
  const nodes: JSX.Element[] = [];
  const left = 44,
    top = 14,
    w = width - left - 20,
    h = height - top - 30;
  let low = Infinity,
    high = -Infinity,
    count = 0;
  const waterfall = plot.kind === "waterfall";
  const totals: string[] = [];
  if (waterfall && rows.length) {
    for (const point of rows[0].points) totals[point.index] = point.color;
  }
  let total = 0;
  if (waterfall) low = high = 0;
  for (const row of rows) {
    count = Math.max(count, row.values.length);
    for (let i = 0; i < row.values.length; i++) {
      const v = row.values[i];
      if (v != null && Number.isFinite(v)) {
        if (waterfall) total = totals[i] ? v : total + v;
        const value = waterfall ? total : v;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
  }
  low = yAxis?.minimum ?? low;
  high = yAxis?.maximum ?? high;
  if (low === high) {
    low--;
    high++;
  }
  const fraction = (z: number) => {
    const t = yAxis?.logarithmic ? Math.log(z / low) / Math.log(high / low) : (z - low) / (high - low);
    return yAxis?.reversed ? 1 - t : t;
  };
  function path(d: string, stroke: string, fill = "none", weight = 1) {
    nodes.push(<path d={d} stroke={stroke} stroke-width={weight} fill={fill} />);
  }
  function text(x: number, y: number, value: string) {
    nodes.push(
      <text x={x} y={y} textAnchor="middle" font-size={11} fill={ink}>
        {value}
      </text>,
    );
  }
  if (waterfall && count && w > 0 && h > 0) {
    const step = w / count;
    const y = (v: number) => top + h * (1 - fraction(v));
    path(`M${left} ${y(0)}h${w}`, ink);
    text(left / 2, top + 4, label(high));
    text(left / 2, top + h, label(low));
    total = 0;
    let previous = left;
    for (let i = 0; i < count; i++) {
      const x = left + (i + 0.15) * step;
      if (i % Math.max(1, Math.ceil(44 / step)) === 0)
        text(x + step * 0.35, top + h + 18, rows[0].labels[i] || String(i + 1));
      const delta = rows[0].values[i];
      if (delta == null || !Number.isFinite(delta)) continue;
      const start = y(totals[i] ? 0 : total);
      total = totals[i] ? delta : total + delta;
      const end = y(total);
      const color = totals[i] || (delta < 0 ? "#c55328" : "#16699c");
      if (previous > left) path(`M${previous} ${totals[i] ? end : start}H${x}`, "#8495a6");
      previous = x + step * 0.7;
      path(`M${x} ${start}H${previous}V${end}H${x}Z`, color, color);
      if (rows[0].showValues && step > 25) text(x + step * .35, end + (end <= start ? -3 : 12), label(delta));
    }
  } else if (waterfall) {
    return <svg width={width} height={height} />;
  } else if (stock) {
    // HLC and OHLC use the exchange convention of open on the left, close on the right.
    if (rows.length !== 3 && rows.length !== 4) throw new Error("Expected HLC or OHLC series");
    const first = rows.length - 3,
      step = w / count,
      tick = Math.min(10, step * 0.32);
    const y = (v: number) => top + h * (1 - fraction(v));
    if (!yAxis?.hidden) {
      path(`M${left} ${top}v${h}`, ink);
      for (let i = 0; i <= 4; i++) {
        const z = yAxis?.logarithmic ? low * Math.pow(high / low, i / 4) : low + ((high - low) * i) / 4;
        if (yAxis?.grid) path(`M${left} ${y(z)}h${w}`, "#dbe4ed");
        text(left / 2, y(z) + 4, label(z));
      }
    }
    if (!xAxis?.hidden) path(`M${left} ${top + h}h${w}`, ink);
    for (let i = 0; i < count; i++) {
      const x = left + step * (xAxis?.reversed ? count - i - 0.5 : i + 0.5);
      if (!xAxis?.hidden && i % Math.max(1, Math.ceil(40 / step)) === 0)
        text(x, top + h + 18, rows[0].labels[i] ?? String(i + 1));
      const open = first ? rows[0].values[i] : null,
        hi = rows[first].values[i],
        lo = rows[first + 1].values[i],
        close = rows[first + 2].values[i];
      if (hi == null || lo == null || close == null || (first && open == null)) continue;
      const color = open == null ? rows[first + 2].color || ink : close >= open ? "#168264" : "#bf432e";
      path(
        `M${x} ${y(hi)}V${y(lo)}M${x} ${y(close)}h${tick}` +
          (open == null ? "" : `M${x} ${y(open)}h${-tick}`),
        color,
        "none",
        2,
      );
    }
    if (first) {
      key("Up", "#168264");
      key("Down", "#bf432e");
    } else key(rows[2].name, rows[2].color || ink);
  } else {
    const level = (i: number) => low + ((high - low) * i) / bands.length;
    const point = (v: Vertex) => {
      const u = (xAxis?.reversed ? count - 1 - v.x : v.x) / (count - 1),
        depth = v.y / (rows.length - 1);
      // Oblique parallel projection. Draw back rows before the nearer faces.
      const x = projected ? u * 0.74 + (1 - depth) * 0.26 : u;
      const y = projected ? 0.6 * (1 - fraction(v.z)) + 0.4 * depth : depth;
      return `${left + w * x} ${top + h * y}`;
    };
    const polygon = (vs: Vertex[]) => "M" + vs.map(point).join("L") + "Z";
    if (plot.filled) {
      for (let k = 0; k < bands.length; k++) key(label(level(k)) + "–" + label(level(k + 1)), bands[k]);
    } else if (!projected) {
      for (let k = 1; k < bands.length; k++) key(label(level(k)), bands[k]);
    }
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < count - 1; i++) {
        const cell: Vertex[] = [];
        for (const offset of [0, 1, 3, 2]) {
          const x = i + (offset % 2),
            y = j + Math.floor(offset / 2),
            z = rows[y].values[x];
          if (z != null && Number.isFinite(z)) cell.push({ x, y, z });
        }
        if (cell.length !== 4) continue;
        if (projected && !plot.filled) {
          path(polygon(cell), ink, "white");
          continue;
        }
        for (const tri of [
          [cell[0], cell[1], cell[2]],
          [cell[0], cell[2], cell[3]],
        ]) {
          for (let k = 0; k < bands.length; k++) {
            const lower = k ? clip(tri, level(k), true) : tri;
            if (plot.filled) {
              const part = k === bands.length - 1 ? lower : clip(lower, level(k + 1), false);
              if (part.length >= 3) path(polygon(part), bands[k], bands[k], 0.6);
            } else if (k) {
              const edge = lower.filter((v) => v.z === level(k));
              if (edge.length >= 2)
                path(`M${point(edge[0])}L${point(edge[edge.length - 1])}`, bands[k], "none", 1.6);
            }
          }
        }
        if (projected) path(polygon(cell), ink);
      }
    if (!xAxis?.hidden && count > 1)
      for (let i = 0; i < count; i += Math.max(1, Math.ceil((50 * count) / w)))
        text(
          left + (w * (projected ? 0.74 : 1) * (xAxis?.reversed ? count - 1 - i : i)) / (count - 1),
          top + h + 18,
          rows[0].labels[i] ?? String(i + 1),
        );
    if (!projected && rows.length > 1)
      for (let j = 0; j < rows.length; j += Math.max(1, Math.ceil((18 * rows.length) / h)))
        text(left / 2, top + (h * j) / (rows.length - 1) + 3, rows[j].name);
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {nodes}
    </svg>
  );
}
