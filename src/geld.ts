// The geld finance profile's own behavior: the profile sheet carries its
// presentation — navy section bands with white bold text and banded total
// rows — and the exchange rates its rows name refresh once when the profile
// opens, never again while the window stays open. Crypto ids go to coingecko;
// ids the price table does not know, such as meme coins, resolve through the
// coingecko search by exact market id or exact ticker before they are priced,
// and an answered id whose market page vanished from the search answer while
// a top coin still carries its ticker follows that coin (Toncoin renamed its
// ticker to gram). Fiat codes go to the same keyless forex tables the profile always used; an
// id no source knows keeps its last saved rate.

import { localTime, parseJson } from "ziran";
import { isObject } from "../../../../modules/json/json";
import { cancel, poll, start } from "../../../../modules/http/text";
import type { Header } from "../../../../modules/http/text";
import type { Editor } from "./editor";
import { formatG } from "./engine";
import { changed, invalidate } from "./editor";

const GeldColumns = 8;
const GeldScanRows = 256;
const GeldSectionBack = 0x182b49ff;
const GeldSectionInk = 0xffffffff;
const GeldTotalBack = 0xddebf7ff;
const GeldTotalInk = 0x17233bff;
const GeldTimeout = 8000;
const GeldMaxBytes = 5242880;

const GeldNone = 0;
const GeldFiat = 1;
const GeldCoin = 2;

interface GeldRate {
  id: string;
  value: number;
}

// A document id mapped to the coingecko market id its search answered with.
interface GeldMap {
  from: string;
  to: string;
}

interface QuoteSlot {
  symbol: string;
  row: number;
  unitsCol: number;
  priceCol: number;
  metaRow: number;
}

const quoteSlots: QuoteSlot[] = [
  { symbol: "FWRA.L", row: 10, unitsCol: 1, priceCol: 2, metaRow: 10 },
  { symbol: "SPCX", row: 11, unitsCol: 1, priceCol: 2, metaRow: 11 },
  { symbol: "IGLN.L", row: 12, unitsCol: 1, priceCol: 2, metaRow: 12 },
  { symbol: "ISLN.L", row: 13, unitsCol: 1, priceCol: 2, metaRow: 13 },
  { symbol: "WCOA.L", row: 14, unitsCol: 1, priceCol: 2, metaRow: 14 },
  { symbol: "SPCE.L", row: 16, unitsCol: 1, priceCol: 2, metaRow: 15 },
  { symbol: "RBTX.L", row: 10, unitsCol: 11, priceCol: 12, metaRow: 16 },
  { symbol: "SMR", row: 11, unitsCol: 11, priceCol: 12, metaRow: 17 },
  { symbol: "XMR-USD", row: 15, unitsCol: 1, priceCol: 2, metaRow: 18 },
  { symbol: "NVDA", row: 12, unitsCol: 11, priceCol: 12, metaRow: 19 },
  { symbol: "NET", row: 13, unitsCol: 11, priceCol: 12, metaRow: 20 }
];

// One refresh, advancing a stage per frame: crypto prices first, then the
// fiat table, once more through the fallback when the first fiat source
// answers nothing. Stage four holds the answers while a cell edit finishes;
// stage five walks the quote slots; stage six resolves unknown crypto ids
// through coingecko search, stage seven prices the resolved market ids and
// stage eight cross-checks answered ids that the search no longer names.
interface GeldFetch {
  quoteIndex: number;
  quoteSheet: number;
  quotesUpdated: number;
  stage: number;
  transfer: number;
  crypto: string[];
  fiat: string[];
  rates: GeldRate[];
  errors: string;
  pending: string[];
  resolveAt: number;
  resolving: string;
  resolved: GeldMap[];
  check: string[];
  checkAt: number;
}

const geld: GeldFetch = {
  quoteIndex: 0,
  quoteSheet: -1,
  quotesUpdated: 0,
  stage: 0,
  transfer: 0,
  crypto: [],
  fiat: [],
  rates: [],
  errors: "",
  pending: [],
  resolveAt: 0,
  resolving: "",
  resolved: [],
  check: [],
  checkAt: 0
};

function foldByte(code: number): number {
  if (code >= 97 && code <= 122) {
    return code - 32;
  }
  return code;
}

function equalsFold(text: string, other: string): boolean {
  if (text.length !== other.length) {
    return false;
  }
  for (let at = 0; at < text.length; at += 1) {
    if (foldByte(text.charCodeAt(at)) !== foldByte(other.charCodeAt(at))) {
      return false;
    }
  }
  return true;
}

function startsFold(text: string, prefix: string): boolean {
  if (text.length < prefix.length) {
    return false;
  }
  for (let at = 0; at < prefix.length; at += 1) {
    if (foldByte(text.charCodeAt(at)) !== foldByte(prefix.charCodeAt(at))) {
      return false;
    }
  }
  return true;
}

interface Classified {
  kind: number;
  id: string;
}

// A row id is a fiat code, a ticker with a coingecko market id, or a plain
// coingecko id. Returns GELD_NONE when the id names nothing fetchable.
function classify(raw: string): Classified {
  const fiatCodes = [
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
  const tickers = ["XMR", "BTC", "ETH", "LTC"];
  const coins = ["monero", "bitcoin", "ethereum", "litecoin"];
  let at = 0;
  let end = raw.length;
  while (at < end && (raw.charAt(at) === " " || raw.charAt(at) === "\t")) {
    at += 1;
  }
  while (end > at && (raw.charAt(end - 1) === " " || raw.charAt(end - 1) === "\t")) {
    end -= 1;
  }
  if (at >= end) {
    return { kind: GeldNone, id: "" };
  }
  const trimmed = raw.slice(at, end);
  for (let index = 0; index < fiatCodes.length; index += 1) {
    if (equalsFold(trimmed, fiatCodes[index])) {
      return { kind: GeldFiat, id: fiatCodes[index] };
    }
  }
  for (let index = 0; index < tickers.length; index += 1) {
    if (equalsFold(trimmed, tickers[index])) {
      return { kind: GeldCoin, id: coins[index] };
    }
  }
  // Coingecko market ids are lowercase letters, digits and hyphens.
  for (let position = 0; position < trimmed.length; position += 1) {
    const code = trimmed.charCodeAt(position);
    if (!(code >= 97 && code <= 122) && !(code >= 48 && code <= 57) && code !== 45) {
      return { kind: GeldNone, id: "" };
    }
  }
  return { kind: GeldCoin, id: trimmed };
}

function rowText(ed: Editor, row: number, column: number): string {
  const book = ed.workbook;
  if (!book) {
    return "";
  }
  return book.cellText(0, row, column);
}

// A section row names a group in column A and carries nothing in B; a total
// row's label in B starts with "total".
function rowSection(ed: Editor, row: number): boolean {
  return rowText(ed, row, 0).length > 0 && rowText(ed, row, 1).length === 0;
}

function rowTotal(ed: Editor, row: number): boolean {
  return startsFold(rowText(ed, row, 1), "total");
}

function storeRate(id: string, value: number): void {
  for (let index = 0; index < geld.rates.length; index += 1) {
    if (geld.rates[index].id === id) {
      geld.rates[index].value = value;
      return;
    }
  }
  geld.rates.push({ id, value });
}

function findRate(id: string): { value: number; found: boolean } {
  for (let index = 0; index < geld.rates.length; index += 1) {
    if (geld.rates[index].id === id) {
      return { value: geld.rates[index].value, found: true };
    }
  }
  return { value: 0, found: false };
}

function appendError(message: string): void {
  if (geld.errors.length > 0) {
    geld.errors += "; ";
  }
  geld.errors += message;
}

// Reads the ids column, C. Unique fetch ids are kept for the requests; a
// plain USD needs no request at all.
function scanIds(ed: Editor): number {
  geld.crypto = [];
  geld.fiat = [];
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  let rows = book.rows(0);
  if (rows > GeldScanRows) {
    rows = GeldScanRows;
  }
  for (let row = 0; row < rows; row += 1) {
    if (rowSection(ed, row) || rowTotal(ed, row)) {
      continue;
    }
    const text = rowText(ed, row, 2);
    if (text.length === 0) {
      continue;
    }
    const found = classify(text);
    if (found.kind === GeldFiat) {
      if (equalsFold(found.id, "USD")) {
        continue;
      }
      let known = false;
      for (let index = 0; index < geld.fiat.length; index += 1) {
        if (equalsFold(geld.fiat[index], found.id)) {
          known = true;
        }
      }
      if (!known && geld.fiat.length < 24) {
        geld.fiat.push(found.id);
      }
    } else if (found.kind === GeldCoin) {
      let known = false;
      for (let index = 0; index < geld.crypto.length; index += 1) {
        if (geld.crypto[index] === found.id) {
          known = true;
        }
      }
      if (!known && geld.crypto.length < 24) {
        geld.crypto.push(found.id);
      }
    }
  }
  storeRate("USD", 1.0);
  return geld.crypto.length + geld.fiat.length;
}

const noHeaders: Header[] = [];

function startRequest(url: string): boolean {
  const result = start({
    url,
    method: "GET",
    headers: noHeaders,
    body: "",
    timeout: GeldTimeout,
    maxBytes: GeldMaxBytes
  });
  if (result.state === "started") {
    geld.transfer = result.id;
    return true;
  }
  geld.transfer = 0;
  return false;
}

function fieldObject(value: unknown, name: string): Record<string, unknown> | null {
  if (isObject(value) && isObject(value[name])) {
    return value[name] as Record<string, unknown>;
  }
  return null;
}

function fieldNumber(value: Record<string, unknown>, name: string): number {
  const raw = value[name];
  return typeof raw === "number" ? raw : 0;
}

function fieldText(value: Record<string, unknown>, name: string): string {
  const raw = value[name];
  return typeof raw === "string" ? raw : "";
}

function parseCoins(text: string): void {
  const parsed = parseJson(text);
  if (!parsed.ok || !isObject(parsed.value)) {
    return;
  }
  const table = parsed.value;
  for (let index = 0; index < geld.crypto.length; index += 1) {
    const id = geld.crypto[index];
    const entry = fieldObject(table, id);
    if (!entry) {
      continue;
    }
    const usd = fieldNumber(entry, "usd");
    if (usd > 0) {
      storeRate(id, usd);
    }
  }
}

// True when a word of the folded name starts with the folded query: Canton
// never matches ton, while the Toncoin word inside Gram (prev. Toncoin) does.
function nameStartsFold(name: string, prefix: string): boolean {
  if (prefix.length === 0) {
    return false;
  }
  let wordStart = true;
  for (let at = 0; at < name.length; at += 1) {
    const code = name.charCodeAt(at);
    if (code === 32) {
      wordStart = true;
      continue;
    }
    if (!wordStart || name.length - at < prefix.length) {
      continue;
    }
    let matched = true;
    for (let part = 0; part < prefix.length; part += 1) {
      if (foldByte(name.charCodeAt(at + part)) !== foldByte(prefix.charCodeAt(part))) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
    wordStart = false;
  }
  return false;
}

// Picks the coingecko market id for a document id from a search answer: an
// exact market id, otherwise the strongest identity the answer carries — a
// coin whose ticker matches exactly or whose name starts with the query,
// preferring the better market-cap rank. The name rule keeps renamed tickers
// (Toncoin renamed to gram while an unrelated coin now holds ton) on the coin
// the document still names. Anything else stays unknown rather than guessing.
function pickCoin(text: string, query: string): string {
  const parsed = parseJson(text);
  if (!parsed.ok || !isObject(parsed.value)) {
    return "";
  }
  const coins = parsed.value["coins"];
  if (!Array.isArray(coins)) {
    return "";
  }
  let tickerMatch = "";
  let tickerRank = 0;
  let nameMatch = "";
  let nameRank = 0;
  for (let index = 0; index < coins.length; index += 1) {
    const raw = coins[index];
    if (!isObject(raw)) {
      continue;
    }
    const id = fieldText(raw, "id");
    if (id.length === 0) {
      continue;
    }
    if (equalsFold(id, query)) {
      return id;
    }
    const rank = fieldNumber(raw, "market_cap_rank");
    const score = rank > 0 ? rank : 1000000;
    const symbol = fieldText(raw, "symbol");
    if (symbol.length > 0 && equalsFold(symbol, query)) {
      if (tickerMatch.length === 0 || score < tickerRank) {
        tickerMatch = id;
        tickerRank = score;
      }
    }
    const name = fieldText(raw, "name");
    if (name.length > 0 && nameStartsFold(name, query)) {
      if (nameMatch.length === 0 || score < nameRank) {
        nameMatch = id;
        nameRank = score;
      }
    }
  }
  if (nameMatch.length > 0 && nameRank < 1000000) {
    if (tickerMatch.length === 0 || nameRank < tickerRank) {
      return nameMatch;
    }
  }
  if (tickerMatch.length > 0) {
    return tickerMatch;
  }
  return "";
}

function searchUrl(id: string): string {
  return "https://api.coingecko.com/api/v3/search?query=" + id;
}

// An answered id keeps its batch price unless its market page has vanished
// from the search answer while a top-ranked coin still carries the exact
// ticker: then the document named that coin all along (Toncoin renamed its
// ticker to gram while an unrelated token holds the gram market id).
const IdentityRankCap = 100;

// Cross-checks the crypto ids the price table answered, one search at a time.
function geldStartIdentity(ed: Editor): void {
  geld.check = [];
  geld.checkAt = 0;
  geld.resolved = [];
  geld.resolving = "";
  for (let index = 0; index < geld.crypto.length; index += 1) {
    const id = geld.crypto[index];
    if (findRate(id).found) {
      geld.check.push(id);
    }
  }
  geldIdentityNext(ed);
}

function geldIdentityNext(ed: Editor): void {
  while (geld.checkAt < geld.check.length) {
    const id = geld.check[geld.checkAt];
    geld.checkAt += 1;
    geld.resolving = id;
    if (startRequest(searchUrl(id))) {
      geld.stage = 8;
      return;
    }
  }
  geld.resolving = "";
  geldStartResolve(ed);
}

function parseIdentity(text: string): void {
  const query = geld.resolving;
  geld.resolving = "";
  const parsed = parseJson(text);
  if (!parsed.ok || !isObject(parsed.value)) {
    return;
  }
  const coins = parsed.value["coins"];
  if (!Array.isArray(coins)) {
    return;
  }
  let match = "";
  let matchRank = 0;
  for (let index = 0; index < coins.length; index += 1) {
    const raw = coins[index];
    if (!isObject(raw)) {
      continue;
    }
    const id = fieldText(raw, "id");
    if (id.length === 0) {
      continue;
    }
    if (equalsFold(id, query)) {
      return;
    }
    const symbol = fieldText(raw, "symbol");
    if (symbol.length === 0 || !equalsFold(symbol, query)) {
      continue;
    }
    const rank = fieldNumber(raw, "market_cap_rank");
    if (rank <= 0 || rank > IdentityRankCap) {
      continue;
    }
    if (match.length === 0 || rank < matchRank) {
      match = id;
      matchRank = rank;
    }
  }
  if (match.length > 0) {
    geld.resolved.push({ from: query, to: match });
  }
}

// Collects the crypto ids the simple price table did not answer and resolves
// them one search request at a time; the resolved market ids are priced in
// one more batch and stored under the ids the document itself uses.
function geldStartResolve(ed: Editor): void {
  geld.pending = [];
  geld.resolveAt = 0;
  geld.resolving = "";
  for (let index = 0; index < geld.crypto.length; index += 1) {
    const id = geld.crypto[index];
    if (!findRate(id).found) {
      geld.pending.push(id);
    }
  }
  geldResolveNext(ed);
}

function geldResolveNext(ed: Editor): void {
  while (geld.resolveAt < geld.pending.length) {
    const id = geld.pending[geld.resolveAt];
    geld.resolveAt += 1;
    geld.resolving = id;
    if (startRequest(searchUrl(id))) {
      geld.stage = 6;
      return;
    }
    appendError(id + " rate unavailable");
  }
  geld.resolving = "";
  geldStartResolvedPrices(ed);
}

function parseResolve(text: string): void {
  const query = geld.resolving;
  geld.resolving = "";
  const coin = pickCoin(text, query);
  if (coin.length === 0 || equalsFold(coin, query)) {
    appendError(query + " rate unavailable");
    return;
  }
  geld.resolved.push({ from: query, to: coin });
}

function geldStartResolvedPrices(ed: Editor): void {
  const ids: string[] = [];
  for (let index = 0; index < geld.resolved.length; index += 1) {
    const target = geld.resolved[index].to;
    let known = false;
    for (let at = 0; at < ids.length; at += 1) {
      if (ids[at] === target) {
        known = true;
      }
    }
    if (!known && ids.length < 24) {
      ids.push(target);
    }
  }
  if (ids.length === 0) {
    geldStartFiat(ed);
    return;
  }
  let url = "https://api.coingecko.com/api/v3/simple/price?ids=";
  for (let index = 0; index < ids.length; index += 1) {
    if (index > 0) {
      url += ",";
    }
    url += ids[index];
  }
  url += "&vs_currencies=usd";
  if (startRequest(url)) {
    geld.stage = 7;
    return;
  }
  appendError("coingecko unavailable");
  geldStartFiat(ed);
}

function parseResolvedPrices(text: string): void {
  const parsed = parseJson(text);
  if (!parsed.ok || !isObject(parsed.value)) {
    return;
  }
  const table = parsed.value;
  for (let index = 0; index < geld.resolved.length; index += 1) {
    const map = geld.resolved[index];
    const entry = fieldObject(table, map.to);
    if (!entry) {
      continue;
    }
    const usd = fieldNumber(entry, "usd");
    if (usd > 0) {
      storeRate(map.from, usd);
    }
  }
}

// Both fiat tables are per-1-USD, so a unit's USD rate is the inverse.
// Returns how many of the profile's codes the table answered.
function parseFiat(text: string): number {
  const parsed = parseJson(text);
  if (!parsed.ok || !isObject(parsed.value)) {
    return 0;
  }
  const table = fieldObject(parsed.value, "rates");
  if (!table) {
    return 0;
  }
  let answered = 0;
  for (let index = 0; index < geld.fiat.length; index += 1) {
    const code = geld.fiat[index];
    const rate = fieldNumber(table, code);
    if (rate > 0) {
      storeRate(code, 1.0 / rate);
      answered += 1;
    }
  }
  return answered;
}

// Styles the profile sheet's own rows: navy bands with white bold text for
// the sections, light blue bands with dark bold text for the totals. A
// portable sheet keeps whatever it carries. Returns how many rows changed.
export function geldStyleSheet(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 0;
  }
  if (book.sheetCount() < 1) {
    return 0;
  }
  let rows = book.rows(0);
  if (rows > GeldScanRows) {
    rows = GeldScanRows;
  }
  let styled = 0;
  for (let row = 0; row < rows; row += 1) {
    if (rowSection(ed, row)) {
      if (
        book.styleRange(
          0,
          row,
          0,
          row,
          GeldColumns - 1,
          GeldSectionBack,
          GeldSectionInk,
          true
        )
      ) {
        styled += 1;
      }
    } else if (rowTotal(ed, row)) {
      if (
        book.styleRange(
          0,
          row,
          0,
          row,
          GeldColumns - 1,
          GeldTotalBack,
          GeldTotalInk,
          true
        )
      ) {
        styled += 1;
      }
    }
  }
  return styled;
}

function quoteUrl(symbol: string): string {
  return (
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    symbol +
    "?interval=1d&range=1d"
  );
}

function quoteError(symbol: string): void {
  appendError(symbol + " quote unavailable");
}

function pad2(value: number): string {
  return value < 10 ? "0" + String(value) : String(value);
}

// The UTC day holding the given unix seconds, as a y/m/d triple via the
// civil-from-days rule.
function civilFromDays(days: number): { y: number; m: number; d: number } {
  let z = days + 719468;
  const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe -
      Math.floor(doe / 1460) +
      Math.floor(doe / 36524) -
      Math.floor(doe / 146096)) /
      365
  );
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  if (m <= 2) {
    y += 1;
  }
  z = 0;
  return { y, m, d };
}

function utcStamp(seconds: number): string {
  const whole = Math.floor(seconds);
  const days = Math.floor(whole / 86400);
  const rest = whole - days * 86400;
  const civil = civilFromDays(days);
  const hour = Math.floor(rest / 3600);
  const minute = Math.floor((rest - hour * 3600) / 60);
  const second = rest - hour * 3600 - minute * 60;
  return (
    String(civil.y) +
    "-" +
    pad2(civil.m) +
    "-" +
    pad2(civil.d) +
    "T" +
    pad2(hour) +
    ":" +
    pad2(minute) +
    ":" +
    pad2(second) +
    "Z"
  );
}

function formatGeneral(value: number): string {
  // %.15g semantics, enough for every rate and price the profile stores.
  return formatG(value);
}

export function geldStartQuotes(ed: Editor): void {
  const book = ed.workbook;
  geld.quoteSheet = -1;
  if (!book) {
    return;
  }
  const count = book.sheetCount();
  for (let index = 0; index < count; index += 1) {
    if (book.sheetName(index) === "Holdings") {
      geld.quoteSheet = index;
    }
  }
  if (geld.quoteSheet < 0) {
    return;
  }
  geld.quoteIndex = 0;
  geld.quotesUpdated = 0;
  geldNextQuote(ed);
}

function geldNextQuote(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    geld.stage = 0;
    return;
  }
  while (geld.quoteIndex < quoteSlots.length) {
    const slot = quoteSlots[geld.quoteIndex];
    const raw = book.cellText(geld.quoteSheet, slot.row, slot.unitsCol);
    const units = Number(raw);
    if (raw !== "" && units === units && units !== 0) {
      if (startRequest(quoteUrl(slot.symbol))) {
        geld.stage = 5;
        ed.status = "Updating prices…";
        invalidate(ed);
        return;
      }
      quoteError(slot.symbol);
    }
    geld.quoteIndex += 1;
  }
  geld.stage = 0;
  if (geld.errors.length > 0) {
    ed.status = geld.errors;
  } else if (geld.quotesUpdated > 0) {
    ed.status = "Prices and rates updated";
  }
  invalidate(ed);
}

function geldApplyQuote(ed: Editor, text: string): boolean {
  const slot = quoteSlots[geld.quoteIndex];
  const parsed = parseJson(text);
  if (!parsed.ok || !isObject(parsed.value)) {
    return false;
  }
  const chart = fieldObject(parsed.value, "chart");
  if (!chart) {
    return false;
  }
  const results = chart["result"];
  if (!Array.isArray(results) || results.length < 1 || !isObject(results[0])) {
    return false;
  }
  const first = results[0] as Record<string, unknown>;
  const meta = fieldObject(first, "meta");
  if (!meta) {
    return false;
  }
  if (fieldText(meta, "symbol") !== slot.symbol) {
    return false;
  }
  if (fieldText(meta, "currency") !== "USD") {
    return false;
  }
  if (slot.symbol === "SPCX") {
    if (!startsFold(fieldText(meta, "longName"), "Space Exploration")) {
      return false;
    }
  }
  const price = fieldNumber(meta, "regularMarketPrice");
  const previous = fieldNumber(meta, "chartPreviousClose");
  const epoch = fieldNumber(meta, "regularMarketTime");
  const now = Math.floor(Date.now() / 1000);
  if (
    price <= 0 ||
    previous <= 0 ||
    epoch <= 0 ||
    epoch > now + 300 ||
    now - epoch > 604800
  ) {
    return false;
  }
  const book = ed.workbook;
  if (!book) {
    return false;
  }
  const sheet = geld.quoteSheet;
  if (!book.setCell(sheet, slot.row, slot.priceCol, formatGeneral(price))) {
    return false;
  }
  book.setCell(sheet, slot.metaRow, 25, formatGeneral(price));
  book.setCell(sheet, slot.metaRow, 26, formatGeneral(previous));
  book.setCell(sheet, slot.metaRow, 24, utcStamp(epoch));
  book.setCell(sheet, slot.metaRow, 28, quoteUrl(slot.symbol));
  geld.quotesUpdated += 1;
  changed(ed);
  return true;
}

// Begins the profile's one rate refresh. The window stays responsive: each
// request runs on the http module worker and is polled a stage per frame.
export function geldStartRates(ed: Editor): void {
  const book = ed.workbook;
  if (!book) {
    return;
  }
  geld.stage = 0;
  geld.rates = [];
  geld.errors = "";
  geld.transfer = 0;
  if (scanIds(ed) < 1) {
    return;
  }
  ed.status = "Fetching rates…";
  invalidate(ed);
  if (geld.crypto.length > 0) {
    let url = "https://api.coingecko.com/api/v3/simple/price?ids=";
    for (let index = 0; index < geld.crypto.length; index += 1) {
      if (index > 0) {
        url += ",";
      }
      url += geld.crypto[index];
    }
    url += "&vs_currencies=usd";
    if (startRequest(url)) {
      geld.stage = 1;
      return;
    }
    appendError("coingecko unavailable");
  }
  geldStartFiat(ed);
}

function geldStartFiat(ed: Editor): void {
  if (geld.fiat.length < 1) {
    geldApply(ed);
    return;
  }
  if (startRequest("https://open.er-api.com/v6/latest/USD")) {
    geld.stage = 2;
    return;
  }
  if (startRequest("https://api.frankfurter.app/latest?from=USD")) {
    geld.stage = 3;
    return;
  }
  appendError("fiat rates unavailable");
  geldApply(ed);
}

// Finish using the response text before starting another request. Only an
// owned boolean crosses that boundary.
function consumeResponse(ed: Editor, result: string, status: number): boolean {
  if (status !== 200 || result.length === 0 || result.length >= 1048576) {
    return false;
  }
  if (geld.stage === 5) {
    return geldApplyQuote(ed, result);
  }
  if (geld.stage === 1) {
    parseCoins(result);
    return true;
  }
  if (geld.stage === 6) {
    parseResolve(result);
    return true;
  }
  if (geld.stage === 7) {
    parseResolvedPrices(result);
    return true;
  }
  if (geld.stage === 8) {
    parseIdentity(result);
    return true;
  }
  return parseFiat(result) > 0;
}

// One frame of the refresh: consumes a finished answer, starts the next
// stage, and applies the rates once every stage has ended. An edit in
// progress is never interrupted; its frame applies the answers instead.
export function geldPoll(ed: Editor): boolean {
  let changed = false;
  if (geld.stage === 4) {
    if (!ed.editFocused) {
      geld.stage = 0;
      geldApply(ed);
      changed = true;
    }
    return changed;
  }
  if (geld.stage === 5 && ed.editFocused) {
    return changed;
  }
  if (geld.stage < 1) {
    return changed;
  }
  if (geld.transfer <= 0) {
    return changed;
  }
  const result = poll(geld.transfer);
  if (result.state === "pending") {
    return changed;
  }
  let received = false;
  if (result.state === "done") {
    received = consumeResponse(ed, result.body, result.status);
  }
  geld.transfer = 0;
  if (geld.stage === 5) {
    if (!received) {
      quoteError(quoteSlots[geld.quoteIndex].symbol);
      changed = true;
    }
    geld.quoteIndex += 1;
    geldNextQuote(ed);
    return changed;
  }
  if (geld.stage === 1) {
    if (!received) {
      appendError("coingecko unavailable");
      changed = true;
    }
    geldStartIdentity(ed);
    return changed;
  }
  if (geld.stage === 6) {
    if (!received && geld.resolving.length > 0) {
      appendError(geld.resolving + " rate unavailable");
      geld.resolving = "";
    }
    geldResolveNext(ed);
    changed = true;
    return changed;
  }
  if (geld.stage === 7) {
    if (!received) {
      appendError("coingecko unavailable");
      changed = true;
    }
    geldStartFiat(ed);
    return changed;
  }
  if (geld.stage === 8) {
    geldIdentityNext(ed);
    changed = true;
    return changed;
  }
  if (geld.stage === 2) {
    if (received) {
      geldApply(ed);
      return true;
    }
    if (startRequest("https://api.frankfurter.app/latest?from=USD")) {
      geld.stage = 3;
      return changed;
    }
    appendError("fiat rates unavailable");
    geldApply(ed);
    return true;
  }
  if (geld.stage === 3) {
    if (!received) {
      appendError("fiat rates unavailable");
      changed = true;
    }
    geldApply(ed);
    changed = true;
  }
  return changed;
}

// Drops a refresh in flight: a document opened over the profile workbook is
// not the profile's to update.
export function geldCancel(): void {
  if (geld.transfer > 0) {
    cancel(geld.transfer);
  }
  geld.transfer = 0;
  geld.stage = 0;
  geld.pending = [];
  geld.resolveAt = 0;
  geld.resolved = [];
  geld.resolving = "";
  geld.check = [];
  geld.checkAt = 0;
}

// Rewrites the rate column with the fetched prices, the pct column with the
// move against each row's previous rate, and saves once. Rows whose rate
// cell is a formula keep their own rate.
export function geldApply(ed: Editor): void {
  // One refresh applies once; the stage ends here whatever happens below.
  geld.stage = 0;
  if (ed.editFocused) {
    // Wait for a frame without an active edit; the answers are ready.
    geld.stage = 4;
    return;
  }
  const book = ed.workbook;
  if (!book) {
    return;
  }
  let changedRows = 0;
  let rows = book.rows(0);
  if (rows > GeldScanRows) {
    rows = GeldScanRows;
  }
  for (let row = 0; row < rows; row += 1) {
    if (rowSection(ed, row) || rowTotal(ed, row)) {
      continue;
    }
    const text = rowText(ed, row, 2);
    if (text.length === 0) {
      continue;
    }
    const found = classify(text);
    if (found.kind === GeldNone) {
      continue;
    }
    const rate = findRate(found.id);
    if (!rate.found) {
      continue;
    }
    const current = rowText(ed, row, 4);
    if (current.length > 0 && current.charAt(0) === "=") {
      continue;
    }
    const previous = Number(current);
    const hadPrevious = current !== "" && previous === previous;
    if (book.setCell(0, row, 4, formatGeneral(rate.value))) {
      changedRows += 1;
    }
    const pct = rowText(ed, row, 5);
    if (hadPrevious && previous > 0 && !(pct.length > 0 && pct.charAt(0) === "=")) {
      const move = (rate.value - previous) / previous;
      book.setCell(0, row, 5, formatGeneral(move));
    }
  }
  if (changedRows > 0) {
    changed(ed);
  }
  geldStartQuotes(ed);
  if (geld.stage === 5) {
    return;
  }
  if (geld.errors.length > 0) {
    ed.status = geld.errors;
    invalidate(ed);
    return;
  }
  if (geld.rates.length < 1) {
    return;
  }
  const now = localTime(Math.floor(Date.now() / 1000));
  ed.status =
    "updated " + pad2(now.hour) + ":" + pad2(now.minute) + ":" + pad2(now.second);
  invalidate(ed);
}
