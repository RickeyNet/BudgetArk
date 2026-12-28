/**
 * BudgetArk - Linked Account Balance Changes
 * File: src/utils/linkedBalance.ts
 *
 * What adding, changing or deleting budget entries does to the balance of the
 * accounts they are linked to. A repeating linked entry credits its estimate to
 * the account every month (utils/linkedAccountRecurring), so a real transaction
 * filed against it must not be credited in full on top: it replaces the
 * estimate, and the account moves only by the difference. Removing the
 * transaction gives the month its estimate back. Shared by the Budget screen
 * and the Review Inbox so the two can't disagree. Pure and unit-tested.
 */

import type { AssetAccount, BudgetEntry } from "../types";
import { netBalanceDeltas, type BalanceDelta } from "./assetBalanceDeltas";
import { fulfilledMonthsByBill, isLinkedSaving } from "./billFulfillment";
import { localYearMonth } from "./entryDate";
import { roundToCents } from "./money";

/**
 * Balance changes from one-off entries between two states of the entries.
 * Repeating entries only matter here as the estimate a transaction replaces;
 * one that is added, removed or changed itself is recurringBalanceDeltas'
 * business (or utils/savingsEntries' leaveLinkedAccount).
 */
export const oneOffBalanceDeltas = (
  before: readonly BudgetEntry[],
  after: readonly BudgetEntry[]
): BalanceDelta[] => {
  const linkedAfter = new Set(after.filter(isLinkedSaving).map((entry) => entry.id));
  // One version of each repeating entry for both sides, so its own edit
  // doesn't re-price transactions filed in the past.
  const savings = before.filter((entry) => isLinkedSaving(entry) && linkedAfter.has(entry.id));
  const side = (entries: readonly BudgetEntry[], sign: 1 | -1): BalanceDelta[] => {
    const oneOffs = entries.filter((entry) => !entry.recurring && !entry.deletedAt);
    const filed = fulfilledMonthsByBill([...savings, ...oneOffs]);
    return [
      ...oneOffs.flatMap((entry) =>
        entry.linkedAccountId
          ? [{ accountId: entry.linkedAccountId, amount: sign * entry.amount }]
          : []
      ),
      ...savings.map((saving) => ({
        accountId: saving.linkedAccountId as string,
        amount: -sign * saving.amount * (filed.get(saving.id)?.size ?? 0),
      })),
    ];
  };
  return [...netBalanceDeltas([...side(before, -1), ...side(after, 1)])]
    .map(([accountId, amount]) => ({ accountId, amount: roundToCents(amount) }))
    .filter((delta) => delta.amount !== 0);
};

/**
 * Balance change from saving a repeating entry's edit: this month's amount is
 * replaced by the new one. Nothing to replace when a filed transaction already
 * stands in for this month.
 */
export const recurringBalanceDeltas = (
  original: BudgetEntry,
  updated: BudgetEntry,
  entries: readonly BudgetEntry[],
  now: Date = new Date()
): BalanceDelta[] => {
  const out = original.recurring ? original.linkedAccountId : undefined;
  const into = updated.recurring ? updated.linkedAccountId : undefined;
  if (
    out &&
    out === into &&
    fulfilledMonthsByBill(entries).get(original.id)?.has(localYearMonth(now))
  ) {
    return [];
  }
  return [
    ...(out ? [{ accountId: out, amount: -original.amount }] : []),
    ...(into ? [{ accountId: into, amount: updated.amount }] : []),
  ];
};

/**
 * Net deltas that never take an account below zero: a balance must stay >= 0 to
 * be valid (isAssetAccountItem). Capped here, not on write, so undoing them
 * gives back exactly what was taken.
 */
export const capBalanceDeltas = (
  deltas: BalanceDelta[],
  accounts: readonly AssetAccount[]
): BalanceDelta[] =>
  [...netBalanceDeltas(deltas)].flatMap(([accountId, amount]) => {
    const account = accounts.find((candidate) => candidate.id === accountId);
    if (!account) return [];
    const capped = Math.max(amount, -Math.max(0, account.balance));
    return capped === 0 ? [] : [{ accountId, amount: capped }];
  });
