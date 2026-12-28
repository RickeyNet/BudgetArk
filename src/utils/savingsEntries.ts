/**
 * BudgetArk - Saved Money From Entries
 * File: src/utils/savingsEntries.ts
 *
 * How much money a Savings entry has put aside so far. A repeating entry is
 * one stored record, so its amount alone says what one month saves, not what
 * has been saved: it counts once for every month that has come due. A month
 * whose real transaction was filed against it ("Applies to bill") counts
 * through that transaction instead, never both - the same rule as the budget
 * (utils/billFulfillment). Used by the emergency fund and net worth.
 *
 * Because the past is derived from the one record, removing or changing it
 * would rewrite money already saved. splitPastSavings turns those months into
 * ordinary entries, so the user can stop or change the saving and keep them.
 */

import type { BudgetEntry } from "../types";
import { entryMonthKey, listUnfulfilledOccurrenceMonths } from "./billFulfillment";
import { buildEntryDateISO, dayOfMonthFromIso, lastDayOfYearMonth, localYearMonth } from "./entryDate";
import { getRecurrenceInterval, isEntryActiveInMonth } from "./recurrence";

type FulfilledMonths = ReadonlyMap<string, ReadonlySet<string>>;

/**
 * A Savings expense whose money isn't already in a tracked account. Entries
 * linked to an account live in that account's balance.
 */
export const isUnlinkedSavings = (entry: BudgetEntry): boolean =>
  entry.type === "expense" &&
  entry.category === "Savings" &&
  !entry.linkedAccountId &&
  !entry.deletedAt;

/**
 * The months this entry has saved money in, up to today. `fulfilled` is
 * fulfilledMonthsByBill of ALL entries. The first month counts even before its
 * day, as a one-off entry does; a later one counts once its day has come.
 */
export const savedMonths = (
  entry: BudgetEntry,
  fulfilled: FulfilledMonths,
  now: Date = new Date()
): string[] => {
  const start = entryMonthKey(entry.date);
  if (!entry.recurring) return [start];
  const current = localYearMonth(now);
  const dueDay = Math.min(dayOfMonthFromIso(entry.date), lastDayOfYearMonth(current));
  return listUnfulfilledOccurrenceMonths(
    entry,
    fulfilled,
    start,
    start > current ? start : current
  ).filter((month) => month === start || month < current || now.getDate() >= dueDay);
};

/** Money this entry has put aside so far. */
export const savedAmount = (
  entry: BudgetEntry,
  fulfilled: FulfilledMonths,
  now: Date = new Date()
): number => entry.amount * savedMonths(entry, fulfilled, now).length;

export interface PastSavingsSplit {
  /** One ordinary entry per month to keep. The caller gives them ids. */
  kept: Omit<BudgetEntry, "id">[];
  /** Money the user keeps, including what stays on a stopped entry itself. */
  keptTotal: number;
  /** The entry to save in place of `updated`; null when it is being deleted. */
  next: BudgetEntry | null;
}

/**
 * How to delete a repeating Savings entry (`updated` null), stop it or change
 * its amount without losing the months already saved. Null when nothing past is
 * at stake, or when the edit is about the entry as a whole (another category,
 * account or start month), which applies to every month on purpose.
 */
export const splitPastSavings = (
  original: BudgetEntry,
  updated: BudgetEntry | null,
  fulfilled: FulfilledMonths,
  now: Date = new Date()
): PastSavingsSplit | null => {
  if (!original.recurring || !isUnlinkedSavings(original)) return null;
  if (updated) {
    if (!isUnlinkedSavings(updated)) return null;
    if (
      updated.recurring &&
      updated.amount === original.amount &&
      getRecurrenceInterval(updated) === getRecurrenceInterval(original)
    ) {
      return null;
    }
  }
  const current = localYearMonth(now);
  const saved = savedMonths(original, fulfilled, now);
  if (!saved.some((month) => month < current)) return null;

  // Deleting keeps every month. Stopping leaves the entry itself as the
  // one-off for its own month. A new amount starts this month.
  const months = !updated
    ? saved
    : updated.recurring
      ? saved.filter((month) => month < current)
      : saved.filter((month) => month !== entryMonthKey(updated.date));
  if (months.length === 0) return null;

  // What belongs to the repeating record or to one bank transaction stays off
  // the copies, and so do receipts (two entries must not own one photo).
  const {
    id: _id,
    recurring: _recurring,
    recurrenceInterval: _interval,
    paymentUrl: _url,
    lastAppliedMonth: _applied,
    attachments: _attachments,
    source: _source,
    externalTxId: _tx,
    ...rest
  } = original;
  const day = dayOfMonthFromIso(original.date);
  const stamp = now.toISOString();
  return {
    kept: months.map((month) => ({
      ...rest,
      date: buildEntryDateISO(month, day),
      createdAt: stamp,
      updatedAt: stamp,
    })),
    keptTotal: original.amount * (updated?.recurring ? months : saved).length,
    next: updated?.recurring ? startFrom(updated, current) : updated,
  };
};

/** The entry with its start moved to its first occurrence in or after `month`. */
const startFrom = (entry: BudgetEntry, month: string): BudgetEntry => {
  if (entryMonthKey(entry.date) >= month) return entry;
  const [year, monthNumber] = month.split("-").map(Number);
  for (let i = 0; i < 12; i++) {
    const key = localYearMonth(new Date(year, monthNumber - 1 + i, 1));
    if (isEntryActiveInMonth(entry, key)) {
      return { ...entry, date: buildEntryDateISO(key, dayOfMonthFromIso(entry.date)) };
    }
  }
  return entry;
};
