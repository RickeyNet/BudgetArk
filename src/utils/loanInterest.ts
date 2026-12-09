/**
 * BudgetArk - Loan Interest Split
 * File: src/utils/loanInterest.ts
 *
 * Why this exists: a loan's monthly payment is partly (early on, mostly)
 * interest, yet logging one used to take the whole amount off the balance,
 * so a personal loan, car loan or mortgage tracked by hand looked paid off
 * years early. Now, on a loan whose balance this phone tracks by hand, a
 * month's payments first cover that month's interest (balance x APR / 12)
 * and only the rest reaches the balance. The interest is charged once per
 * calendar month: an extra payment later in the month is all principal.
 *
 * Two cases keep the old whole-amount rule, on purpose:
 *  - credit cards: interest lands on the statement balance the user types
 *    or the bank reports, so taking it off a payment would count it twice;
 *  - a bank-fed balance (a linked account with "Balance from bank" on): the
 *    bank already splits the payment, and its number replaces ours on the
 *    next sync anyway.
 *
 * Pure; storage/debtStorage (recordPayment, restorePayment) applies the
 * plan and stores the shares on the Payment (appliedAmount = principal that
 * reached the balance, interestAmount = interest).
 */

import type { Debt, ExternalAccountLink, Payment } from "../types";
import { linkUpdatesDebtBalance } from "../services/connections/debtBalances";
import { paymentMonthKey } from "./debtDueCalendar";
import { isLoanDebt } from "./debtType";
import { roundToCents } from "./money";

/** One month of interest on `balance` at `ratePercent` APR, in cents. */
export const monthlyInterest = (balance: number, ratePercent: number): number => {
  if (!Number.isFinite(balance) || !Number.isFinite(ratePercent)) return 0;
  if (balance <= 0 || ratePercent <= 0) return 0;
  return roundToCents((balance * ratePercent) / 100 / 12);
};

/**
 * Whether a payment on `debt` pays the month's interest before principal:
 * a loan (not a credit card) that no linked account on this phone feeds
 * the balance of. Links are per-device, so a partner's phone may decide
 * differently for the same debt; the bank sync corrects the balance on the
 * phone that has the link.
 */
export const shouldSplitLoanInterest = (
  debt: Pick<Debt, "id" | "debtClass" | "creditKind">,
  links: readonly Pick<ExternalAccountLink, "debtId" | "updateDebtBalance">[],
): boolean =>
  isLoanDebt(debt) &&
  !links.some((link) => link.debtId === debt.id && linkUpdatesDebtBalance(link));

export interface PaymentApplication {
  /** The debt's balance after the payment, never below zero. */
  balance: number;
  /** What came off the balance: Payment.appliedAmount. */
  applied: number;
  /** The interest share: Payment.interestAmount when above zero. */
  interest: number;
}

/**
 * How one payment changes its debt. Without the split it is exactly the
 * old rule: the whole amount comes off, the balance clamps at zero and
 * `applied` is what actually came off. With it, the month's interest still
 * owed - one month's interest on the current balance, less what other live
 * payments on this debt in the payment's month already paid - comes out of
 * the amount first. `payments` is every stored payment (tombstones are
 * skipped; a record with the payment's own id never counts, so a revived
 * or restored payment doesn't pay its own interest twice).
 */
export const planPaymentApplication = (input: {
  debt: Pick<Debt, "id" | "balance" | "rate">;
  payment: Pick<Payment, "id" | "amount" | "date">;
  payments: readonly Payment[];
  splitInterest: boolean;
}): PaymentApplication => {
  const { debt, payment, payments, splitInterest } = input;
  const owed = Math.max(0, debt.balance);

  let interest = 0;
  if (splitInterest) {
    const month = paymentMonthKey(payment.date);
    const alreadyPaid = payments.reduce(
      (sum, other) =>
        other.debtId === debt.id &&
        other.id !== payment.id &&
        !other.deletedAt &&
        typeof other.interestAmount === "number" &&
        paymentMonthKey(other.date) === month
          ? sum + other.interestAmount
          : sum,
      0,
    );
    const stillOwed = Math.max(0, monthlyInterest(owed, debt.rate) - alreadyPaid);
    interest = roundToCents(Math.min(payment.amount, stillOwed));
  }

  if (interest <= 0) {
    return {
      balance: Math.max(0, debt.balance - payment.amount),
      applied: Math.min(payment.amount, owed),
      interest: 0,
    };
  }
  const principal = roundToCents(payment.amount - interest);
  return {
    balance: roundToCents(Math.max(0, debt.balance - principal)),
    applied: Math.min(principal, owed),
    interest,
  };
};

/**
 * The most worth logging against a loan this month: its balance plus a
 * month's interest (the final payment clears both). A card is just its
 * balance. Used to cap a suggested payment, so it errs high for a bank-fed
 * loan - recordPayment clamps the balance at zero either way.
 */
export const amountToClearDebt = (
  debt: Pick<Debt, "balance" | "rate" | "debtClass" | "creditKind">,
): number => {
  const owed = Math.max(0, debt.balance);
  return isLoanDebt(debt) ? roundToCents(owed + monthlyInterest(owed, debt.rate)) : owed;
};
