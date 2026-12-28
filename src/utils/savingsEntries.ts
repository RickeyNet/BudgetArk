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
 * Retirement and Investing entries follow the same rule in net worth, but only
 * while no retirement or investment account is tracked: that account's value
 * already holds the money, so adding up months beside it would count it twice.
 *
 * Because the past is derived from the one record, removing or changing it
 * would rewrite money already saved. splitPastSavings turns those months into
 * ordinary entries, so the user can stop or change the saving and keep them.
 */

import { PURE_HOLDINGS_CATEGORIES, type AssetAccount, type BudgetEntry } from "../types";
import {
  entryMonthKey,
  fulfilledMonthsByBill,
  isFulfillingEntry,
  listUnfulfilledOccurrenceMonths,
} from "./billFulfillment";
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

/** Categories whose expenses are money set aside, not spent. */
export const RESERVE_CATEGORIES: ReadonlySet<string> = new Set([
  "Savings",
  "Retirement",
  "Investing",
]);

/**
 * Whether net worth counts a repeating entry once per month saved. Savings
 * always; Retirement and Investing only with no such account tracked.
 */
export const addsUpMonthly = (
  entry: BudgetEntry,
  accounts: readonly AssetAccount[]
): boolean =>
  isUnlinkedSavings(entry) ||
  (entry.type === "expense" &&
    RESERVE_CATEGORIES.has(entry.category) &&
    !entry.linkedAccountId &&
    !entry.deletedAt &&
    !accounts.some(
      (account) => !account.deletedAt && PURE_HOLDINGS_CATEGORIES.includes(account.category)
    ));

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

export interface LinkedPast {
  /** Money saved so far that the account may or may not hold already. */
  total: number;
  /** Transactions filed against the entry, to link to the account with it. */
  filedIds: string[];
  /** Months up to here are settled; the monthly catch-up credits later ones. */
  lastAppliedMonth: string;
}

/**
 * What linking a repeating entry to an account must settle, or null when it
 * has no past month or filed transaction. The balance may already include that
 * money, and the catch-up (utils/linkedAccountRecurring) would add every past
 * month, so the user is asked. Transactions filed against the entry are the
 * same saving: left unlinked, they would count beside the account.
 */
export const pastSavingsOnLink = (
  original: BudgetEntry,
  updated: BudgetEntry,
  entries: readonly BudgetEntry[],
  now: Date = new Date()
): LinkedPast | null => {
  if (original.linkedAccountId || !updated.linkedAccountId || !updated.recurring) return null;
  const filed = entries.filter(
    (entry) =>
      isFulfillingEntry(entry) &&
      entry.fulfillsRecurringId === original.id &&
      entry.type === "expense" &&
      RESERVE_CATEGORIES.has(entry.category) &&
      !entry.linkedAccountId
  );
  const current = localYearMonth(now);
  if (entryMonthKey(updated.date) >= current && filed.length === 0) return null;
  const fulfilled = fulfilledMonthsByBill(entries);
  const months = savedMonths(updated, fulfilled, now);
  // This month is settled once it counts, by itself or through a transaction.
  const settled = months.includes(current) || !!fulfilled.get(original.id)?.has(current);
  return {
    total:
      updated.amount * months.length + filed.reduce((sum, entry) => sum + entry.amount, 0),
    filedIds: filed.map((entry) => entry.id),
    lastAppliedMonth: settled
      ? current
      : localYearMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
  };
};

/**
 * How to delete a repeating Savings entry (`updated` null), stop it or change
 * its amount without losing the months already saved. Null when nothing past is
 * at stake, or when the edit is about the entry as a whole (another category,
 * account or start month), which applies to every month on purpose. `accounts`
 * decides whether a Retirement or Investing entry adds up (addsUpMonthly).
 */
export const splitPastSavings = (
  original: BudgetEntry,
  updated: BudgetEntry | null,
  fulfilled: FulfilledMonths,
  accounts: readonly AssetAccount[],
  now: Date = new Date()
): PastSavingsSplit | null => {
  if (!original.recurring || !addsUpMonthly(original, accounts)) return null;
  if (updated) {
    if (updated.category !== original.category || !addsUpMonthly(updated, accounts)) return null;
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
