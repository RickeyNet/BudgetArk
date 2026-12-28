// BudgetArk - Emergency Fund Resolution
//
// Where the emergency-fund value comes from. When the user designates one or
// more savings accounts as their emergency fund (AssetAccount.isEmergencyFund,
// set in the Bridge account editor), the fund is "linked": its value is the
// sum of those accounts' balances - kept current automatically by
// bank-connection balance pushes - and manual goal contributions are disabled.
// Otherwise the balance is the emergency_fund SavingsGoal plus the Savings
// budget entries the user marked for it (BudgetEntry.forEmergencyFund).
//
// Lives apart from utils/savingsGoals deliberately: these helpers are needed
// by netWorth/achievementDefs/spreadsheetExport, and savingsGoals drags in the
// uuid package, which pure consumers (and their tests) shouldn't inherit.
//
// IMPORTANT for totals: linked EF money already lives in the account balances,
// so any total that sums asset accounts (net worth, Bridge tracked total) must
// not add the EF amount again in linked mode.

import { AssetAccount, BudgetEntry, SavingsGoal } from "../types";
import { entryMonthKey, fulfilledMonthsByBill, isFulfillingEntry } from "./billFulfillment";
import { isUnlinkedSavings, savedAmount } from "./savingsEntries";

export interface EmergencyFundSource {
  /** True when at least one live account is designated as emergency fund. */
  linked: boolean;
  /** The designated live accounts (empty when not linked). */
  accounts: AssetAccount[];
  /** Sum of the designated accounts' balances (0 when not linked). */
  linkedAmount: number;
}

export const getEmergencyFundSource = (
  accounts: AssetAccount[]
): EmergencyFundSource => {
  const designated = accounts.filter(
    (account) => account.isEmergencyFund === true && !account.deletedAt
  );
  return {
    linked: designated.length > 0,
    accounts: designated,
    linkedAmount: designated.reduce((sum, account) => sum + account.balance, 0),
  };
};

/** Saved so far by the matching entries: see utils/savingsEntries. */
const sumSaved = (
  entries: BudgetEntry[],
  counts: (entry: BudgetEntry) => boolean,
  now?: Date
): number => {
  const fulfilled = fulfilledMonthsByBill(entries);
  return entries
    .filter(counts)
    .reduce((sum, entry) => sum + savedAmount(entry, fulfilled, now), 0);
};

/**
 * Total of the Savings entries the user marked as emergency fund, a repeating
 * one once per month that has come due. Unmarked Savings never count: they may
 * be for something else entirely.
 */
export const sumEmergencyFundEntries = (entries: BudgetEntry[], now?: Date): number =>
  sumSaved(entries, (entry) => entry.forEmergencyFund === true && isUnlinkedSavings(entry), now);

/** Savings entries from before the switch existed: neither marked nor declined. */
export const isUndecidedSavingsEntry = (entry: BudgetEntry): boolean =>
  entry.forEmergencyFund === undefined && isUnlinkedSavings(entry);

export const sumUndecidedSavings = (entries: BudgetEntry[], now?: Date): number =>
  sumSaved(entries, isUndecidedSavingsEntry, now);

/**
 * Undecided transactions filed against a marked repeating entry, from its
 * start month on. They take those months' place, so when the user marks the
 * repeating entry they must be marked with it, or the months would count
 * nowhere. One the user declined stays declined.
 */
export const undecidedFiledAgainst = (entries: BudgetEntry[], marked: BudgetEntry): string[] =>
  marked.forEmergencyFund === true && isUnlinkedSavings(marked)
    ? entries
        .filter(
          (entry) =>
            isFulfillingEntry(entry) &&
            entry.fulfillsRecurringId === marked.id &&
            isUndecidedSavingsEntry(entry) &&
            entryMonthKey(entry.date) >= entryMonthKey(marked.date)
        )
        .map((entry) => entry.id)
    : [];

/**
 * What to do about the one-time Bridge notice on this load. "settle" when it
 * isn't needed (nothing undecided, or the fund comes from accounts), so a
 * bank-imported Savings entry weeks later can't bring up a notice about an
 * update; the fund dialog keeps offering to count undecided entries.
 */
export const fundSavingsNotice = (
  settled: boolean,
  entries: BudgetEntry[],
  accounts: AssetAccount[]
): "show" | "settle" | "none" => {
  if (settled) return "none";
  return sumUndecidedSavings(entries) > 0 && !getEmergencyFundSource(accounts).linked
    ? "show"
    : "settle";
};

/**
 * The emergency-fund balance, everywhere it is shown: the designated accounts'
 * total in linked mode, else the saved goal plus the marked Savings entries.
 * Never below 0 (deleting a marked entry can leave a withdrawal behind).
 */
export const resolveEmergencyFundAmount = (
  goals: SavingsGoal[],
  accounts: AssetAccount[],
  entries: BudgetEntry[]
): number => {
  const source = getEmergencyFundSource(accounts);
  if (source.linked) return source.linkedAmount;
  const goal = goals.find((g) => g.category === "emergency_fund" && !g.deletedAt);
  return Math.max(0, (goal?.currentAmount ?? 0) + sumEmergencyFundEntries(entries));
};

/**
 * Build Your Ark owns the emergency-fund target: the Keel step, then Deck (see
 * emergencyFundTarget in debtTrackerMath). A stored
 * emergency_fund goal also carries a targetAmount (stamped when the goal was
 * created), but nothing ever edits that copy, so it goes stale as soon as the
 * user changes the step. Readers overlay the live target instead; the stored copy
 * is deliberately left alone, which also repairs funds already saved with an
 * old target. A fundTarget of 0 (no plan loaded) keeps the stored one.
 */
export const withFundTarget = (goals: SavingsGoal[], fundTarget: number): SavingsGoal[] =>
  fundTarget > 0
    ? goals.map((goal) =>
        goal.category === "emergency_fund" && goal.targetAmount !== fundTarget
          ? { ...goal, targetAmount: fundTarget }
          : goal
      )
    : goals;

export interface EmergencyFundGoalInputs {
  savingsGoals: SavingsGoal[];
  assetAccounts: AssetAccount[];
  /** emergencyFundTarget(...).amount (0 when no debt plan yet). */
  fundTarget: number;
  /** sumEmergencyFundEntries(entries). */
  markedSavings: number;
}

/**
 * The emergency-fund goal a screen should display, or null when there is
 * nothing to show yet. Resolution order:
 *   1. an explicit emergency_fund SavingsGoal, with the live target
 *      (see withFundTarget) and the marked Savings entries added in;
 *   2. else a synthetic goal from the milestone target + the marked
 *      Savings entries, so the fund appears automatically once either is non-zero;
 *   3. in linked mode (designated savings accounts - see
 *      getEmergencyFundSource) the accounts' total overlays currentAmount,
 *      keeping the goal's target for the "x / y" display, and a
 *      synthetic goal is created even when 1-2 produced nothing.
 * Synthetic ids are "__keel_ef__" / "__linked_ef__" - never persisted.
 */
export const resolveEmergencyFundGoal = ({
  savingsGoals,
  assetAccounts,
  fundTarget,
  markedSavings,
}: EmergencyFundGoalInputs): SavingsGoal | null => {
  const explicit = withFundTarget(savingsGoals, fundTarget).find((goal) => goal.category === "emergency_fund");
  const base = explicit
    ? { ...explicit, currentAmount: Math.max(0, explicit.currentAmount + markedSavings) }
    : (fundTarget > 0 || markedSavings > 0
      ? ({
          id: "__keel_ef__",
          name: "Emergency Fund",
          category: "emergency_fund" as const,
          targetAmount: fundTarget,
          currentAmount: Math.max(0, markedSavings),
          createdAt: "",
          updatedAt: "",
        } satisfies SavingsGoal)
      : null);
  const source = getEmergencyFundSource(assetAccounts);
  if (!source.linked) return base;
  return {
    ...(base ?? {
      id: "__linked_ef__",
      name: "Emergency Fund",
      category: "emergency_fund" as const,
      targetAmount: fundTarget,
      createdAt: "",
      updatedAt: "",
    }),
    currentAmount: source.linkedAmount,
  } satisfies SavingsGoal;
};
