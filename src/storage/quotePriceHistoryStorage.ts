/**
 * BudgetArk - Quote Price History Storage
 * File: src/storage/quotePriceHistoryStorage.ts
 *
 * Persists one price per held symbol per day, so the Bridge can say how
 * much of a net-worth change was the market moving (see
 * utils/netWorthAttribution.ts). The quote cache keeps only the latest
 * price, which is not enough to compare two days.
 *
 * DEVICE-LOCAL BY DESIGN, the same policy as quoteCacheStorage and
 * accountValueSnapshotStorage: prices come from this device's own quote
 * fetches, so the history is intentionally excluded from partner sync
 * (SyncDiff) and from backups/exports. Each device builds its own; nothing
 * here is source-of-truth data.
 *
 * All math lives in the util; this shell only reads, atomically updates,
 * and clears the encrypted blob.
 */

import * as EncryptedStorage from "./encryptedStorage";
import type { CachedQuote } from "../types";
import { getDayKey } from "../utils/accountValueHistory";
import {
  sanitizeQuotePriceHistory,
  upsertQuotePrices,
  type QuotePriceHistory,
} from "../utils/netWorthAttribution";

const STORAGE_KEY = "@budgetark_quote_price_history";

export const getQuotePriceHistory = async (): Promise<QuotePriceHistory> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEY);
  if (!raw) return {};
  try {
    return sanitizeQuotePriceHistory(JSON.parse(raw));
  } catch {
    return {};
  }
};

/**
 * Record the cached price of every held symbol for the capture's day. Runs
 * inside `updateItem` so a concurrent capture can't be clobbered by a stale
 * read-modify-write.
 */
export const recordQuotePrices = async (
  quotes: Record<string, CachedQuote>,
  symbols: readonly string[],
  capturedAt: string,
): Promise<QuotePriceHistory> => {
  const dayKey = getDayKey(capturedAt);
  let result: QuotePriceHistory = {};
  await EncryptedStorage.updateItem(STORAGE_KEY, (current) => {
    let stored: unknown = null;
    if (current) {
      try {
        stored = JSON.parse(current);
      } catch {
        stored = null;
      }
    }
    result = upsertQuotePrices(sanitizeQuotePriceHistory(stored), quotes, symbols, dayKey);
    return JSON.stringify(result);
  });
  return result;
};

export const clearQuotePriceHistory = async (): Promise<void> => {
  await EncryptedStorage.removeItem(STORAGE_KEY);
};
