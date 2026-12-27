// Workbook v1 storage (Android sheet arrays and browser-localstorage envelopes).
// The public browser-host.js schema stores editor input, not displayed results.
import { parseJson } from "ziran";
import {
  openWorkbook,
  type Workbook,
  type CellStyle,
  type MergeRange,
  type SheetObject,
  type TabColor,
  type AxisSpan
} from "ziran/spreadsheet/workbook";
import { encodeUtf8 } from "ziran/text/utf8";

type Style = Partial<Omit<CellStyle, "format">> & { format?: number; digits?: number };
interface Cell {
  row: number;
  column: number;
  text: string;
  style?: Style;
}
interface Sheet {
  name: string;
  visible?: boolean;
  cells: Record<string, Cell>;
  hidden?: Record<string, boolean>;
  hiddenColumns?: Record<string, boolean>;
  widths?: Record<string, number>;
  heights?: Record<string, number>;
  defaultWidth?: number;
  defaultHeight?: number;
  tabColor?: Partial<TabColor>;
  merges?: MergeRange[];
  objects?: SheetObject[];
}
interface Original {
  sheet: Sheet;
  text: Record<string, string>;
  styles: Record<string, string>;
}
interface LegacyBook extends Workbook {
  originals?: Record<string, Original>;
  envelope?: { name: string; sheets: Sheet[] };
}
const limit = 100000;
const horizontal: Record<string, string> = {
  2: "LEFT",
  4: "RIGHT",
  8: "CENTER",
  16: "FILL",
  32: "JUSTIFY",
  64: "CENTER_ACROSS_SELECTION",
  128: "DISTRIBUTED"
};
const vertical: Record<string, string> = {
  1: "TOP",
  2: "BOTTOM",
  4: "CENTER",
  8: "JUSTIFY",
  16: "DISTRIBUTED"
};

function requireValid(ok: boolean): void {
  if (!ok) throw new Error("Invalid or unrepresentable legacy workbook");
}
function index(n: number, end: number): number {
  requireValid(typeof n === "number" && n >= 0 && n < end && Math.floor(n) === n);
  return n;
}
function key(row: number, column: number): string {
  return String(index(row, 16777216) * 16384 + index(column, 16384));
}
function xml(value: string): string {
  requireValid(typeof value === "string" && !value.includes("\0"));
  return value.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;");
}
function color(value: number): string {
  index(value, 4294967296);
  const hex = "0123456789abcdef";
  const parts: string[] = [];
  for (const shift of [24, 16, 8]) {
    const byte = (value >>> shift) & 255;
    const pair = hex.charAt(byte >> 4) + hex.charAt(byte & 15);
    parts.push(pair + pair);
  }
  return parts.join(":");
}
function pattern(code: number, digits: number): string {
  index(digits, 16);
  const decimal = digits ? "." + "000000000000000".slice(0, digits) : "";
  const patterns = [
    "General",
    "0" + decimal,
    "$#,##0" + decimal,
    "0" + decimal + "%",
    "yyyy-mm-dd",
    "#,##0" + decimal,
    "yyyy-mm-dd hh:mm:ss"
  ];
  return patterns[index(code - 520, patterns.length)];
}
function storedStyle(look: CellStyle): Style {
  const dot = look.format.indexOf(".");
  const digits =
    dot < 0 ? 0 : look.format.length - dot - (look.format.endsWith("%") ? 2 : 1);
  for (let code = 520; code <= 526; code++) {
    if (pattern(code, digits) === look.format) {
      const style: Style = { ...look, format: code };
      if (code !== 520 && code !== 524 && code !== 526) style.digits = digits;
      return style;
    }
  }
  throw new Error("The legacy format cannot store " + look.format);
}

// Use Spreadsheet's Gnumeric XML reader for the full style and dimension model.
// No cell input passes through XML. setCell handles typed input after all sheets exist.
function region(row: number, col: number, s: Style): string {
  const size = s.fontSize ?? 10;
  requireValid(typeof size === "number" && size >= 1 && size <= 1000);
  const align = horizontal[String(index(s.alignH ?? 0, 129))] ?? "GENERAL";
  const valign = vertical[String(index(s.alignV ?? 2, 17))] ?? "BOTTOM";
  const format = pattern(s.format ?? 520, s.digits ?? 2);
  const script = s.script ?? 0;
  requireValid(script === 0 || script === 1 || script === -1);
  let attrs = s.hasBg ? ` Shade="1" Back="${color(s.bgRgba!)}"` : "";
  if (s.hasFg) attrs += ` Fore="${color(s.fgRgba!)}"`;
  let borders = "";
  const sides = ["Top", "Bottom", "Left", "Right"];
  const widths = [
    s.borderTopWidth,
    s.borderBottomWidth,
    s.borderLeftWidth,
    s.borderRightWidth
  ];
  const inks = [s.borderTopRgba, s.borderBottomRgba, s.borderLeftRgba, s.borderRightRgba];
  for (let i = 0; i < sides.length; i++) {
    if (widths[i])
      borders += `<${sides[i]} Style="${index(widths[i]!, 3)}" Color="${color(inks[i] ?? 255)}"/>`;
  }
  return (
    `<StyleRegion startRow="${row}" endRow="${row}" startCol="${col}" endCol="${col}">` +
    `<Style Format="${format}" HAlign="GNM_HALIGN_${align}" VAlign="GNM_VALIGN_${valign}"` +
    ` WrapText="${s.wrap ? 1 : 0}" Indent="${index(s.indent ?? 0, 32768)}"${attrs}>` +
    `<Font Unit="${size}" Bold="${s.bold ? 1 : 0}" Italic="${s.italic ? 1 : 0}"` +
    ` Underline="${s.underline ? 1 : 0}" StrikeThrough="${s.strike ? 1 : 0}" Script="${script}">` +
    xml(s.fontName ?? "Noto Sans") +
    "</Font><StyleBorder>" +
    borders +
    "</StyleBorder></Style></StyleRegion>"
  );
}
function axis(
  tag: string,
  unit: number,
  sizes: Record<string, number>,
  hidden: Record<string, boolean>
): string {
  requireValid(typeof unit === "number" && unit >= 0 && unit < 10000);
  const parts = [`<${tag}s DefaultSizePts="${unit}">`];
  requireValid(
    typeof sizes === "object" &&
      !Array.isArray(sizes) &&
      typeof hidden === "object" &&
      !Array.isArray(hidden)
  );
  const entries = Object.keys({ ...sizes, ...hidden });
  requireValid(entries.length <= limit);
  const positions = entries.map((k) => {
    requireValid(
      String(Number(k)) === k &&
        (hidden[k] === undefined || typeof hidden[k] === "boolean")
    );
    return index(Number(k), tag === "Row" ? 16777216 : 16384);
  });
  positions.sort((a, b) => a - b);
  for (const pos of positions) {
    const n = sizes[String(pos)] ?? 0;
    requireValid(typeof n === "number" && n >= 0 && n < 10000);
    parts.push(
      `<${tag}Info No="${pos}" Hidden="${hidden[String(pos)] ? 1 : 0}" Unit="${n}" HardSize="${n ? 1 : 0}"/>`
    );
  }
  return parts.join("") + `</${tag}s>`;
}
function metadata(sheets: Sheet[]): number[] {
  const parts = ['<Workbook xmlns="http://www.gnumeric.org/v10.dtd"><Sheets>'];
  let count = 0;
  const names: string[] = [];
  for (const sheet of sheets) {
    requireValid(
      !!sheet &&
        typeof sheet.name === "string" &&
        sheet.name.length > 0 &&
        !names.includes(sheet.name.toLowerCase()) &&
        typeof sheet.cells === "object" &&
        !!sheet.cells &&
        !Array.isArray(sheet.cells)
    );
    requireValid(sheet.visible === undefined || typeof sheet.visible === "boolean");
    requireValid(Array.isArray(sheet.merges ?? []) && Array.isArray(sheet.objects ?? []));
    names.push(sheet.name.toLowerCase());
    const tab = sheet.tabColor;
    let attrs = tab?.hasBg ? ` TabColor="${color(tab.bgRgba!)}"` : "";
    if (tab?.hasFg) attrs += ` TabTextColor="${color(tab.fgRgba!)}"`;
    if (sheet.visible === false) attrs += ' Visibility="GNM_SHEET_VISIBILITY_HIDDEN"';
    parts.push(`<Sheet${attrs}><Name>${xml(sheet.name)}</Name><Styles>`);
    for (const k of Object.keys(sheet.cells)) {
      const cell = sheet.cells[k];
      requireValid(
        ++count <= limit &&
          !!cell &&
          key(cell.row, cell.column) === k &&
          typeof cell.text === "string" &&
          !cell.text.includes("\0")
      );
      if (cell.style) {
        requireValid(typeof cell.style === "object" && !Array.isArray(cell.style));
        parts.push(region(cell.row, cell.column, cell.style));
      }
    }
    parts.push(
      "</Styles>",
      axis("Row", sheet.defaultHeight ?? 0, sheet.heights ?? {}, sheet.hidden ?? {}),
      axis("Col", sheet.defaultWidth ?? 0, sheet.widths ?? {}, sheet.hiddenColumns ?? {}),
      "<Cells/></Sheet>"
    );
  }
  parts.push("</Sheets></Workbook>");
  return encodeUtf8(parts.join(""));
}

export function openLegacyJson(raw: string): Workbook {
  requireValid(raw.length <= 16777216);
  const parsed = parseJson(raw);
  if (!parsed.ok || !parsed.value) throw new Error("Invalid workbook JSON");
  const data = parsed.value as Sheet[] | { name: string; sheets: Sheet[] };
  const sheets = Array.isArray(data) ? data : data.sheets;
  requireValid(Array.isArray(sheets) && sheets.length > 0 && sheets.length <= 64);
  const book: LegacyBook = openWorkbook(metadata(sheets), "styles.gnumeric");
  try {
    requireValid(book.sheetCount() === sheets.length);
    const originals: Record<string, Original> = {};
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const original: Original = { sheet, text: {}, styles: {} };
      for (const k of Object.keys(sheet.cells)) {
        const cell = sheet.cells[k];
        if (cell.text) requireValid(book.setCell(i, cell.row, cell.column, cell.text));
        original.text[k] = book.cellText(i, cell.row, cell.column);
        original.styles[k] = JSON.stringify(book.cellStyle(i, cell.row, cell.column));
      }
      for (const m of sheet.merges ?? []) {
        key(m.startRow, m.startCol);
        key(m.endRow, m.endCol);
        requireValid(m.startRow <= m.endRow && m.startCol <= m.endCol);
        requireValid(
          book.formatRange(i, m.startRow, m.startCol, m.endRow, m.endCol, 513)
        );
      }
      if (sheet.objects?.length) requireValid(book.setObjects(i, sheet.objects));
      const layout = book.sheetLayout(i, limit);
      if (!layout) throw new Error("Legacy sheet too large");
      originals[String(layout.id)] = original;
    }
    book.originals = originals;
    if (!Array.isArray(data)) book.envelope = data;
    book.evaluate();
    return book;
  } catch (error) {
    book.free();
    throw error;
  }
}

function dimensions(spans: AxisSpan[], budget: { remaining: number }) {
  const sizes: Record<string, number> = {};
  const hidden: Record<string, boolean> = {};
  for (const span of spans) {
    budget.remaining -= span.last - span.first + 1;
    requireValid(budget.remaining >= 0);
    for (let n = span.first; n <= span.last; n++) {
      if (span.hidden) hidden[String(n)] = true;
      if (span.points) sizes[String(n)] = span.points;
    }
  }
  return { sizes, hidden };
}

// Read the current sparse layout on every save. Undo, deletion and paste can
// all change the set of stored coordinates without going through setCell.
export function legacySheets(book: Workbook): Sheet[] {
  const sheets: Sheet[] = [];
  const budget = { remaining: limit };
  requireValid(book.sheetCount() <= 64 && book.importOmissions().length === 0);
  for (let i = 0; i < book.sheetCount(); i++) {
    const layout = book.sheetLayout(i, limit);
    if (!layout || layout.features.length || book.chartCount(i))
      throw new Error("Cannot save this sheet in legacy JSON");
    const original = (book as LegacyBook).originals?.[String(layout.id)];
    const source = original?.sheet;
    const rows = dimensions(layout.rows, budget);
    const columns = dimensions(layout.columns, budget);
    const cells: Record<string, Cell> = {};
    const sheet: Sheet = {
      ...source,
      name: book.sheetName(i),
      visible: book.sheetVisible(i),
      cells,
      hidden: rows.hidden
    };
    if (source?.hiddenColumns || Object.keys(columns.hidden).length)
      sheet.hiddenColumns = columns.hidden;
    if (source?.widths || Object.keys(columns.sizes).length) sheet.widths = columns.sizes;
    if (source?.heights || Object.keys(rows.sizes).length) sheet.heights = rows.sizes;
    if (layout.defaultHeight) sheet.defaultHeight = layout.defaultHeight;
    if (layout.defaultWidth) sheet.defaultWidth = layout.defaultWidth;
    if (source?.merges || layout.merges.length) sheet.merges = layout.merges;
    const objects = book.getObjects(i);
    if (source?.objects || objects.length) sheet.objects = objects;
    const tab = book.sheetTabColor(i);
    if (tab || source?.tabColor) sheet.tabColor = tab ?? {};
    function saveCell(row: number, col: number) {
      const k = key(row, col);
      if (cells[k]) return;
      requireValid(--budget.remaining >= 0);
      const before = source?.cells[k];
      const text = book.cellText(i, row, col);
      const cell: Cell = {
        ...before,
        row,
        column: col,
        text: before && original?.text[k] === text ? before.text : text
      };
      const look = book.cellStyle(i, row, col)!;
      if (original?.styles[k] !== JSON.stringify(look)) cell.style = storedStyle(look);
      cells[k] = cell;
    }
    for (const pos of layout.cells) saveCell(pos.row, pos.column);
    for (const rect of layout.styles) {
      requireValid(
        (rect.endRow - rect.startRow + 1) * (rect.endCol - rect.startCol + 1) <= limit
      );
      for (let r = rect.startRow; r <= rect.endRow; r++) {
        for (let c = rect.startCol; c <= rect.endCol; c++) saveCell(r, c);
      }
    }
    sheets.push(sheet);
  }
  return sheets;
}

export function legacyJson(book: Workbook): string {
  const sheets = legacySheets(book);
  const envelope = (book as LegacyBook).envelope;
  const result = JSON.stringify(envelope ? { ...envelope, sheets } : sheets);
  requireValid(result.length <= 16777216);
  return result;
}
