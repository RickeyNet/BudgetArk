/**
 * BudgetArk - Debt Type
 * File: src/utils/debtType.ts
 *
 * The debt "type" the user picks (Credit card, Personal loan, Car, House /
 * Mortgage) and the stored fields behind it. A personal loan is stored as
 * `debtClass: "personal_credit"` plus `creditKind: "loan"` (see
 * Debt.creditKind for why it is not a fourth class), so a bare
 * `debtClass === "personal_credit"` check now also matches personal loans.
 * Card-only features (keep-alive, Card insights, card benefits, the card
 * payment reminder) ask `isCreditCardDebt`; anything about unsecured debt
 * in general (snowball tiers, "all credit cleared") keeps reading
 * `debtClass`, which treats a personal loan like the card it used to be.
 */

import type { Debt, DebtClass, DebtType } from "../types";

type DebtKindFields = Pick<Debt, "debtClass" | "creditKind">;

/**
 * Longest creditKind the validator and the read path accept. Far wider
 * than "card" / "loan" on purpose: a kind a newer app adds must pass here.
 */
export const CREDIT_KIND_MAX_LENGTH = 40;

/** A Credit / Personal debt marked as a personal loan. */
export const isPersonalLoanDebt = (debt: DebtKindFields): boolean =>
  debt.debtClass === "personal_credit" && debt.creditKind === "loan";

/**
 * A credit card: Credit / Personal and not a personal loan. An unknown
 * creditKind (written by a newer app) reads as a card, which is how every
 * Credit / Personal debt behaved before personal loans existed.
 */
export const isCreditCardDebt = (debt: DebtKindFields): boolean =>
  debt.debtClass === "personal_credit" && debt.creditKind !== "loan";

/** Any debt with a fixed repayment schedule: everything but a credit card. */
export const isLoanDebt = (debt: DebtKindFields): boolean =>
  !isCreditCardDebt(debt);

/** The type the form and the card label show for a stored debt. */
export const debtTypeOf = (debt: DebtKindFields): DebtType =>
  isPersonalLoanDebt(debt) ? "personal_loan" : debt.debtClass;

/**
 * The stored fields for a picked type. When the pick is the type `current`
 * already has, its own fields come back unchanged, so saving an untouched
 * form keeps a creditKind this version doesn't know. `creditKind:
 * undefined` is deliberate on a change: the update spread must clear a
 * stale "loan" when a personal loan becomes a car loan or a card.
 */
export const debtFieldsForType = (
  type: DebtType,
  current?: DebtKindFields | null,
): { debtClass: DebtClass; creditKind: Debt["creditKind"] } => {
  if (current && debtTypeOf(current) === type) {
    return { debtClass: current.debtClass, creditKind: current.creditKind };
  }
  if (type === "personal_loan") {
    return { debtClass: "personal_credit", creditKind: "loan" };
  }
  return { debtClass: type, creditKind: undefined };
};
