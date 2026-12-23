/**
 * BudgetArk - Holdings Math
 * File: src/utils/holdingsMath.ts
 *
 * Pure helpers for the Live Stock Holdings feature: the daily-refresh gate,
 * market-value math, and symbol collection. Kept dependency-free (no React
 * Native, no storage) so it's unit-testable under the ts-jest/node config and
 * reusable by both the service layer and net-worth aggregation.
 */

import type { CachedQuote, Holding } from "../types";
import { convertAmount, USD_EXCHANGE_RATES } from "./currencyConversion";

/** One refresh per day per device - matches the Worker's throttle window. */
export const QUOTE_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * Symbol shape the Worker accepts: uppercase alnum, `.`/`-` for class shares /
 * indices, and `/` for crypto pairs (e.g. BTC/USD). Kept in sync with the same
 * regex in the Worker (`parseSymbols`) and `recordValidators`.
 */
const SYMBOL_PATTERN = /^[A-Z0-9./-]{1,15}$/;

/** True if a raw ticker string is well-formed once uppercased + trimmed. */
export const isValidSymbol = (symbol: string): boolean =>
  SYMBOL_PATTERN.test(symbol.trim().toUpperCase());

/** Normalize a ticker to the canonical uppercase, trimmed form. */
export const normalizeSymbol = (symbol: string): string =>
  symbol.trim().toUpperCase();

/**
 * The currency a symbol's quoted price is denominated in. Crypto pairs carry
 * it explicitly after the slash (BTC/USD -> USD, ETH/EUR -> EUR); a plain
 * stock/ETF ticker is assumed USD, since the Worker's provider prices US
 * listings in USD. This is what lets us convert a holding's market value into
 * the user's display currency (everything else stored is already in it).
 */
export const quoteCurrency = (symbol: string): string => {
  const normalized = normalizeSymbol(symbol);
  const slash = normalized.indexOf("/");
  if (slash >= 0) {
    const quote = normalized.slice(slash + 1).trim();
    if (quote) return quote;
  }
  return "USD";
};

/** True when a symbol is a crypto pair (BTC/USD) rather than a stock/ETF ticker. */
export const isCryptoPair = (symbol: string): boolean => symbol.includes("/");

/** Currencies a newly typed crypto pair may be quoted in: the ones we can always convert. */
export const CRYPTO_QUOTE_CURRENCIES: readonly string[] = Object.keys(USD_EXCHANGE_RATES);

/** Plain letters/digits only, so Yahoo-style "BTC-USD" is refused, not saved as "BTC-USD/USD". */
const COIN_PATTERN = /^[A-Z0-9]+$/;

/**
 * Turn what the user typed into the symbol to store and price, or null when it
 * isn't usable. A bare coin becomes a USD pair, because the provider reads a
 * bare "XRP" as the US-listed stock/ETF with that ticker and returns its price
 * instead. USD is deliberate for every display currency: quotes are converted
 * afterwards, and one shared pair keeps the Worker's price cache small.
 *
 * A pair in a currency we can't always convert (ETH/BTC) is refused, since
 * `convertAmount` would fall back to treating the price as dollars.
 */
export const resolveTickerSymbol = (raw: string, isCrypto: boolean): string | null => {
  const symbol = normalizeSymbol(raw);
  if (!isCrypto && !isCryptoPair(symbol)) return isValidSymbol(symbol) ? symbol : null;

  const [coin, currency = "USD", ...extra] = symbol.split("/").map((part) => part.trim());
  if (extra.length > 0 || !COIN_PATTERN.test(coin)) return null;
  if (!CRYPTO_QUOTE_CURRENCIES.includes(currency)) return null;
  const pair = `${coin}/${currency}`;
  return isValidSymbol(pair) ? pair : null;
};

/**
 * Optional conversion context for the value helpers below. When
 * `displayCurrency` is set, a holding's market value (computed in its quote
 * currency) is converted into it via `rates` (units-per-USD, defaulting to the
 * static fallback table). Omitting it leaves values in their raw quote
 * currency - the pre-conversion behavior, and a no-op for USD-only portfolios
 * since a USD quote into a USD display currency converts 1:1.
 */
export interface HoldingValueOptions {
  displayCurrency?: string;
  rates?: Record<string, number>;
}

/**
 * Convert a raw market value from a symbol's quote currency into the display
 * currency, if one was requested. Same currency in/out (the common USD case)
 * returns the value untouched.
 */
const toDisplayCurrency = (
  rawValue: number,
  symbol: string,
  opts?: HoldingValueOptions,
): number => {
  if (!opts?.displayCurrency) return rawValue;
  return convertAmount(rawValue, quoteCurrency(symbol), opts.displayCurrency, opts.rates);
};

/**
 * Decide whether a quote refresh is due. Returns true when we've never
 * fetched, the stored timestamp is unparseable, or a full interval has
 * elapsed. The client gate mirrors the Worker's server-side throttle so a
 * well-behaved app rarely makes a call the server would only reject.
 */
export const isQuoteRefreshDue = (
  lastFetchedAt: string | null | undefined,
  now: number,
  intervalMs: number = QUOTE_REFRESH_INTERVAL_MS,
): boolean => {
  if (!lastFetchedAt) return true;
  const last = new Date(lastFetchedAt).getTime();
  if (!Number.isFinite(last)) return true;
  return now - last >= intervalMs;
};

/**
 * How a holding is valued:
 *   - "ticker": a plain stock/ETF/crypto position, value = shares × live price.
 *   - "proxy":  a 401k fund with no ticker that rides a proxy index (its value
 *     drifts with `symbol`'s price from an entered anchor).
 *   - "manual": a fund with no ticker and no proxy; a fixed user-entered value.
 * Discriminated by which optional fields are set, so legacy holdings (neither
 * field) are always "ticker".
 */
export type HoldingKind = "ticker" | "proxy" | "manual";

export const holdingKind = (holding: Holding): HoldingKind => {
  if (holding.anchorValue != null) return "proxy";
  if (holding.manualValue != null) return "manual";
  return "ticker";
};

/**
 * Distinct, normalized, valid symbols across a set of holdings. Used to build
 * the batched request to the Worker. Order follows first appearance. Manual
 * holdings carry no ticker (their "symbol" is empty), so only ticker and proxy
 * holdings contribute a symbol to fetch.
 */
export const collectSymbols = (holdings: Holding[]): string[] => {
  const seen = new Set<string>();
  for (const holding of holdings) {
    if (holdingKind(holding) === "manual") continue;
    const sym = normalizeSymbol(holding.symbol);
    if (isValidSymbol(sym)) seen.add(sym);
  }
  return [...seen];
};

/** Of these symbols, the ones with no usable cached price. */
export const unpricedSymbols = (
  symbols: readonly string[],
  quotes: Record<string, CachedQuote>,
): string[] => symbols.filter((symbol) => !Number.isFinite(quotes[symbol]?.price));

/** What a price request should cover; "none" means the daily gate is closed. */
export type QuoteRequestPlan = { mode: "full" | "top-up" | "none"; symbols: string[] };

/**
 * Decide what to ask the Worker for. Once a day everything is refreshed. In
 * between, an explicit tap may still price symbols that have never had a
 * price (a new ticker, or a coin switched from its stock ticker) and sends
 * only those, so nobody waits a day to see a holding they just added.
 */
export const planQuoteRequest = (input: {
  symbols: string[];
  quotes: Record<string, CachedQuote>;
  lastFetchedAt: string | null | undefined;
  now: number;
  force: boolean;
}): QuoteRequestPlan => {
  const { symbols, quotes, lastFetchedAt, now, force } = input;
  if (symbols.length === 0) return { mode: "none", symbols: [] };
  if (isQuoteRefreshDue(lastFetchedAt, now)) return { mode: "full", symbols };
  if (!force) return { mode: "none", symbols: [] };
  const unpriced = unpricedSymbols(symbols, quotes);
  return unpriced.length > 0
    ? { mode: "top-up", symbols: unpriced }
    : { mode: "full", symbols };
};

/**
 * Market value of a single holding given the current quote map. Returns 0
 * when there's no cached price (a missing quote must never poison the
 * net-worth total - the position simply contributes nothing until priced).
 */
export const holdingMarketValue = (
  holding: Holding,
  quotes: Record<string, CachedQuote>,
  opts?: HoldingValueOptions,
): number => {
  const kind = holdingKind(holding);

  // Manual-value: a fixed amount already in the user's display currency (a
  // 401k CIT with no ticker). No quote, no conversion.
  if (kind === "manual") {
    return Number.isFinite(holding.manualValue) ? (holding.manualValue as number) : 0;
  }

  // Proxy-tracked: scale the anchored value by the proxy's move since the
  // anchor. The ratio is dimensionless, so anchorValue (display currency) needs
  // no conversion. Until the proxy has a price + an anchor price, hold flat at
  // the entered value.
  if (kind === "proxy") {
    const base = Number.isFinite(holding.anchorValue) ? (holding.anchorValue as number) : 0;
    const quote = quotes[normalizeSymbol(holding.symbol)];
    if (
      quote &&
      Number.isFinite(quote.price) &&
      holding.anchorPrice != null &&
      Number.isFinite(holding.anchorPrice) &&
      holding.anchorPrice > 0
    ) {
      return base * (quote.price / holding.anchorPrice);
    }
    return base;
  }

  const quote = quotes[normalizeSymbol(holding.symbol)];
  if (!quote || !Number.isFinite(quote.price) || !Number.isFinite(holding.shares)) {
    return 0;
  }
  return toDisplayCurrency(holding.shares * quote.price, holding.symbol, opts);
};

/** Total market value across all holdings (priced positions only). */
export const holdingsTotalValue = (
  holdings: Holding[],
  quotes: Record<string, CachedQuote>,
  opts?: HoldingValueOptions,
): number =>
  holdings.reduce((sum, holding) => sum + holdingMarketValue(holding, quotes, opts), 0);

/**
 * Total market value of the holdings belonging to one account (broker),
 * matched by `accountId`. Used for the per-broker subtotal on the Bridge.
 */
export const accountHoldingsValue = (
  accountId: string,
  holdings: Holding[],
  quotes: Record<string, CachedQuote>,
  opts?: HoldingValueOptions,
): number =>
  holdings.reduce(
    (sum, holding) =>
      holding.accountId === accountId
        ? sum + holdingMarketValue(holding, quotes, opts)
        : sum,
    0,
  );

/**
 * Unrealized gain/loss for a holding, or null when it can't be computed
 * (no quote, or no cost basis recorded). costBasis is the TOTAL invested,
 * recorded in the user's display currency, so the market value is converted
 * into that currency before subtracting it.
 */
export const holdingGainLoss = (
  holding: Holding,
  quotes: Record<string, CachedQuote>,
  opts?: HoldingValueOptions,
): number | null => {
  if (holding.costBasis == null || !Number.isFinite(holding.costBasis)) return null;
  // A plain ticker needs a live price to be meaningful; manual/proxy holdings
  // always have a value to compare against (entered directly or anchored).
  if (holdingKind(holding) === "ticker") {
    const quote = quotes[normalizeSymbol(holding.symbol)];
    if (!quote || !Number.isFinite(quote.price)) return null;
  }
  return holdingMarketValue(holding, quotes, opts) - holding.costBasis;
};
