// Fiat rates from keyless forex tables. Both list units per US dollar, so a
// currency's USD rate is the inverse.

import { numberField, objectField, parseObject } from "./answers";
import type { Price } from "./coingecko";

export const ForexSources = [
  "https://open.er-api.com/v6/latest/USD",
  "https://api.frankfurter.app/latest?from=USD"
];

export function readFiatRates(text: string, codes: string[]): Price[] {
  const rates: Price[] = [];
  const answer = parseObject(text);
  const table = answer ? objectField(answer, "rates") : null;
  if (!table) {
    return rates;
  }
  for (let index = 0; index < codes.length; index += 1) {
    const perDollar = numberField(table, codes[index]);
    if (perDollar > 0) {
      rates.push({ id: codes[index], usd: 1 / perDollar });
    }
  }
  return rates;
}
