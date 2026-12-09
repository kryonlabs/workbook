// The geld profile sheet: its first sheet lists one asset per row, grouped
// under section rows and closed by total rows. Column C names the asset, E
// holds its USD rate and F the rate's last move.

import { equalIgnoringCase, trim } from "ziran/text/ascii";
import type { WorkbookState } from "../state";

export const ProfileSheet = 0;
export const IdColumn = 2;
export const RateColumn = 4;
export const MoveColumn = 5;
export const StyledColumns = 8;
export const ScannedRows = 256;

export type AssetKind = "none" | "fiat" | "coin";

export interface Asset {
  kind: AssetKind;
  id: string;
}

const FiatCodes = [
  "EUR",
  "USD",
  "GBP",
  "JPY",
  "BRL",
  "CHF",
  "AUD",
  "CAD",
  "SGD",
  "IDR",
  "THB",
  "PYG"
];
const Tickers = ["XMR", "BTC", "ETH", "LTC"];
const TickerCoins = ["monero", "bitcoin", "ethereum", "litecoin"];

const NoAsset: Asset = { kind: "none", id: "" };

export function profileText(wb: WorkbookState, row: number, column: number): string {
  return wb.book ? wb.book.cellText(ProfileSheet, row, column) : "";
}

// A section row names a group in column A and leaves B empty.
export function sectionRow(wb: WorkbookState, row: number): boolean {
  return profileText(wb, row, 0).length > 0 && profileText(wb, row, 1).length === 0;
}

// A total row's label in column B starts with "total".
export function totalRow(wb: WorkbookState, row: number): boolean {
  const label = profileText(wb, row, 1);
  return label.length >= 5 && equalIgnoringCase(label.slice(0, 5), "total");
}

export function scannedRows(wb: WorkbookState): number {
  return wb.book ? Math.min(wb.book.rows(ProfileSheet), ScannedRows) : 0;
}

function coingeckoId(text: string): boolean {
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    const allowed =
      (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || code === 45;
    if (!allowed) {
      return false;
    }
  }
  return true;
}

// A row's asset: a fiat code, a known ticker or a coingecko market id.
export function classifyAsset(raw: string): Asset {
  const text = trim(raw);
  if (text.length === 0) {
    return NoAsset;
  }
  for (let index = 0; index < FiatCodes.length; index += 1) {
    if (equalIgnoringCase(text, FiatCodes[index])) {
      return { kind: "fiat", id: FiatCodes[index] };
    }
  }
  for (let index = 0; index < Tickers.length; index += 1) {
    if (equalIgnoringCase(text, Tickers[index])) {
      return { kind: "coin", id: TickerCoins[index] };
    }
  }
  return coingeckoId(text) ? { kind: "coin", id: text } : NoAsset;
}

// The asset an ordinary row names; section and total rows name none.
export function rowAsset(wb: WorkbookState, row: number): Asset {
  if (sectionRow(wb, row) || totalRow(wb, row)) {
    return NoAsset;
  }
  return classifyAsset(profileText(wb, row, IdColumn));
}
