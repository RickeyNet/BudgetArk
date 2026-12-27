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
  keelTarget: number,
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
      targetAmount: keelTarget,
      currentAmount: Math.max(0, amount),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
};

/**
 * While the fund has no saved goal, its balance on screen is the sum of the
 * Savings budget entries. A contribution or withdrawal must then be logged as
 * another Savings entry (the same thing Build Your Ark's "Set Savings" does):
 * creating a goal would replace that balance with the bare amount, and seeding
 * the goal with it would make net worth count the money twice, because net
 * worth adds goals and Savings entries together.
 *
 * Returns the entry amount to log (a withdrawal stops at an empty fund, so it
 * can be 0), or null when the change belongs on the goal instead
 * (applyEmergencyFundContribution).
 */
export const savingsEntryContribution = (
  goals: SavingsGoal[],
  amount: number,
  savingsReserve: number
): number | null => {
  if (savingsReserve === 0) return null;
  if (goals.some((goal) => goal.category === "emergency_fund")) return null;
  return Math.max(amount, Math.min(0, -savingsReserve));
};
