/**
 * BudgetArk - Quotes Service
 * File: src/services/quotesService.ts
 *
 * Orchestrates fetching stock prices from the quote-proxy Worker and caching
 * them per-device. This is the ONLY module that talks to the network for the
 * holdings feature; storage and math stay side-effect-light and testable.
 *
 * Design rules this enforces:
 *   - One full refresh per day per device (client gate mirrors the Worker
 *     throttle). In between, a tap may price never-priced symbols: a "top-up"
 *     that sends only those and leaves the daily window alone.
 *   - Never throws into net-worth math: callers always get the best cache we
 *     have; a network/upstream failure just leaves prices stale.
 *   - Sends a stable `x-device` header so the Worker can throttle abuse without
 *     learning anything about the portfolio.
 */

import { MAX_QUOTE_SYMBOLS, QUOTES_APP_KEY, QUOTES_PROXY_URL } from "../config/quotesConfig";
import { getDeviceId } from "../storage/deviceIdStorage";
import { getHoldings, updateHolding } from "../storage/holdingsStorage";
import {
  getQuoteCache,
  saveQuoteCache,
  type QuoteCache,
} from "../storage/quoteCacheStorage";
import {
  collectSymbols,
  holdingKind,
  normalizeSymbol,
  planQuoteRequest,
  unpricedSymbols,
} from "../utils/holdingsMath";
import type { CachedQuote } from "../types";

/** Outcome of a refresh attempt, for callers that want to surface status. */
export type RefreshOutcome =
  | "updated" // fetched fresh prices from the Worker
  | "partial" // got some prices; the rest are warming server-side - retry soon
  | "fresh" // cache still within the daily window; no call made
  | "no-symbols" // user holds nothing to price
  | "rate-limited" // Worker throttled this device (429)
  | "top-up-refused" // new symbols can't be priced before the next daily update
  | "unavailable"; // network/upstream failure; cache left as-is

export interface RefreshResult {
  outcome: RefreshOutcome;
  cache: QuoteCache;
  /** Symbols the Worker couldn't price this pass (only set for "partial"). */
  pending?: string[];
  /** Requested symbols the provider has no price for (only set for "updated"). */
  unpriced?: string[];
}

/** Network timeout for the Worker call - prices are non-critical, fail fast. */
const REQUEST_TIMEOUT_MS = 10_000;

const buildUrl = (symbols: string[], topUp: boolean): string => {
  const capped = symbols.slice(0, MAX_QUOTE_SYMBOLS);
  const query = encodeURIComponent(capped.join(","));
  return `${QUOTES_PROXY_URL}/quotes?symbols=${query}${topUp ? "&topup=1" : ""}`;
};

/**
 * Refresh prices if due. Reads live holdings, applies the daily gate, and on
 * a successful fetch merges the new prices into the per-device cache and
 * stamps `lastFetchedAt`. Returns the resulting cache regardless of outcome so
 * the caller can render immediately.
 *
 * @param options.force  an explicit tap: skip the daily gate, asking only for
 *                       never-priced symbols when there are any (planQuoteRequest)
 * @param options.now    injectable clock for tests (defaults to Date.now())
 */
export const refreshQuotes = async (
  options: { force?: boolean; now?: number } = {},
): Promise<RefreshResult> => {
  const now = options.now ?? Date.now();
  const cache = await getQuoteCache();

  const holdings = await getHoldings();
  const symbols = collectSymbols(holdings);
  if (symbols.length === 0) {
    return { outcome: "no-symbols", cache };
  }

  const plan = planQuoteRequest({
    symbols,
    quotes: cache.quotes,
    lastFetchedAt: cache.lastFetchedAt,
    now,
    force: options.force === true,
  });
  if (plan.mode === "none") {
    return { outcome: "fresh", cache };
  }
  const topUp = plan.mode === "top-up";
  const requested = plan.symbols.slice(0, MAX_QUOTE_SYMBOLS);

  let deviceId: string;
  try {
    deviceId = await getDeviceId();
  } catch {
    deviceId = "";
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    // Always send the shared app key; add the device id when we have one (it
    // drives the Worker's per-device daily throttle).
    const headers: Record<string, string> = { "x-app-key": QUOTES_APP_KEY };
    if (deviceId) headers["x-device"] = deviceId;
    const res = await fetch(buildUrl(requested, topUp), {
      method: "GET",
      headers,
      signal: controller.signal,
    });

    if (res.status === 429 && topUp) {
      // Out of top-ups for today (or a Worker that predates them). The daily
      // window belongs to full refreshes, so leave its stamp alone.
      return { outcome: "top-up-refused", cache };
    }

    if (res.status === 429) {
      // Server already served this device today. Respect the window
      // locally so we don't keep re-asking - stamp lastFetchedAt to now.
      const next: QuoteCache = { ...cache, lastFetchedAt: new Date(now).toISOString() };
      await saveQuoteCache(next);
      return { outcome: "rate-limited", cache: next };
    }

    if (!res.ok) {
      return { outcome: "unavailable", cache };
    }

    const body = (await res.json()) as {
      quotes?: Record<string, CachedQuote>;
      pending?: string[];
    };
    const fetched = body.quotes ?? {};

    // Merge over the existing cache so symbols the Worker couldn't price keep
    // their last known value instead of disappearing.
    const mergedQuotes: Record<string, CachedQuote> = { ...cache.quotes };
    for (const [symbol, quote] of Object.entries(fetched)) {
      if (quote && Number.isFinite(quote.price)) {
        mergedQuotes[symbol] = quote;
      }
    }

    // Anchor any proxy-tracked holding (e.g. a 401k index fund riding VOO) that
    // doesn't have an anchor price yet, now that its proxy may be priced. This
    // is what lets it start drifting with the index; it's one-time per holding
    // (guarded on anchorPrice == null) so it's idempotent across refreshes -
    // and it runs before the partial/full split so a partial pass that DID
    // price the proxy still anchors it.
    for (const h of holdings) {
      if (holdingKind(h) === "proxy" && h.anchorPrice == null) {
        const px = mergedQuotes[normalizeSymbol(h.symbol)]?.price;
        if (typeof px === "number" && Number.isFinite(px) && px > 0) {
          await updateHolding(h.id, { anchorPrice: px });
        }
      }
    }

    // The Worker prices at most a provider-minute's worth of symbols per call;
    // anything it had to defer comes back in `pending` (and it skips the
    // per-device throttle for such responses). Keep what we got but DON'T
    // stamp lastFetchedAt: the daily gate stays open so a retry in a few
    // minutes - after the Worker's cron warmer has filled the gap - completes
    // the set.
    const pending = Array.isArray(body.pending)
      ? body.pending.filter((s): s is string => typeof s === "string")
      : [];
    if (pending.length > 0) {
      const partial: QuoteCache = {
        quotes: mergedQuotes,
        lastFetchedAt: cache.lastFetchedAt,
      };
      await saveQuoteCache(partial);
      return { outcome: "partial", cache: partial, pending };
    }

    const next: QuoteCache = {
      quotes: mergedQuotes,
      // A top-up only covered the new symbols; stamping it would push the
      // next refresh of everything else back a day.
      lastFetchedAt: topUp ? cache.lastFetchedAt : new Date(now).toISOString(),
    };
    await saveQuoteCache(next);

    return {
      outcome: "updated",
      cache: next,
      unpriced: unpricedSymbols(requested, mergedQuotes),
    };
  } catch {
    // Network error, abort/timeout, or bad JSON - keep the stale cache and
    // DON'T stamp lastFetchedAt, so the next opportunity retries.
    return { outcome: "unavailable", cache };
  } finally {
    clearTimeout(timer);
  }
};
