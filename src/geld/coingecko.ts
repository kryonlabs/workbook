// Crypto prices from coingecko: batch USD prices by market id, and the search
// answer that resolves ids the price table does not know.

import { equalIgnoringCase } from "ziran/text/ascii";
import {
  numberField,
  objectField,
  objectList,
  parseObject,
  textField
} from "./answers";
import type { JsonObject } from "./answers";

export interface Price {
  id: string;
  usd: number;
}

// Coins ranked worse than this never take over a document id.
const RenamedRankLimit = 100;
const Unranked = 1000000;

export function pricesUrl(ids: string[]): string {
  let list = "";
  for (let index = 0; index < ids.length; index += 1) {
    list += (index > 0 ? "," : "") + ids[index];
  }
  return `https://api.coingecko.com/api/v3/simple/price?ids=${list}&vs_currencies=usd`;
}

export function searchUrl(query: string): string {
  return "https://api.coingecko.com/api/v3/search?query=" + query;
}

// The positive USD prices the answer holds for `ids`.
export function readPrices(text: string, ids: string[]): Price[] {
  const prices: Price[] = [];
  const table = parseObject(text);
  if (!table) {
    return prices;
  }
  for (let index = 0; index < ids.length; index += 1) {
    const entry = objectField(table, ids[index]);
    const usd = entry ? numberField(entry, "usd") : 0;
    if (usd > 0) {
      prices.push({ id: ids[index], usd });
    }
  }
  return prices;
}

function searchCoins(text: string): JsonObject[] {
  const answer = parseObject(text);
  return answer ? objectList(answer, "coins") : [];
}

function rankOf(coin: JsonObject): number {
  const rank = numberField(coin, "market_cap_rank");
  return rank > 0 ? rank : Unranked;
}

// True when a word of `name` starts with `query`: Canton never matches ton,
// while "Gram (prev. Toncoin)" matches toncoin.
function wordStarts(name: string, query: string): boolean {
  if (query.length === 0) {
    return false;
  }
  let wordStart = true;
  for (let at = 0; at < name.length; at += 1) {
    if (name.charAt(at) === " ") {
      wordStart = true;
      continue;
    }
    if (wordStart && at + query.length <= name.length) {
      if (equalIgnoringCase(name.slice(at, at + query.length), query)) {
        return true;
      }
    }
    wordStart = false;
  }
  return false;
}

// The market id a search answer gives for a document id: an exact market id,
// otherwise the best-ranked coin whose ticker equals the query or whose name
// starts with it. A ranked name match wins over a worse-ranked ticker match,
// which keeps renamed tickers on the coin the document still names. An answer
// without a clear match resolves nothing.
export function resolveCoin(text: string, query: string): string {
  let ticker = "";
  let tickerRank = 0;
  let named = "";
  let namedRank = 0;
  const coins = searchCoins(text);
  for (let index = 0; index < coins.length; index += 1) {
    const coin = coins[index];
    const id = textField(coin, "id");
    if (id.length === 0) {
      continue;
    }
    if (equalIgnoringCase(id, query)) {
      return id;
    }
    const rank = rankOf(coin);
    const symbol = textField(coin, "symbol");
    if (
      symbol.length > 0 &&
      equalIgnoringCase(symbol, query) &&
      (ticker === "" || rank < tickerRank)
    ) {
      ticker = id;
      tickerRank = rank;
    }
    if (
      wordStarts(textField(coin, "name"), query) &&
      (named === "" || rank < namedRank)
    ) {
      named = id;
      namedRank = rank;
    }
  }
  if (
    named.length > 0 &&
    namedRank < Unranked &&
    (ticker === "" || namedRank < tickerRank)
  ) {
    return named;
  }
  return ticker;
}

// For an id the price table answered: the coin that now carries its ticker,
// when the id's own market page is gone from the search answer and a top
// coin holds that exact ticker. Empty when the id still stands.
export function renamedCoin(text: string, query: string): string {
  let match = "";
  let matchRank = 0;
  const coins = searchCoins(text);
  for (let index = 0; index < coins.length; index += 1) {
    const coin = coins[index];
    const id = textField(coin, "id");
    if (id.length === 0) {
      continue;
    }
    if (equalIgnoringCase(id, query)) {
      return "";
    }
    if (!equalIgnoringCase(textField(coin, "symbol"), query)) {
      continue;
    }
    const rank = numberField(coin, "market_cap_rank");
    if (rank > 0 && rank <= RenamedRankLimit && (match === "" || rank < matchRank)) {
      match = id;
      matchRank = rank;
    }
  }
  return match;
}
