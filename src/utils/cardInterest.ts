/**
 * BudgetArk - Card interest (pure logic)
 * File: src/utils/cardInterest.ts
 *
 * The interest half of Card insights. Benefits only matter for premium
 * cards; interest matters for every card, and is the number most people
 * never add up. This module answers "what has this card cost me in
 * interest?" from two sources:
 *
 *  - Bank sync: issuers post interest as its own statement line, so the
 *    real amount is recorded once per transaction (planInterestSync).
 *  - By hand: one amount per month, typed from the statement, for cards
 *    without a bank connection (setManualInterest).
 *
 * Nothing is invented: year and lifetime totals come only from those
 * records. The one estimate - what a month costs at the current balance
 * and rate - is always reported separately so the UI can label it.
 *
 * Records live in the card-benefits state (same encrypted, per-device
 * key) and are keyed by the Debts-tab card they belong to.
 */

import {
  chargeSignByAccount,
  isStatementRecordId,
  matchesAnyPattern,
  parseBenefitDate,
  sameChargeWindow,
  toDateKey,
} from "./cardBenefits";
import { roundToCents } from "./money";

export interface InterestRecord {
  /** Bank transaction identity key, or `manual:<debtId>:<YYYY-MM>`. */
  id: string;
  debtId: string;
  /** `YYYY-MM-DD` the charge posted (the 1st of the month for manual). */
  date: string;
  amount: number;
  source: "bank" | "manual";
}

/**
 * Wording issuers use for an interest line. Every word of a pattern must
 * appear (see matchesAnyPattern). Guesses until checked against real
 * statements; "interest" alone is deliberately not enough, so a savings
 * "interest paid" line or a merchant with the word in its name is not
 * counted.
 */
export const INTEREST_CHARGE_PATTERNS = [
  "interest charge",
  "interest charged",
  "purchase interest",
  "interest on purchases",
  "cash advance interest",
  "finance charge",
] as const;

/** Wording that marks money coming back, never a charge. */
const INTEREST_EXCLUDE_PATTERNS = ["refund", "reversal", "credit adjustment"] as const;

export const isInterestCharge = (description: string): boolean =>
  matchesAnyPattern(description, INTEREST_CHARGE_PATTERNS) &&
  !matchesAnyPattern(description, INTEREST_EXCLUDE_PATTERNS);

export interface InterestTransaction {
  key: string;
  externalAccountId: string;
  postedAt: string;
  amount: number;
  description: string;
  pending: boolean;
}

/**
 * Record interest lines seen in a bank sync. Pure.
 *
 * Only accounts linked to a Debts-tab card count (that is the card the
 * interest belongs to). Only a line signed as a CHARGE counts, with the
 * charge sign learned per account from the batch (chargeSignByAccount),
 * so a line that reads as interest but is money back is ignored. Pending rows are skipped: the
 * amount can still change. A month the bank has reported replaces a
 * hand-typed amount for that month, so the two are never added together.
 */
export const planInterestSync = (input: {
  records: readonly InterestRecord[];
  accounts: readonly { externalAccountId: string; debtId?: string }[];
  transactions: readonly InterestTransaction[];
}): { records: InterestRecord[]; changed: boolean } => {
  const debtByAccount = new Map<string, string>();
  for (const account of input.accounts) {
    if (account.debtId) debtByAccount.set(account.externalAccountId, account.debtId);
  }
  const known = new Set(input.records.map((record) => record.id));
  const added: InterestRecord[] = [];
  const chargeSigns = chargeSignByAccount(input.transactions);
  for (const tx of input.transactions) {
    const debtId = debtByAccount.get(tx.externalAccountId);
    if (!debtId || tx.pending || known.has(tx.key)) continue;
    const chargeSign = chargeSigns.get(tx.externalAccountId) ?? -1;
    if (!(tx.amount * chargeSign > 0) || !isInterestCharge(tx.description)) continue;
    const date = parseBenefitDate(tx.postedAt);
    if (!date) continue;
    known.add(tx.key);
    added.push({
      id: tx.key,
      debtId,
      date: toDateKey(date),
      amount: roundToCents(Math.abs(tx.amount)),
      source: "bank",
    });
  }
  if (added.length === 0) return { records: [...input.records], changed: false };
  const replaced = new Set(
    added.map((record) => manualInterestId(record.debtId, record.date.slice(0, 7)))
  );
  // A charge already read from an imported statement gives way to the
  // bank's own record of it, one for one, so it is never counted twice.
  for (const record of added) {
    const twin = input.records.find(
      (existing) =>
        !replaced.has(existing.id) &&
        isStatementRecordId(existing.id) &&
        existing.debtId === record.debtId &&
        existing.amount === record.amount &&
        sameChargeWindow(existing.date, record.date)
    );
    if (twin) replaced.add(twin.id);
  }
  return {
    records: [...input.records.filter((r) => !replaced.has(r.id)), ...added],
    changed: true,
  };
};

export const manualInterestId = (debtId: string, monthKey: string): string =>
  `manual:${debtId}:${monthKey}`;

/** `YYYY-MM` for a date. */
export const monthKeyOf = (date: Date): string => toDateKey(date).slice(0, 7);

/**
 * Set the interest typed from a statement for one month (0 or less
 * clears it). Refused - records returned unchanged - when the bank
 * already reported interest for that month: the bank's figure is the
 * real one.
 */
export const setManualInterest = (
  records: readonly InterestRecord[],
  debtId: string,
  monthKey: string,
  amount: number
): InterestRecord[] => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return [...records];
  const bankHasMonth = records.some(
    (r) => r.debtId === debtId && r.source === "bank" && r.date.startsWith(monthKey)
  );
  if (bankHasMonth) return [...records];
  const id = manualInterestId(debtId, monthKey);
  const rest = records.filter((record) => record.id !== id);
  if (!Number.isFinite(amount) || amount <= 0) return rest;
  return [
    ...rest,
    { id, debtId, date: `${monthKey}-01`, amount: roundToCents(amount), source: "manual" },
  ];
};

export type InterestVerdictKind =
  /** Interest was charged this year. */
  | "paying"
  /** A balance and a rate, but no interest recorded this year. */
  | "noneRecorded"
  /** No balance, or a 0% rate: nothing to pay interest on. */
  | "clear"
  /** The minimum payment does not cover a month's interest. */
  | "underwater";

export interface InterestSummary {
  debtId: string;
  thisMonth: number;
  /** Calendar year to date. */
  thisYear: number;
  /** Everything recorded. */
  total: number;
  /** A month's interest at the current balance and rate. An ESTIMATE. */
  estimatedMonthly: number;
  /** Any of this year's figures came from the bank / were typed. */
  hasBank: boolean;
  hasManual: boolean;
  /** Last six calendar months, oldest first, for the small bar chart. */
  months: { key: string; amount: number }[];
  verdict: InterestVerdictKind;
}

export const summarizeInterest = (
  debt: { id: string; balance: number; rate: number; minPayment: number },
  records: readonly InterestRecord[],
  now: Date
): InterestSummary => {
  const mine = records.filter((record) => record.debtId === debt.id);
  const year = String(now.getFullYear());
  const currentMonth = monthKeyOf(now);
  const months: { key: string; amount: number }[] = [];
  for (let back = 5; back >= 0; back -= 1) {
    months.push({
      key: monthKeyOf(new Date(now.getFullYear(), now.getMonth() - back, 1)),
      amount: 0,
    });
  }
  let thisMonth = 0;
  let thisYear = 0;
  let total = 0;
  let hasBank = false;
  let hasManual = false;
  for (const record of mine) {
    total += record.amount;
    const key = record.date.slice(0, 7);
    const slot = months.find((month) => month.key === key);
    if (slot) slot.amount = roundToCents(slot.amount + record.amount);
    if (key === currentMonth) thisMonth += record.amount;
    if (record.date.startsWith(year)) {
      thisYear += record.amount;
      if (record.source === "bank") hasBank = true;
      else hasManual = true;
    }
  }
  const estimatedMonthly =
    debt.balance > 0 && debt.rate > 0
      ? roundToCents(debt.balance * (debt.rate / 100 / 12))
      : 0;
  const verdict: InterestVerdictKind =
    estimatedMonthly > 0 && debt.minPayment <= estimatedMonthly
      ? "underwater"
      : thisYear > 0
        ? "paying"
        : estimatedMonthly > 0
          ? "noneRecorded"
          : "clear";
  return {
    debtId: debt.id,
    thisMonth: roundToCents(thisMonth),
    thisYear: roundToCents(thisYear),
    total: roundToCents(total),
    estimatedMonthly,
    hasBank,
    hasManual,
    months,
    verdict,
  };
};

/** Interest recorded for a card between two dates (a card's fee year). */
export const interestBetween = (
  records: readonly InterestRecord[],
  debtId: string,
  from: Date,
  to: Date
): number => {
  const start = toDateKey(from);
  const end = toDateKey(to);
  let sum = 0;
  for (const record of records) {
    if (record.debtId === debtId && record.date >= start && record.date <= end) {
      sum += record.amount;
    }
  }
  return roundToCents(sum);
};
