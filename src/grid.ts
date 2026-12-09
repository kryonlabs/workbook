// Grid metrics and colors, ported from the legacy grid module. Sizes are
// CSS pixels; colors pack as 0xRRGGBBAA in the documents and as CSS strings
// in the view.

export const ColumnWidth = 96;
export const RowHeight = 22;
export const HiddenRowHeight = 6;
export const HeaderHeight = 24;
export const RowHeaderWidth = 40;
export const TabsHeight = 28;
export const FormulaTop = 32;
export const FormulaHeight = 26;
export const ToolbarHeight = 32;
export const MenuBarHeight = 26;
export const StatusBarHeight = 20;

/** 0xRRGGBBAA to a CSS color string. */
export function packedToCss(packed: number): string {
  const value = packed >>> 0;
  const r = (value >>> 24) & 255;
  const g = (value >>> 16) & 255;
  const b = (value >>> 8) & 255;
  const a = value & 255;
  return (
    "rgba(" + String(r) + "," + String(g) + "," + String(b) + "," + alphaText(a) + ")"
  );
}

/** Ink that reads on a fill, from the legacy luma rule. */
export function inkOn(red: number, green: number, blue: number): string {
  const luma = (red * 299 + green * 587 + blue * 114) / 1000;
  return luma < 140 ? "rgb(248,250,252)" : "rgb(17,24,39)";
}

function alphaText(a: number): string {
  // Two decimal places without toFixed.
  const hundred = Math.round((a / 255) * 100);
  const whole = Math.floor(hundred / 100);
  const part = hundred % 100;
  return String(whole) + "." + (part < 10 ? "0" : "") + String(part);
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function inside(x: number, y: number, rect: Rect): boolean {
  return (
    x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height
  );
}
