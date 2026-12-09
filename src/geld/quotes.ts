// Market quotes for the Holdings sheet. Each slot names a symbol, the cell
// holding its units and the cell for its price, plus a row of quote details
// kept far right on the sheet.

import { numberText } from "ziran/formula/number";
import { formatUtc } from "ziran/time/utc";
import type { WorkbookState } from "../state";
import {
  numberField,
  objectField,
  objectList,
  parseObject,
  textField
} from "./answers";

export interface QuoteSlot {
  symbol: string;
  row: number;
  unitsColumn: number;
  priceColumn: number;
  detailsRow: number;
}

export const HoldingsSheetName = "Holdings";

export const QuoteSlots: QuoteSlot[] = [
  { symbol: "FWRA.L", row: 10, unitsColumn: 1, priceColumn: 2, detailsRow: 10 },
  { symbol: "SPCX", row: 11, unitsColumn: 1, priceColumn: 2, detailsRow: 11 },
  { symbol: "IGLN.L", row: 12, unitsColumn: 1, priceColumn: 2, detailsRow: 12 },
  { symbol: "ISLN.L", row: 13, unitsColumn: 1, priceColumn: 2, detailsRow: 13 },
  { symbol: "WCOA.L", row: 14, unitsColumn: 1, priceColumn: 2, detailsRow: 14 },
  { symbol: "SPCE.L", row: 16, unitsColumn: 1, priceColumn: 2, detailsRow: 15 },
  { symbol: "RBTX.L", row: 10, unitsColumn: 11, priceColumn: 12, detailsRow: 16 },
  { symbol: "SMR", row: 11, unitsColumn: 11, priceColumn: 12, detailsRow: 17 },
  { symbol: "XMR-USD", row: 15, unitsColumn: 1, priceColumn: 2, detailsRow: 18 },
  { symbol: "NVDA", row: 12, unitsColumn: 11, priceColumn: 12, detailsRow: 19 },
  { symbol: "NET", row: 13, unitsColumn: 11, priceColumn: 12, detailsRow: 20 }
];

// Quote detail columns: time (Y), price (Z), previous close (AA) and source (AC).
const TimeColumn = 24;
const PriceColumn = 25;
const PreviousColumn = 26;
const SourceColumn = 28;

const WeekSeconds = 604800;
const ClockSkewSeconds = 300;

export function quoteUrl(symbol: string): string {
  return `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`;
}

export function holdingsSheet(wb: WorkbookState): number {
  const book = wb.book;
  let found = -1;
  for (let index = 0; book && index < book.sheetCount(); index += 1) {
    if (book.sheetName(index) === HoldingsSheetName) {
      found = index;
    }
  }
  return found;
}

// True when the slot holds a nonzero number of units, so it needs a price.
export function slotHeld(wb: WorkbookState, sheet: number, slot: QuoteSlot): boolean {
  const raw = wb.book ? wb.book.cellText(sheet, slot.row, slot.unitsColumn) : "";
  const units = Number(raw);
  return raw !== "" && units === units && units !== 0;
}

// Writes a fresh US dollar quote into the slot. The answer must name the
// slot's own symbol in USD, with a market time from the last week.
export function applyQuote(
  wb: WorkbookState,
  sheet: number,
  slot: QuoteSlot,
  text: string
): boolean {
  const book = wb.book;
  const answer = parseObject(text);
  const chart = answer ? objectField(answer, "chart") : null;
  const results = chart ? objectList(chart, "result") : [];
  const meta = results.length > 0 ? objectField(results[0], "meta") : null;
  if (!book || !meta) {
    return false;
  }
  if (
    textField(meta, "symbol") !== slot.symbol ||
    textField(meta, "currency") !== "USD"
  ) {
    return false;
  }
  const longName = textField(meta, "longName");
  if (slot.symbol === "SPCX" && longName.slice(0, 17) !== "Space Exploration") {
    return false;
  }
  const price = numberField(meta, "regularMarketPrice");
  const previous = numberField(meta, "chartPreviousClose");
  const time = numberField(meta, "regularMarketTime");
  const now = Math.floor(Date.now() / 1000);
  const fresh = time > 0 && time <= now + ClockSkewSeconds && now - time <= WeekSeconds;
  if (price <= 0 || previous <= 0 || !fresh) {
    return false;
  }
  if (!book.setCell(sheet, slot.row, slot.priceColumn, numberText(price))) {
    return false;
  }
  book.setCell(sheet, slot.detailsRow, PriceColumn, numberText(price));
  book.setCell(sheet, slot.detailsRow, PreviousColumn, numberText(previous));
  book.setCell(sheet, slot.detailsRow, TimeColumn, formatUtc(Math.floor(time) * 1000));
  book.setCell(sheet, slot.detailsRow, SourceColumn, quoteUrl(slot.symbol));
  return true;
}
