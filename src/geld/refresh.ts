// The geld profile's one rate refresh when it opens. Requests run one at a
// time on the http worker and are polled each frame, so the window stays
// responsive. The phases run in order:
//   prices    coingecko USD prices for the crypto ids the rows name
//   renames   a search per answered id, following coins that took its ticker
//   resolve   a search per unanswered id, finding its market id
//   resolved  one price batch for the renamed and resolved market ids
//   forex     fiat rates, from the second table when the first fails
//   apply     the rates written into the sheet, once no cell is being edited
//   quotes    the Holdings sheet's market quotes, one symbol at a time
// An id no source answers keeps its last saved rate.

import { localTime } from "ziran";
import { numberText } from "ziran/formula/number";
import { cancel, poll, start } from "ziran/http/text";
import type { Header } from "ziran/http/text";
import { equalIgnoringCase } from "ziran/text/ascii";
import { settleChange } from "../selection";
import { invalidate, setStatus } from "../state";
import type { WorkbookState } from "../state";
import {
  pricesUrl,
  readPrices,
  renamedCoin,
  resolveCoin,
  searchUrl
} from "./coingecko";
import type { Price } from "./coingecko";
import { ForexSources, readFiatRates } from "./forex";
import { applyQuote, holdingsSheet, quoteUrl, QuoteSlots, slotHeld } from "./quotes";
import {
  MoveColumn,
  profileText,
  ProfileSheet,
  RateColumn,
  rowAsset,
  scannedRows
} from "./rows";

type Phase =
  "idle" | "prices" | "renames" | "resolve" | "resolved" | "forex" | "apply" | "quotes";

interface Rename {
  from: string;
  to: string;
}

interface Refresh {
  phase: Phase;
  transfer: number;
  crypto: string[];
  fiat: string[];
  rates: Price[];
  problems: string;
  searches: string[];
  searchAt: number;
  renames: Rename[];
  forexAt: number;
  quoteSheet: number;
  quoteAt: number;
  quotesWritten: number;
}

const MaxIds = 24;
const TimeoutMs = 8000;
const MaxAnswerBytes = 5242880;
const MaxAnswerLength = 1048576;
const NoHeaders: Header[] = [];

const refresh: Refresh = {
  phase: "idle",
  transfer: 0,
  crypto: [],
  fiat: [],
  rates: [],
  problems: "",
  searches: [],
  searchAt: 0,
  renames: [],
  forexAt: 0,
  quoteSheet: -1,
  quoteAt: 0,
  quotesWritten: 0
};

function listed(list: string[], id: string): boolean {
  for (let index = 0; index < list.length; index += 1) {
    if (equalIgnoringCase(list[index], id)) {
      return true;
    }
  }
  return false;
}

function addUnique(list: string[], id: string): void {
  if (!listed(list, id) && list.length < MaxIds) {
    list.push(id);
  }
}

function storeRate(id: string, usd: number): void {
  for (let index = 0; index < refresh.rates.length; index += 1) {
    if (refresh.rates[index].id === id) {
      refresh.rates[index].usd = usd;
      return;
    }
  }
  refresh.rates.push({ id, usd });
}

function storeRates(prices: Price[]): void {
  for (let index = 0; index < prices.length; index += 1) {
    storeRate(prices[index].id, prices[index].usd);
  }
}

function rateOf(id: string): Price | null {
  for (let index = 0; index < refresh.rates.length; index += 1) {
    if (refresh.rates[index].id === id) {
      return refresh.rates[index];
    }
  }
  return null;
}

function problem(message: string): void {
  refresh.problems += (refresh.problems.length > 0 ? "; " : "") + message;
}

// Starts a GET request for the current phase; false when it could not start.
function request(url: string, phase: Phase): boolean {
  const started = start({
    url,
    method: "GET",
    headers: NoHeaders,
    body: "",
    timeout: TimeoutMs,
    maxBytes: MaxAnswerBytes
  });
  if (started.state !== "started") {
    refresh.transfer = 0;
    return false;
  }
  refresh.transfer = started.id;
  refresh.phase = phase;
  return true;
}

// Collects the fiat codes and crypto ids the profile rows name. US dollars
// need no request.
function collectIds(wb: WorkbookState): void {
  refresh.crypto = [];
  refresh.fiat = [];
  for (let row = 0; row < scannedRows(wb); row += 1) {
    const asset = rowAsset(wb, row);
    if (asset.kind === "fiat" && !equalIgnoringCase(asset.id, "USD")) {
      addUnique(refresh.fiat, asset.id);
    } else if (asset.kind === "coin") {
      addUnique(refresh.crypto, asset.id);
    }
  }
  storeRate("USD", 1);
}

function startRenames(wb: WorkbookState): void {
  refresh.searches = [];
  refresh.searchAt = 0;
  refresh.renames = [];
  for (let index = 0; index < refresh.crypto.length; index += 1) {
    if (rateOf(refresh.crypto[index])) {
      refresh.searches.push(refresh.crypto[index]);
    }
  }
  nextRename(wb);
}

function nextRename(wb: WorkbookState): void {
  while (refresh.searchAt < refresh.searches.length) {
    refresh.searchAt += 1;
    if (request(searchUrl(refresh.searches[refresh.searchAt - 1]), "renames")) {
      return;
    }
  }
  startResolve(wb);
}

function startResolve(wb: WorkbookState): void {
  refresh.searches = [];
  refresh.searchAt = 0;
  for (let index = 0; index < refresh.crypto.length; index += 1) {
    if (!rateOf(refresh.crypto[index])) {
      refresh.searches.push(refresh.crypto[index]);
    }
  }
  nextResolve(wb);
}

function nextResolve(wb: WorkbookState): void {
  while (refresh.searchAt < refresh.searches.length) {
    const id = refresh.searches[refresh.searchAt];
    refresh.searchAt += 1;
    if (request(searchUrl(id), "resolve")) {
      return;
    }
    problem(id + " rate unavailable");
  }
  startResolvedPrices(wb);
}

function currentSearch(): string {
  return refresh.searches[refresh.searchAt - 1];
}

function startResolvedPrices(wb: WorkbookState): void {
  const ids: string[] = [];
  for (let index = 0; index < refresh.renames.length; index += 1) {
    addUnique(ids, refresh.renames[index].to);
  }
  if (ids.length === 0) {
    startForex(wb);
    return;
  }
  if (!request(pricesUrl(ids), "resolved")) {
    problem("coingecko unavailable");
    startForex(wb);
  }
}

function startForex(wb: WorkbookState): void {
  if (refresh.fiat.length === 0) {
    applyRates(wb);
    return;
  }
  while (refresh.forexAt < ForexSources.length) {
    refresh.forexAt += 1;
    if (request(ForexSources[refresh.forexAt - 1], "forex")) {
      return;
    }
  }
  problem("fiat rates unavailable");
  applyRates(wb);
}

function clockText(): string {
  const now = localTime(Math.floor(Date.now() / 1000));
  const pad = (value: number): string => (value < 10 ? "0" : "") + String(value);
  return pad(now.hour) + ":" + pad(now.minute) + ":" + pad(now.second);
}

// Writes each row's rate into column E and its move against the previous
// rate into F. Rows whose rate or move is a formula keep it.
function writeRates(wb: WorkbookState): void {
  const book = wb.book;
  if (!book) {
    return;
  }
  let written = 0;
  for (let row = 0; row < scannedRows(wb); row += 1) {
    const asset = rowAsset(wb, row);
    const rate = asset.kind === "none" ? null : rateOf(asset.id);
    const current = profileText(wb, row, RateColumn);
    if (!rate || current.charAt(0) === "=") {
      continue;
    }
    const previous = Number(current);
    if (book.setCell(ProfileSheet, row, RateColumn, numberText(rate.usd))) {
      written += 1;
    }
    const knownPrevious = current !== "" && previous === previous && previous > 0;
    if (knownPrevious && profileText(wb, row, MoveColumn).charAt(0) !== "=") {
      book.setCell(
        ProfileSheet,
        row,
        MoveColumn,
        numberText((rate.usd - previous) / previous)
      );
    }
  }
  if (written > 0) {
    settleChange(wb);
  }
}

// Applies the collected rates once no cell is being edited, then moves on
// to the quotes.
function applyRates(wb: WorkbookState): void {
  if (wb.edit.focused) {
    refresh.phase = "apply";
    return;
  }
  writeRates(wb);
  refresh.quoteSheet = holdingsSheet(wb);
  refresh.quoteAt = 0;
  refresh.quotesWritten = 0;
  if (refresh.quoteSheet >= 0 && nextQuote(wb)) {
    return;
  }
  refresh.phase = "idle";
  setStatus(
    wb,
    refresh.problems.length > 0 ? refresh.problems : "updated " + clockText()
  );
}

// Requests the next held slot's quote; false when no slot is left.
function nextQuote(wb: WorkbookState): boolean {
  while (refresh.quoteAt < QuoteSlots.length) {
    const slot = QuoteSlots[refresh.quoteAt];
    if (slotHeld(wb, refresh.quoteSheet, slot)) {
      if (request(quoteUrl(slot.symbol), "quotes")) {
        setStatus(wb, "Updating prices…");
        return true;
      }
      problem(slot.symbol + " quote unavailable");
    }
    refresh.quoteAt += 1;
  }
  return false;
}

function finishQuotes(wb: WorkbookState): void {
  refresh.phase = "idle";
  if (refresh.problems.length > 0) {
    setStatus(wb, refresh.problems);
  } else if (refresh.quotesWritten > 0) {
    setStatus(wb, "Prices and rates updated");
  }
}

// Handles a finished request of the current phase; `answer` is empty when
// the request failed.
function answered(wb: WorkbookState, answer: string): void {
  const ok = answer.length > 0;
  const phase = refresh.phase;
  if (phase === "prices") {
    if (ok) {
      storeRates(readPrices(answer, refresh.crypto));
    } else {
      problem("coingecko unavailable");
    }
    startRenames(wb);
  } else if (phase === "renames") {
    const renamed = ok ? renamedCoin(answer, currentSearch()) : "";
    if (renamed.length > 0) {
      refresh.renames.push({ from: currentSearch(), to: renamed });
    }
    nextRename(wb);
  } else if (phase === "resolve") {
    const coin = ok ? resolveCoin(answer, currentSearch()) : "";
    if (coin.length > 0 && !equalIgnoringCase(coin, currentSearch())) {
      refresh.renames.push({ from: currentSearch(), to: coin });
    } else {
      problem(currentSearch() + " rate unavailable");
    }
    nextResolve(wb);
  } else if (phase === "resolved") {
    if (ok) {
      const ids: string[] = [];
      for (let index = 0; index < refresh.renames.length; index += 1) {
        ids.push(refresh.renames[index].to);
      }
      const prices = readPrices(answer, ids);
      for (let index = 0; index < refresh.renames.length; index += 1) {
        for (let at = 0; at < prices.length; at += 1) {
          if (prices[at].id === refresh.renames[index].to) {
            storeRate(refresh.renames[index].from, prices[at].usd);
          }
        }
      }
    } else {
      problem("coingecko unavailable");
    }
    startForex(wb);
  } else if (phase === "forex") {
    const rates = ok ? readFiatRates(answer, refresh.fiat) : [];
    if (rates.length > 0) {
      storeRates(rates);
      applyRates(wb);
    } else {
      startForex(wb);
    }
  } else if (phase === "quotes") {
    const slot = QuoteSlots[refresh.quoteAt];
    if (ok && applyQuote(wb, refresh.quoteSheet, slot, answer)) {
      refresh.quotesWritten += 1;
      settleChange(wb);
    } else {
      problem(slot.symbol + " quote unavailable");
    }
    refresh.quoteAt += 1;
    if (!nextQuote(wb)) {
      finishQuotes(wb);
    }
  }
}

// Begins the refresh; the profile rows decide which rates it fetches.
export function startRefresh(wb: WorkbookState): void {
  refresh.phase = "idle";
  refresh.transfer = 0;
  refresh.rates = [];
  refresh.problems = "";
  refresh.forexAt = 0;
  collectIds(wb);
  if (refresh.crypto.length + refresh.fiat.length === 0) {
    return;
  }
  setStatus(wb, "Fetching rates…");
  if (refresh.crypto.length > 0) {
    if (request(pricesUrl(refresh.crypto), "prices")) {
      return;
    }
    problem("coingecko unavailable");
  }
  startForex(wb);
}

// One frame of the refresh; true when it changed what the window shows. An
// edit in progress holds the rates and quotes back until it ends.
export function pollRefresh(wb: WorkbookState): boolean {
  if (refresh.phase === "apply") {
    if (wb.edit.focused) {
      return false;
    }
    applyRates(wb);
    return true;
  }
  if (refresh.phase === "idle" || refresh.transfer <= 0) {
    return false;
  }
  if (refresh.phase === "quotes" && wb.edit.focused) {
    return false;
  }
  const result = poll(refresh.transfer);
  if (result.state === "pending") {
    return false;
  }
  refresh.transfer = 0;
  let answer = "";
  if (
    result.state === "done" &&
    result.status === 200 &&
    result.body.length < MaxAnswerLength
  ) {
    answer = result.body;
  }
  answered(wb, answer);
  invalidate(wb);
  return true;
}

// Drops a refresh in flight: another document opened in the profile's
// window is not the profile's to update.
export function cancelRefresh(): void {
  if (refresh.transfer > 0) {
    cancel(refresh.transfer);
  }
  refresh.transfer = 0;
  refresh.phase = "idle";
  refresh.searches = [];
  refresh.searchAt = 0;
  refresh.renames = [];
}
