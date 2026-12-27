/**
 * BudgetArk - Ark Progress Summary
 * File: src/utils/arkProgress.ts
 *
 * What the Build Your Ark card on the Bridge shows: the current step and one
 * bar segment per step. Also the Keel nudge: a starter fund can be as large as
 * the user wants, but past a point the extra money usually does more against
 * non-mortgage debt, so Build Your Ark says so instead of capping the target.
 *
 * Pure: no storage, no React.
 */

import { DEFAULT_DEBT_MILESTONE_STEPS, type DebtMilestonePlan } from "../types";
import { localizeUsdTarget } from "./currencyConversion";
import type { ComputedMilestone } from "./debtTrackerMath";

/** Starter-fund size (USD anchor) above which debt is suggested for the rest. */
const KEEL_SUGGESTED_MAX_USD = 2000;

export interface ArkProgress {
  current: ComputedMilestone;
  /** 1-based position of the current step. */
  stepNumber: number;
  totalSteps: number;
  /** 0..1 per step in plan order: done, the current step's own progress, or 0. */
  segments: number[];
  allComplete: boolean;
}

/** Null until the plan has loaded. */
export const summarizeArk = (
  plan: DebtMilestonePlan | null,
  milestones: ComputedMilestone[]
): ArkProgress | null => {
  if (!plan || milestones.length === 0) return null;
  const index = Math.max(
    0,
    milestones.findIndex((step) => step.key === plan.currentStepKey)
  );
  return {
    current: milestones[index],
    stepNumber: index + 1,
    totalSteps: milestones.length,
    segments: milestones.map((step, i) =>
      // A debt that grew past its original balance reads as below 0.
      step.isCompleted ? 1 : i === index ? Math.max(0, step.progress) : 0
    ),
    allComplete: milestones.every((step) => step.isCompleted),
  };
};

/**
 * True while the plan is still the one the app seeded and nothing is saved
 * toward it: the Bridge card then invites the user to set it up. A plan always
 * exists (it is created on first read), so this is the only way to tell.
 */
export const isArkUntouched = (
  plan: DebtMilestonePlan,
  emergencyFund: number,
  currencyCode: string
): boolean =>
  emergencyFund <= 0 &&
  plan.currentStepKey === "keel" &&
  plan.steps.every((step) => {
    if (step.isCompleted) return false;
    const seeded = DEFAULT_DEBT_MILESTONE_STEPS.find((d) => d.key === step.key)?.targetAmount;
    return (
      step.targetAmount === undefined ||
      (seeded !== undefined && step.targetAmount === localizeUsdTarget(seeded, currencyCode))
    );
  });

export interface KeelDebtSuggestion {
  /** The starter-fund size suggested while in debt, in the user's currency. */
  suggestedMax: number;
  /** How much of the target could go to debt instead; never more than is owed. */
  extra: number;
}

/** Null when the target is within the suggestion or there is no such debt. */
export const keelDebtSuggestion = (
  target: number,
  nonMortgageDebt: number,
  currencyCode: string
): KeelDebtSuggestion | null => {
  const suggestedMax = localizeUsdTarget(KEEL_SUGGESTED_MAX_USD, currencyCode);
  const extra = Math.min(target - suggestedMax, nonMortgageDebt);
  return Number.isFinite(extra) && extra > 0 ? { suggestedMax, extra } : null;
};
