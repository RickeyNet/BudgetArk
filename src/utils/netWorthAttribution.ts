/**
 * BudgetArk - Net Worth Attribution
 * File: src/utils/netWorthAttribution.ts
 *
 * Why: the Bridge chart says net worth moved by some amount, but not
 * whether the user did that or the stock market did. A good month of
 * saving hidden behind a market drop reads as failure, and a lucky month
 * reads as discipline. This module splits a change between two net-worth
 * snapshots into three parts that add up to it exactly:
 *
 *   market   price moves on the holdings the user tracks by ticker
 *   debt     how much the debt total fell (or rose)
 *   added    everything else that moved the accounts: money saved,
 *            contributions, withdrawals, manual balance edits
 *
 * Market movement needs yesterday's prices, and the quote cache keeps
 * only the latest one, so the module also owns a small per-symbol daily
 * price history (recorded on the same capture as the net-worth snapshot;
 * shell in storage/quotePriceHistoryStorage.ts).
 *
 * The market part is the price effect at the shares held now. Shares
 * bought inside the window are counted from the day they were added, so
 * a purchase never shows up as a gain. "added" is deliberately the
 * remainder, not a figure taken from the budget: it then always
 * reconciles with the chart above it, whatever the user did or did not
 * log.
 *
 * Pure: no storage, no clock.
 */

import type { CachedQuote, Holding, NetWorthSnapshot } from "../types";
import { getDayKey, shiftDayKey } from "./accountValueHistory";
import { convertAmount } from "./currencyConversion";
import {
  holdingKind,
  isValidSymbol,
  normalizeSymbol,
  quoteCurrency,
  type HoldingValueOptions,
} from "./holdingsMath";

/* ─── Price history ─── */

/** One recorded price for a symbol, in the symbol's own quote currency. */
export interface QuotePricePoint {
  /** Local calendar day, "YYYY-MM-DD". */
  dayKey: string;
  price: number;
}

/** Per-symbol daily prices, keyed by normalized ticker, ascending by day. */
export type QuotePriceHistory = Record<string, QuotePricePoint[]>;

/** Per-symbol cap (~13 months), matching the per-account value history. */
export const MAX_PRICE_POINTS_PER_SYMBOL = 400;

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isUsablePrice = (price: unknown): price is number =>
  typeof price === "number" && Number.isFinite(price) && price > 0;

/**
 * Record today's price for each symbol still held: one point per symbol
 * per day (a later capture the same day replaces it), sorted and capped.
 * A symbol with no usable cached price keeps its earlier points. A symbol
 * that has gone a full cap's worth of days without a new point is dropped,
 * which is how sold positions age out; a symbol merely missing from
 * `symbols` is kept, so switching the holdings feature off and on again
 * does not erase the baselines.
 */
export const upsertQuotePrices = (
  history: QuotePriceHistory,
  quotes: Record<string, CachedQuote>,
  symbols: readonly string[],
  dayKey: string,
  maxPerSymbol: number = MAX_PRICE_POINTS_PER_SYMBOL,
): QuotePriceHistory => {
  const next: QuotePriceHistory = {};
  const staleBefore = shiftDayKey(dayKey, -maxPerSymbol);
  for (const [symbol, points] of Object.entries(history)) {
    const last = points[points.length - 1];
    if (last && last.dayKey.localeCompare(staleBefore) >= 0) next[symbol] = points;
  }
  for (const raw of symbols) {
    const symbol = normalizeSymbol(raw);
    if (!isValidSymbol(symbol)) continue;
    const price = quotes[symbol]?.price;
    if (!isUsablePrice(price)) continue;
    const kept = (next[symbol] ?? []).filter((point) => point.dayKey !== dayKey);
    kept.push({ dayKey, price });
    kept.sort((a, b) => a.dayKey.localeCompare(b.dayKey));
    next[symbol] = kept.length > maxPerSymbol ? kept.slice(-maxPerSymbol) : kept;
  }
  return next;
};

/**
 * Parse + repair an untrusted stored blob (fail-closed: a malformed
 * symbol, day or price is dropped, never guessed at).
 */
export const sanitizeQuotePriceHistory = (raw: unknown): QuotePriceHistory => {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const history: QuotePriceHistory = {};
  for (const [symbol, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidSymbol(symbol) || normalizeSymbol(symbol) !== symbol) continue;
    if (!Array.isArray(entry)) continue;
    const byDay = new Map<string, number>();
    for (const item of entry) {
      if (typeof item !== "object" || item === null) continue;
      const { dayKey, price } = item as Partial<QuotePricePoint>;
      if (typeof dayKey !== "string" || !DAY_KEY_PATTERN.test(dayKey)) continue;
      if (!isUsablePrice(price)) continue;
      byDay.set(dayKey, price);
    }
    if (byDay.size === 0) continue;
    const points = [...byDay.entries()]
      .map(([dayKey, price]) => ({ dayKey, price }))
      .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
    history[symbol] =
      points.length > MAX_PRICE_POINTS_PER_SYMBOL
        ? points.slice(-MAX_PRICE_POINTS_PER_SYMBOL)
        : points;
  }
  return history;
};

/* ─── Attribution ─── */

export interface NetWorthAttribution {
  startDayKey: string;
  endDayKey: string;
  /** Net-worth change over the window; the three parts sum to this. */
  total: number;
  /**
   * Price movement on ticker-tracked holdings, display currency. Null when
   * no holding could be priced on two different days - the UI then omits
   * the line and `added` carries the whole asset-side change.
   */
  market: number | null;
  /** Fall in total debt (positive = paid down, negative = debt grew). */
  debt: number;
  /** Remainder of the asset-side change: saved/contributed minus withdrawn. */
  added: number;
  /** True when either end of the window carried any debt. */
  hasDebt: boolean;
  /**
   * Set when at least one holding's prices only start after the window
   * does: the latest such first-price day. Market movement before it is
   * inside `added`, so the UI says what day the split is counted from.
   */
  marketSinceDayKey: string | null;
  /**
   * True when a ticker-tracked holding exists but none has two days of
   * prices yet (the day the feature first runs).
   */
  marketPending: boolean;
}

/** Latest point on or before `dayKey`, or null. Points are ascending. */
const pointAtOrBefore = (
  points: QuotePricePoint[],
  dayKey: string,
): QuotePricePoint | null => {
  let found: QuotePricePoint | null = null;
  for (const point of points) {
    if (point.dayKey.localeCompare(dayKey) > 0) break;
    found = point;
  }
  return found;
};

/** Earliest point strictly after `dayKey`, or null. */
const pointAfter = (
  points: QuotePricePoint[],
  dayKey: string,
): QuotePricePoint | null =>
  points.find((point) => point.dayKey.localeCompare(dayKey) > 0) ?? null;

const safeDayKey = (iso: string): string | null => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : getDayKey(date);
};

/**
 * Split the change between two snapshots. Returns null when they are the
 * same day (nothing to explain yet).
 */
export const computeNetWorthAttribution = (input: {
  start: NetWorthSnapshot;
  end: NetWorthSnapshot;
  holdings: Holding[];
  priceHistory: QuotePriceHistory;
  opts?: HoldingValueOptions;
}): NetWorthAttribution | null => {
  const { start, end, holdings, priceHistory, opts } = input;
  if (start.dayKey.localeCompare(end.dayKey) >= 0) return null;

  let market = 0;
  let pricedAny = false;
  let tickerTracked = false;
  let marketSinceDayKey: string | null = null;

  for (const holding of holdings) {
    if (holding.deletedAt) continue;
    const kind = holdingKind(holding);
    // A manual-value fund has no price: its changes are the user's own
    // edits, which belong to "added".
    if (kind === "manual") continue;
    const symbol = normalizeSymbol(holding.symbol);
    if (!isValidSymbol(symbol)) continue;
    tickerTracked = true;

    const points = priceHistory[symbol];
    if (!points || points.length === 0) continue;
    const endPoint = pointAtOrBefore(points, end.dayKey);
    if (!endPoint) continue;

    // A position added inside the window is counted from the day it was
    // added, so buying shares is never read as a market gain.
    const createdDay = safeDayKey(holding.createdAt);
    const fromDay =
      createdDay && createdDay.localeCompare(start.dayKey) > 0
        ? createdDay
        : start.dayKey;
    if (fromDay.localeCompare(end.dayKey) >= 0) continue;

    let basePoint = pointAtOrBefore(points, fromDay);
    let late = false;
    if (!basePoint) {
      basePoint = pointAfter(points, fromDay);
      late = true;
    }
    if (!basePoint || basePoint.dayKey.localeCompare(endPoint.dayKey) >= 0) continue;

    const priceMove = endPoint.price - basePoint.price;
    let effect: number;
    if (kind === "proxy") {
      // The fund's value rides the proxy as anchorValue x price / anchorPrice,
      // already in display currency. No anchor price yet = it holds flat.
      const anchorValue = holding.anchorValue ?? 0;
      const anchorPrice = holding.anchorPrice;
      if (
        !Number.isFinite(anchorValue) ||
        anchorPrice == null ||
        !Number.isFinite(anchorPrice) ||
        anchorPrice <= 0
      ) {
        continue;
      }
      effect = (anchorValue * priceMove) / anchorPrice;
    } else {
      if (!Number.isFinite(holding.shares)) continue;
      const rawEffect = holding.shares * priceMove;
      effect = opts?.displayCurrency
        ? convertAmount(rawEffect, quoteCurrency(symbol), opts.displayCurrency, opts.rates)
        : rawEffect;
    }
    if (!Number.isFinite(effect)) continue;

    market += effect;
    pricedAny = true;
    if (
      late &&
      (marketSinceDayKey === null || basePoint.dayKey.localeCompare(marketSinceDayKey) > 0)
    ) {
      marketSinceDayKey = basePoint.dayKey;
    }
  }

  const total = end.netWorth - start.netWorth;
  const debt = start.totalDebt - end.totalDebt;
  const marketPart = pricedAny ? market : 0;

  return {
    startDayKey: start.dayKey,
    endDayKey: end.dayKey,
    total,
    market: pricedAny ? market : null,
    debt,
    added: total - debt - marketPart,
    hasDebt: Math.abs(start.totalDebt) > 0.005 || Math.abs(end.totalDebt) > 0.005,
    marketSinceDayKey: pricedAny ? marketSinceDayKey : null,
    marketPending: tickerTracked && !pricedAny,
  };
};
