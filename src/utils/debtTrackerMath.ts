/**
 * BudgetArk - Debt Tracker Math
 * File: src/utils/debtTrackerMath.ts
 *
 * The pure derivations behind the Debts tab: the headline payoff totals, the
 * "Build Your Ark" milestone progress ring for each step, and the
 * strategy-aware payoff ordering of the debt list.
 *
 * These lived inline in `src/screens/DebtTrackerScreen.tsx`, where they could
 * only be verified by eye on a device. Extracting them keeps the screen a thin
 * `useMemo` shell and lets the Jest suite pin the awkward cases - a user with
 * nothing but a mortgage, a debt list with no original balances, tie-breaks
 * between two cards at the same APR - that are painful to reproduce by hand.
 *
 * Pure: no storage, no React, no react-native imports. Currency formatting is
 * injected so the caller's locale/currency preference stays the single source
 * of truth.
 */

import type {
  BudgetEntry,
  Debt,
  DebtMilestoneKey,
  DebtMilestonePlan,
  SavingsGoal,
} from "../types";
import { t } from "../i18n/translate";
import { entriesForMonth } from "./billFulfillment";
import { localizeUsdTarget } from "./currencyConversion";
import { localYearMonth } from "./entryDate";
import { shiftMonthKey } from "./recurringBillDetection";

/* ────────────────────────────── Totals ────────────────────────────── */

export interface DebtTotals {
  /** Sum of current balances. */
  totalDebt: number;
  /** Sum of original balances. */
  totalOriginal: number;
  /** How much has been paid off overall (original - current). */
  totalPaid: number;
  /** `totalPaid / totalOriginal` as a whole percent, 0 when undefined. */
  overallPercent: number;
}

/**
 * Percentage of `paid` against `original`, rounded to a whole number.
 *
 * Guards the two ways this can go wrong: an `original` of 0 (a brand-new user,
 * or a filter that matched nothing) would divide to NaN, and a non-finite
 * input would propagate. Both return 0 - "nothing paid off yet" - rather than
 * rendering "NaN%" in the summary ring.
 */
const toWholePercent = (paid: number, original: number): number => {
  if (!Number.isFinite(paid) || !Number.isFinite(original) || original <= 0) {
    return 0;
  }
  return Math.round((paid / original) * 100);
};

/**
 * Ratio of progress toward clearing `original`, clamped to at most 1.
 *
 * Returns 0 when there is nothing to clear. See the note on the `hull`
 * milestone in `computeMilestoneProgress` for why 0 (and not 1) is the right
 * reading of "you never had any of this kind of debt".
 */
const clearedRatio = (original: number, remaining: number): number => {
  if (!Number.isFinite(original) || !Number.isFinite(remaining) || original <= 0) {
    return 0;
  }
  return Math.min((original - remaining) / original, 1);
};

/** Ratio of `saved` toward `target`, clamped to at most 1; 0 when no target. */
const towardTargetRatio = (saved: number, target: number): number => {
  if (!Number.isFinite(saved) || !Number.isFinite(target) || target <= 0) {
    return 0;
  }
  return Math.min(saved / target, 1);
};

/** Headline totals for the Debts summary card. */
export const summarizeDebtTotals = (debts: Debt[]): DebtTotals => {
  const totalDebt = debts.reduce((sum, debt) => sum + debt.balance, 0);
  const totalOriginal = debts.reduce((sum, debt) => sum + debt.originalBalance, 0);
  const totalPaid = totalOriginal - totalDebt;

  return {
    totalDebt,
    totalOriginal,
    totalPaid,
    overallPercent: toWholePercent(totalPaid, totalOriginal),
  };
};

/* ──────────────────────────── Milestones ──────────────────────────── */

/** What the household can't skip: the basis of the 3 to 6 month fund. */
export const ESSENTIAL_CATEGORIES: readonly string[] = [
  "Housing",
  "Utilities",
  "Insurance",
  "Grocery",
  "Transportation",
  "Healthcare",
];

/** Assumed monthly essentials (USD anchor) until any have been logged. */
const DEFAULT_MONTHLY_ESSENTIALS_USD = 3000;

/** Complete months the averages look back over. */
const SPEND_LOOKBACK_MONTHS = 12;

/**
 * Average per month that has any such spending; null when none does.
 * Months come from entriesForMonth, so a repeating bill counts in every month
 * it is due, not only the one it started in. The month in progress is only
 * used when no complete month has any, since it would drag the average down.
 */
const averageMonthlySpend = (
  entries: BudgetEntry[],
  categories: readonly string[],
  now: Date
): number | null => {
  // Every expense stays in until the month is resolved: a transaction filed
  // under another category still stands in for its bill.
  const expenses = entries.filter((entry) => entry.type === "expense");
  const spentIn = (monthKey: string): number | null => {
    const matching = entriesForMonth(expenses, monthKey).filter((entry) =>
      categories.includes(entry.category)
    );
    return matching.length === 0
      ? null
      : matching.reduce((sum, entry) => sum + entry.amount, 0);
  };
  const current = localYearMonth(now);
  const complete = Array.from({ length: SPEND_LOOKBACK_MONTHS }, (_, i) =>
    spentIn(shiftMonthKey(current, -(i + 1)))
  ).filter((total): total is number => total !== null);
  if (complete.length === 0) return spentIn(current);
  return complete.reduce((sum, value) => sum + value, 0) / complete.length;
};

/** The entry-based inputs of the milestones, for the Debts tab and the Bridge. */
export const milestoneSpendInputs = (
  entries: BudgetEntry[],
  /** The user's currency: the assumed amount is converted into it. */
  currencyCode: string,
  now: Date = new Date()
): Pick<
  MilestoneProgressInput,
  "monthlyEssentialsEstimate" | "retirementInvestingMonthly"
> & {
  /** True when no essentials are logged and the estimate is only a guess. */
  essentialsAssumed: boolean;
} => {
  const essentials = averageMonthlySpend(entries, ESSENTIAL_CATEGORIES, now);
  return {
    monthlyEssentialsEstimate:
      essentials ?? localizeUsdTarget(DEFAULT_MONTHLY_ESSENTIALS_USD, currencyCode),
    essentialsAssumed: essentials === null,
    retirementInvestingMonthly: averageMonthlySpend(entries, ["Retirement", "Investing"], now) ?? 0,
  };
};

/**
 * The Deck step's target: what the user saved, else three months of essentials.
 * The estimate keeps following their spending until they save a number.
 */
export const deckTargetAmount = (
  savedTarget: number | undefined,
  monthlyEssentialsEstimate: number
): number => savedTarget || Math.max(0, Math.round(monthlyEssentialsEstimate * 3));

export interface EmergencyFundTarget {
  /** The step that owns the target, so "Edit target" opens it. */
  stepKey: "keel" | "deck";
  /** 0 when there is no plan yet. */
  amount: number;
}

/**
 * Keel and Deck are two sizes of the same emergency fund: a starter cushion,
 * then 3 to 6 months. The fund aims at Keel until the user reaches Deck, and at
 * Deck from there on. Follows the current step, not the completed ones, because
 * the user can set any step as current.
 */
export const emergencyFundTarget = (
  plan: DebtMilestonePlan | null,
  monthlyEssentialsEstimate: number
): EmergencyFundTarget => {
  const saved = (key: DebtMilestoneKey) =>
    plan?.steps.find((step) => step.key === key)?.targetAmount;
  if (!plan || plan.currentStepKey === "keel" || plan.currentStepKey === "hull") {
    return { stepKey: "keel", amount: saved("keel") ?? 0 };
  }
  return { stepKey: "deck", amount: deckTargetAmount(saved("deck"), monthlyEssentialsEstimate) };
};

export interface ComputedMilestone {
  key: DebtMilestoneKey;
  title: string;
  description: string;
  isCompleted: boolean;
  targetAmount?: number;
  /** 0..1 for the progress bar. */
  progress: number;
  metricLabel: string;
  nextAction: string;
}

export interface MilestoneProgressInput {
  /** Null until the stored plan loads; yields an empty list. */
  plan: DebtMilestonePlan | null;
  /** All debts, unfiltered - milestones track the whole household. */
  debts: Debt[];
  savingsGoals: SavingsGoal[];
  /**
   * The emergency-fund value in force: linked account balances when savings
   * accounts are flagged as the fund, otherwise the manual reserve.
   */
  effectiveReserve: number;
  monthlyEssentialsEstimate: number;
  retirementInvestingMonthly: number;
  formatCurrency: (value: number) => string;
}

/**
 * Resolve each step of the Build Your Ark plan into a progress ratio plus the
 * two strings the card shows.
 *
 * Completion itself is *not* derived here - `isCompleted` is the user's own
 * checkbox, carried through untouched. `progress` is only the "how far along
 * the underlying metric are you" bar.
 */
export const computeMilestoneProgress = (
  input: MilestoneProgressInput
): ComputedMilestone[] => {
  const {
    plan,
    debts,
    savingsGoals,
    effectiveReserve,
    monthlyEssentialsEstimate,
    retirementInvestingMonthly,
    formatCurrency,
  } = input;

  if (!plan) return [];

  // Display text is keyed by the persisted milestone id so a stored plan
  // seeded in one language reads correctly in another; the stored
  // title/description stay untouched (they are synced data).
  const stepText = (key: DebtMilestoneKey) => ({
    title: t(`helpers.planning.milestones.steps.${key}.title`),
    description: t(`helpers.planning.milestones.steps.${key}.description`),
    nextAction: t(`helpers.planning.milestones.steps.${key}.nextAction`),
  });
  const ratio = (current: number, target: number): string =>
    t("helpers.planning.milestones.metric.ratio", {
      current: formatCurrency(current),
      target: formatCurrency(target),
    });
  const remaining = (amount: number): string =>
    t("helpers.planning.milestones.metric.remaining", { amount: formatCurrency(amount) });

  // Hull (Build Your Ark step "Clear Non-Mortgage Debt") covers credit cards,
  // personal loans, and car loans - anything that isn't the mortgage.
  const nonMortgageDebts = debts.filter((debt) => debt.debtClass !== "house");
  const nonMortgageRemaining = nonMortgageDebts.reduce(
    (sum, debt) => sum + debt.balance,
    0
  );
  const nonMortgageOriginal = nonMortgageDebts.reduce(
    (sum, debt) => sum + debt.originalBalance,
    0
  );

  // Moorings (pay down the house) is keyed only on house debts.
  const mortgageDebts = debts.filter((debt) => debt.debtClass === "house");
  const mortgageRemaining = mortgageDebts.reduce((sum, debt) => sum + debt.balance, 0);
  const mortgageOriginal = mortgageDebts.reduce(
    (sum, debt) => sum + debt.originalBalance,
    0
  );

  return plan.steps.map((step): ComputedMilestone => {
    if (step.key === "keel") {
      const target = step.targetAmount || 1200;
      return {
        ...step,
        ...stepText("keel"),
        progress: towardTargetRatio(effectiveReserve, target),
        metricLabel: ratio(effectiveReserve, target),
      };
    }

    if (step.key === "hull") {
      return {
        ...step,
        ...stepText("hull"),
        // A user whose only debt is a mortgage has `nonMortgageOriginal === 0`;
        // clearedRatio returns 0 rather than dividing to NaN. 0 (not 1) is the
        // deliberate reading: the bar measures debt actually paid down, and a
        // full bar for someone who never carried non-mortgage debt would claim
        // work that never happened. `moorings` below uses the same convention.
        progress: clearedRatio(nonMortgageOriginal, nonMortgageRemaining),
        metricLabel: remaining(nonMortgageRemaining),
      };
    }

    if (step.key === "deck") {
      const target = deckTargetAmount(step.targetAmount, monthlyEssentialsEstimate);
      return {
        ...step,
        // Always a number, so the step offers the target editor before one is saved.
        targetAmount: target,
        ...stepText("deck"),
        progress: towardTargetRatio(effectiveReserve, target),
        metricLabel: ratio(effectiveReserve, target),
      };
    }

    if (step.key === "supplies") {
      const target = step.targetAmount || 500;
      return {
        ...step,
        ...stepText("supplies"),
        progress: towardTargetRatio(retirementInvestingMonthly, target),
        metricLabel: t("helpers.planning.milestones.metric.ratioMonthly", {
          current: formatCurrency(retirementInvestingMonthly),
          target: formatCurrency(target),
        }),
      };
    }

    if (step.key === "gather_animals") {
      const educationGoals = savingsGoals.filter((g) => g.category === "education");
      const totalSaved = educationGoals.reduce((sum, g) => sum + g.currentAmount, 0);
      const totalGoalTarget = educationGoals.reduce((sum, g) => sum + g.targetAmount, 0);
      const target = step.targetAmount || totalGoalTarget || 10000;
      return {
        ...step,
        ...stepText("gather_animals"),
        progress: towardTargetRatio(totalSaved, target),
        metricLabel:
          educationGoals.length > 0
            ? ratio(totalSaved, target)
            : t("helpers.planning.milestones.metric.addEducationGoal"),
      };
    }

    if (step.key === "moorings") {
      return {
        ...step,
        ...stepText("moorings"),
        progress: clearedRatio(mortgageOriginal, mortgageRemaining),
        metricLabel:
          mortgageRemaining > 0
            ? remaining(mortgageRemaining)
            : t("helpers.planning.milestones.metric.noMortgage"),
      };
    }

    if (step.key === "sail") {
      const target = step.targetAmount || 1000;
      return {
        ...step,
        ...stepText("sail"),
        progress: step.isCompleted ? 1 : 0,
        metricLabel: step.isCompleted
          ? t("helpers.planning.milestones.metric.completed")
          : t("helpers.planning.milestones.metric.targetMonthly", {
              amount: formatCurrency(target),
            }),
      };
    }

    return {
      ...step,
      progress: step.isCompleted ? 1 : 0,
      metricLabel: step.isCompleted
        ? t("helpers.planning.milestones.metric.completed")
        : t("helpers.planning.milestones.metric.notStarted"),
      nextAction: "",
    };
  });
};

/* ───────────────────────────── Payoff order ───────────────────────────── */

export type PayoffStrategy = "custom" | "avalanche" | "snowball";

/**
 * Tier ordering for the debt list. Lower tier = listed first. Avalanche
 * ranks by APR with the house last, so there it only breaks APR ties.
 *
 * Default: credit cards / personal loans first, then car loans, then house.
 *
 * Promotion gate: car and mortgage only move to the top of the list once
 * (a) the Hull milestone is marked complete and (b) every credit /
 * personal-loan debt has a zero balance. Both checks are required - Hull
 * being marked complete while credit still carries a balance shouldn't
 * bury those entries behind the mortgage. When the gate opens, car comes
 * before house (smaller balance, naturally tackled first).
 */
const getDebtTier = (debt: Debt, promoteSecured: boolean): number => {
  if (promoteSecured) {
    if (debt.debtClass === "car") return 0;
    if (debt.debtClass === "house") return 1;
    return 2; // personal_credit (paid off in this state, but ordered last)
  }
  if (debt.debtClass === "personal_credit") return 0;
  if (debt.debtClass === "car") return 1;
  return 2; // house
};

/**
 * Whether secured debt (car, then house) should be promoted above credit in
 * the payoff list. See `getDebtTier` for why both halves of the gate matter.
 */
export const shouldPromoteSecuredDebts = (
  debts: Debt[],
  plan: DebtMilestonePlan | null
): boolean => {
  const hullCompleted =
    plan?.steps.find((step) => step.key === "hull")?.isCompleted === true;
  const allCreditCleared = !debts.some(
    (debt) => debt.debtClass === "personal_credit" && debt.balance > 0
  );
  return hullCompleted && allCreditCleared;
};

/**
 * Order the debt list for payoff.
 *
 * Paid-off debts (balance <= 0) always sink to the bottom in their existing
 * order. Among the active ones, avalanche goes by APR descending whatever the
 * debt type, with tier only breaking ties. The one exception is the home loan,
 * which deliberately comes after every other debt even at a higher APR
 * (simulatePayoffPlan picks its targets the same way). Snowball and custom apply tier first, then balance ascending or the
 * order the caller supplied. The sort is stable, so equal-ranked debts keep
 * their relative positions in every strategy.
 *
 * Does not mutate the input array.
 */
export const sortDebtsForPayoff = (
  debts: Debt[],
  strategy: PayoffStrategy,
  promoteSecured: boolean
): Debt[] => {
  const active = debts.filter((debt) => debt.balance > 0);
  const paidOff = debts.filter((debt) => debt.balance <= 0);

  active.sort((a, b) => {
    if (strategy === "avalanche") {
      const houseDiff =
        Number(a.debtClass === "house") - Number(b.debtClass === "house");
      if (houseDiff !== 0) return houseDiff;
      if (a.rate !== b.rate) return b.rate - a.rate;
    }
    const tierDiff = getDebtTier(a, promoteSecured) - getDebtTier(b, promoteSecured);
    if (tierDiff !== 0) return tierDiff;
    if (strategy === "snowball") return a.balance - b.balance;
    return 0;
  });

  return [...active, ...paidOff];
};
