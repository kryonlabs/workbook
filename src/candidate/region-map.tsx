import type { ChartPlot } from "ziran/spreadsheet/workbook";

const ramp = ["#cce8ef", "#92ccdc", "#50a8c5", "#247ead", "#164e80"];

// The engine has already decoded the embedded boundaries. Only the join to
// worksheet labels and the color scale change when cells are edited.
export function regionMap(plot: ChartPlot, width: number, height: number) {
  const row = plot.series[0];
  const paths: { name: string; d: string }[] = [];
  const aliases: Record<string, string> = {};
  const values: Record<string, number> = {};
  const credits: string[] = [];
  let x = 0, y = 0, w = 0, h = 0;
  for (const line of (plot.geography || "").split("\n")) {
    const fields = line.split("\t");
    const name = fields[1];
    if (!name) continue;
    if (fields[0] === "a") aliases["$" + name] = fields[2];
    if (fields[0] === "c" && !credits.includes(name)) credits.push(name);
    if (fields[0] === "p" && fields[2]) paths.push({ name, d: fields[2] });
    if (fields[0] === "b") {
      x = Number(name); y = Number(fields[2]); w = Number(fields[3]); h = Number(fields[4]);
    }
  }
  const credit = credits.join(" · ");
  const footer = credit ? 26 : 14;
  if (!row || !(w > 0 && h > 0) || width < 10 || height <= footer + 4)
    return <svg width={width} height={height} />;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < row.values.length; i++) {
    const v = row.values[i], name = row.labels[i];
    if (!name || v == null || !Number.isFinite(v)) continue;
    values["$" + (aliases["$" + name] || name)] = v;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  const unit = Math.max(w / (width - 6), h / (height - footer - 4));
  const cx = x + w / 2, bottom = y + h / 2 + (height - footer) * unit / 2;
  const box = `${cx - width * unit / 2} ${bottom - (height - footer) * unit} ${width * unit} ${height * unit}`;
  const land: JSX.Element[] = [], colored: JSX.Element[] = [];
  for (const path of paths) {
    const v = values["$" + path.name];
    const color = v == null ? "#dce4ea" : ramp[min === max ? 2 : Math.round(4 * (v - min) / (max - min))];
    const layer = v == null ? land : colored;
    layer.push(<path d={path.d} fill={color} stroke="#ffffff" stroke-width={unit * .6} />);
  }
  return (
    <svg width={width} height={height} viewBox={box}>
      {land}{colored}
      {min <= max ? <text x={cx} y={bottom + 10 * unit} textAnchor="middle" font-size={10 * unit} fill="#164e80">
        {min === max ? String(min) : `${min} – ${max}`}
      </text> : null}
      {credit ? <text x={cx} y={bottom + 22 * unit} textAnchor="middle"
        font-size={Math.min(9, width * 1.6 / credit.length) * unit} fill="#384d5c">{credit}</text> : null}
    </svg>
  );
}
