// Formula text helpers shared with the editor: reference finding, relocation
// for copy/fill, sheet prefixes and C's %.15g number formatting. These are
// pure text parsing over cellText, exactly like the legacy engine helpers;
// they need no library state.

export const MaxRows = 16777216;
export const MaxColumns = 16384;

export interface FormulaRef {
  start: number;
  end: number;
  cornerStart: number;
  sheet: number; // -1 none, otherwise the resolved sheet index.
  row1: number;
  col1: number;
  fixedRow1: boolean;
  fixedCol1: boolean;
  row2: number;
  col2: number;
  fixedRow2: boolean;
  fixedCol2: boolean;
  range: boolean;
}

/** Sheet names for reference resolution and prefix writing. */
export interface SheetNames {
  count: () => number;
  name: (index: number) => string;
}

function identChar(ch: number): boolean {
  return (
    (ch >= 97 && ch <= 122) ||
    (ch >= 65 && ch <= 90) ||
    (ch >= 48 && ch <= 57) ||
    ch === 95 ||
    ch === 46
  );
}

function parseColLetters(text: string, pos: { at: number }): number {
  let col = 0;
  const start = pos.at;
  while (pos.at < text.length) {
    const ch = text.charCodeAt(pos.at);
    if (ch >= 65 && ch <= 90) {
      col = col * 26 + (ch - 65 + 1);
    } else if (ch >= 97 && ch <= 122) {
      col = col * 26 + (ch - 97 + 1);
    } else {
      break;
    }
    pos.at += 1;
    if (col > MaxColumns) {
      return -1;
    }
  }
  if (pos.at === start) {
    return -1;
  }
  return col - 1;
}

function parseRowDigits(text: string, pos: { at: number }): number {
  let row = 0;
  const start = pos.at;
  while (pos.at < text.length) {
    const ch = text.charCodeAt(pos.at);
    if (ch < 48 || ch > 57) {
      break;
    }
    row = row * 10 + (ch - 48);
    pos.at += 1;
    if (row > MaxRows) {
      return -1;
    }
  }
  if (pos.at === start || row < 1) {
    return -1;
  }
  return row - 1;
}

function parseCorner(
  text: string,
  pos: { at: number }
): { row: number; col: number; fixedRow: boolean; fixedCol: boolean } | null {
  let fixedCol = false;
  let fixedRow = false;
  if (text.charCodeAt(pos.at) === 36) {
    fixedCol = true;
    pos.at += 1;
  }
  const col = parseColLetters(text, pos);
  if (col < 0) {
    return null;
  }
  if (text.charCodeAt(pos.at) === 36) {
    fixedRow = true;
    pos.at += 1;
  }
  const row = parseRowDigits(text, pos);
  if (row < 0) {
    return null;
  }
  return { row, col, fixedRow, fixedCol };
}

/** Finds the next cell reference in a formula at or after `from`, the way
 * the engine's FormulaFindRef does: quoted or bare sheet prefixes, $-fixed
 * parts, ranges, no hits inside strings or after identifier characters. */
export function formulaFindRef(
  sheets: SheetNames,
  text: string,
  from: number
): FormulaRef | null {
  let i = from;
  while (i < text.length) {
    const ch = text.charCodeAt(i);
    if (ch === 34) {
      i += 1;
      while (i < text.length) {
        if (text.charCodeAt(i) === 34) {
          if (text.charCodeAt(i + 1) !== 34) {
            break;
          }
          i += 1;
        }
        i += 1;
      }
      if (i < text.length) {
        i += 1;
      }
      continue;
    }
    if (i > 0) {
      const before = text.charCodeAt(i - 1);
      if (identChar(before) || before === 36 || before === 33) {
        i += 1;
        continue;
      }
    }
    let p = i;
    let name = "";
    let ok = true;
    let prefix = false;
    if (ch === 39) {
      let q = p + 1;
      while (q < text.length) {
        if (text.charCodeAt(q) === 39) {
          if (text.charCodeAt(q + 1) === 39) {
            name += "'";
            q += 2;
            continue;
          }
          break;
        }
        name += text.charAt(q);
        q += 1;
      }
      if (text.charCodeAt(q) === 39 && text.charCodeAt(q + 1) === 33) {
        p = q + 2;
        prefix = true;
      } else {
        ok = false;
      }
    } else {
      let q = p;
      while (q < text.length && identChar(text.charCodeAt(q))) {
        q += 1;
      }
      if (q > p && text.charCodeAt(q) === 33 && q - p < 160) {
        name = text.slice(p, q);
        p = q + 1;
        prefix = true;
      }
    }
    const ref: FormulaRef = {
      start: 0,
      end: 0,
      cornerStart: p,
      sheet: -1,
      row1: 0,
      col1: 0,
      fixedRow1: false,
      fixedCol1: false,
      row2: 0,
      col2: 0,
      fixedRow2: false,
      fixedCol2: false,
      range: false
    };
    if (ok) {
      const pos = { at: p };
      const corner = parseCorner(text, pos);
      if (corner) {
        p = pos.at;
        ref.row1 = corner.row;
        ref.col1 = corner.col;
        ref.fixedRow1 = corner.fixedRow;
        ref.fixedCol1 = corner.fixedCol;
      } else {
        ok = false;
      }
    }
    ref.range = false;
    ref.row2 = ref.row1;
    ref.col2 = ref.col1;
    ref.fixedRow2 = ref.fixedRow1;
    ref.fixedCol2 = ref.fixedCol1;
    if (ok && text.charCodeAt(p) === 58) {
      const look = { at: p + 1 };
      const corner = parseCorner(text, look);
      if (corner) {
        ref.range = true;
        ref.row2 = corner.row;
        ref.col2 = corner.col;
        ref.fixedRow2 = corner.fixedRow;
        ref.fixedCol2 = corner.fixedCol;
        p = look.at;
      } else {
        ref.row2 = ref.row1;
        ref.col2 = ref.col1;
        ref.fixedRow2 = ref.fixedRow1;
        ref.fixedCol2 = ref.fixedCol1;
      }
    }
    if (ok && (identChar(text.charCodeAt(p)) || text.charCodeAt(p) === 40)) {
      ok = false;
    }
    if (!ok) {
      i += 1;
      continue;
    }
    ref.start = i;
    ref.end = p;
    ref.sheet = -1;
    if (prefix) {
      ref.sheet = -2;
      for (let s = 0; s < sheets.count(); s += 1) {
        if (sheets.name(s) === name) {
          ref.sheet = s;
          break;
        }
      }
    }
    return ref;
  }
  return null;
}

function emitCorner(
  col: number,
  row: number,
  fixedCol: boolean,
  fixedRow: boolean,
  byRow: number,
  byCol: number
): string | null {
  let movedCol = col;
  let movedRow = row;
  if (!fixedCol) {
    movedCol += byCol;
  }
  if (!fixedRow) {
    movedRow += byRow;
  }
  if (movedCol < 0 || movedCol >= MaxColumns || movedRow < 0 || movedRow >= MaxRows) {
    return null;
  }
  let out = "";
  if (fixedCol) {
    out += "$";
  }
  out += formulaColName(movedCol);
  if (fixedRow) {
    out += "$";
  }
  out += String(movedRow + 1);
  return out;
}

/** The formula as it reads after its cell moves by (byRow, byCol): relative
 * parts follow the move, $-fixed parts stay, and a reference pushed off the
 * sheet becomes #REF!. Non-formulas copy unchanged. */
export function formulaRelocate(
  sheets: SheetNames,
  text: string,
  byRow: number,
  byCol: number
): string {
  if (text.charCodeAt(0) !== 61 || (byRow === 0 && byCol === 0)) {
    return text;
  }
  let out = "";
  let at = 0;
  for (;;) {
    const ref = formulaFindRef(sheets, text, at);
    if (!ref) {
      break;
    }
    out += text.slice(at, ref.cornerStart);
    const mark = out.length;
    let moved = emitCorner(
      ref.col1,
      ref.row1,
      ref.fixedCol1,
      ref.fixedRow1,
      byRow,
      byCol
    );
    if (moved !== null && ref.range) {
      const first = moved;
      const second = emitCorner(
        ref.col2,
        ref.row2,
        ref.fixedCol2,
        ref.fixedRow2,
        byRow,
        byCol
      );
      if (second !== null) {
        moved = first + ":" + second;
      } else {
        moved = null;
      }
    }
    if (moved === null) {
      out = out.slice(0, mark) + "#REF!";
    } else {
      out += moved;
    }
    at = ref.end;
  }
  out += text.slice(at);
  return out;
}

/** Column letters for a zero-based column: A to Z, then AA to ZZ. */
export function formulaColName(col: number): string {
  let c = col + 1;
  let out = "";
  while (c > 0) {
    const rem = (c - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    c = Math.floor((c - 1) / 26);
  }
  return out;
}

function sheetNameNeedsQuote(name: string): boolean {
  if (name.length === 0) {
    return false;
  }
  const first = name.charCodeAt(0);
  const letter = (first >= 65 && first <= 90) || (first >= 97 && first <= 122);
  if (!letter && first !== 95 && first !== 46) {
    return true;
  }
  for (let i = 1; i < name.length; i += 1) {
    const c = name.charCodeAt(i);
    const alpha = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    if (!alpha && !((c >= 48 && c <= 57) || c === 46 || c === 95)) {
      return true;
    }
  }
  return false;
}

/** `Name!` or `'It''s'!` — the quoted prefix a formula needs for a sheet. */
export function formulaSheetPrefix(name: string): string {
  if (name.length === 0) {
    return "!";
  }
  let out = "";
  if (sheetNameNeedsQuote(name)) {
    out += "'";
    for (let i = 0; i < name.length; i += 1) {
      const ch = name.charAt(i);
      if (ch === "'") {
        out += "'";
      }
      out += ch;
    }
    out += "'";
  } else {
    out += name;
  }
  out += "!";
  return out;
}

/** C's %.15g: fifteen significant digits, trailing zeros removed, exponential
 * form for extreme magnitudes with a two-digit exponent. */
export function formatG(value: number): string {
  if (value === 0) {
    return "0";
  }
  if (value > 1.7976931348623157e308 || value < -1.7976931348623157e308) {
    return value > 0 ? "inf" : "-inf";
  }
  if (value !== value) {
    return "nan";
  }
  const magnitude = Math.abs(value);
  const exponent = Math.floor(Math.log10(magnitude));
  if (exponent < -4 || exponent >= 15) {
    return exponentForm(value);
  }
  return fixedForm(value);
}

function digitGroups(
  value: number,
  digits: number
): { whole: string; fraction: string } {
  // Scale so `digits` significant digits sit before the decimal point, round
  // to integers, and split the digits back out.
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const scale = digits - 1 - exponent;
  const shifted = Math.round(value * Math.pow(10, scale));
  if (scale > 0) {
    const divisor = Math.pow(10, scale);
    const magnitude = Math.abs(shifted);
    const high = Math.floor(magnitude / divisor);
    let low = magnitude % divisor;
    let whole = String(high);
    if (shifted < 0) {
      whole = "-" + whole;
    }
    let fraction = "";
    for (let i = 0; i < scale; i += 1) {
      fraction = String(low % 10) + fraction;
      low = Math.floor(low / 10);
    }
    return { whole, fraction };
  }
  return { whole: String(shifted), fraction: "" };
}

function fixedForm(value: number): string {
  const parts = digitGroups(value, 15);
  let fraction = parts.fraction;
  while (fraction.length > 0 && fraction.charAt(fraction.length - 1) === "0") {
    fraction = fraction.slice(0, fraction.length - 1);
  }
  if (fraction.length === 0) {
    return parts.whole;
  }
  return parts.whole + "." + fraction;
}

function exponentForm(value: number): string {
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const parts = digitGroups(value / Math.pow(10, exponent), 15);
  let mantissa = parts.whole;
  let fraction = parts.fraction;
  while (fraction.length > 0 && fraction.charAt(fraction.length - 1) === "0") {
    fraction = fraction.slice(0, fraction.length - 1);
  }
  if (fraction.length > 0) {
    mantissa += "." + fraction;
  }
  const coded = exponent < 0 ? String(-exponent) : String(exponent);
  const padded = coded.length < 2 ? "0" + coded : coded;
  return mantissa + "e" + (exponent < 0 ? "-" : "+") + padded;
}
