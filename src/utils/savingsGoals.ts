// BudgetArk - Savings Goal Helpers
//
// Pure logic for the emergency-fund contribution dialog on the Bridge. The
// screen keeps only its thin shell of state updates and refresh side effects.

import { SavingsGoal } from "../types";
import { generateUUID } from "./uuid";

/**
 * Applies a (positive or negative) contribution to the emergency-fund goal,
 * creating the goal if it doesn't exist yet so the contribution persists.
 * The balance floors at 0 - a correction can't drive the fund negative.
 *
 * Returns the new goals array, or null when `amount` is zero/non-finite
 * (nothing to apply; callers keep their state untouched).
 */
export const applyEmergencyFundContribution = (
  goals: SavingsGoal[],
  amount: number,
  fundTarget: number,
  nowIso: string = new Date().toISOString()
): SavingsGoal[] | null => {
  if (!Number.isFinite(amount) || amount === 0) return null;

  const existing = goals.find((goal) => goal.category === "emergency_fund");
  if (existing) {
    const updatedGoal: SavingsGoal = {
      ...existing,
      currentAmount: Math.max(0, existing.currentAmount + amount),
      updatedAt: nowIso,
    };
    return goals.map((goal) => (goal.id === existing.id ? updatedGoal : goal));
  }

  // Create a real savings goal so the contribution persists.
  return [
    ...goals,
    {
      id: generateUUID(),
      name: "Emergency Fund",
      category: "emergency_fund",
      targetAmount: fundTarget,
      currentAmount: Math.max(0, amount),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
};

/** Money sums drift in floating point (0.1 + 0.2); keep whole cents. */
const toCents = (value: number): number => Math.round(value * 100) / 100 || 0;

export interface EmergencyFundChange {
  /** New goals array, or null when the goal doesn't change. */
  goals: SavingsGoal[] | null;
  /** Marked Savings entry to log (always <= 0), or 0 for none. */
  entryAmount: number;
}

/**
 * Splits a contribution or withdrawal over the two places the fund's balance
 * lives: the saved goal and the marked Savings entries. Money goes into and
 * comes out of the goal first, so it doesn't touch the budget; a withdrawal
 * larger than the goal takes the rest out of the entries through a negative
 * one. The fund stops at 0. Each dollar stays in exactly one place, because
 * net worth adds goals and Savings entries together.
 *
 * Returns null for a zero or non-finite amount.
 */
export const planEmergencyFundChange = (
  goals: SavingsGoal[],
  markedSavings: number,
  amount: number,
  fundTarget: number,
  nowIso: string = new Date().toISOString()
): EmergencyFundChange | null => {
  if (!Number.isFinite(amount) || amount === 0) return null;
  const goalAmount =
    goals.find((goal) => goal.category === "emergency_fund")?.currentAmount ?? 0;
  const stored = goalAmount + markedSavings;
  const delta = Math.max(0, Math.max(0, stored) + amount) - stored;
  const goalDelta = toCents(Math.max(-goalAmount, delta));
  return {
    goals: applyEmergencyFundContribution(goals, goalDelta, fundTarget, nowIso),
    entryAmount: toCents(delta - goalDelta),
  };
};
