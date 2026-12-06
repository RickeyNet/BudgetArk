/**
 * BudgetArk - Card lines in the Review Inbox (pure)
 * File: src/utils/cardInboxLines.ts
 *
 * Card insights reads fees, benefit credits and interest straight from
 * the bank sync, but the same rows also land in the Review Inbox, where
 * they used to look like any other charge or deposit - a benefit credit
 * even offered itself as income. This names those rows so the inbox can
 * say what each one is, what Card insights already did with it, and
 * pre-fill a sensible category.
 *
 * It classifies; it never hides or auto-approves. The user still sees
 * and decides every row.
 */

import {
  ANNUAL_FEE_PATTERNS,
  matchesAnyPattern,
  parseBenefitDate,
  resolveCardProduct,
  type CardBenefitsState,
} from "./cardBenefits";
import { isInterestCharge } from "./cardInterest";

export type CardLineKind = "annualFee" | "benefitCredit" | "interest";

export interface CardLine {
  kind: CardLineKind;
  /** The tracked card, when the account has a card type. */
  cardId?: string;
  cardName?: string;
  benefitName?: string;
  /** Month (1-12) an annual fee posted. */
  month?: number;
}

/**
 * What an inbox row is, if it is one of the three card lines. Inbox
 * amounts are normalised: negative is money out.
 *
 *  - interest: a charge worded as interest on an account linked to a
 *    Debts-tab card (any card, premium or not).
 *  - annualFee: a charge worded as the annual fee, at least half the
 *    card's listed fee (the same test the sync uses).
 *  - benefitCredit: money back matching one of the card's statement
 *    credits.
 */
export const classifyCardLine = (
  item: {
    connectionId: string;
    externalAccountId: string;
    description: string;
    amount: number;
    postedAt: string;
  },
  context: {
    links: readonly {
      connectionId: string;
      externalAccountId: string;
      debtId?: string | null;
    }[];
    state: CardBenefitsState;
  }
): CardLine | null => {
  const accountKey = `${item.connectionId}:${item.externalAccountId}`;
  const card = context.state.cards.find(
    (candidate) => candidate.accountKey === accountKey && !candidate.removedAt
  );
  const product = card
    ? resolveCardProduct(context.state, card.productId)
    : undefined;
  const linkedToDebt = context.links.some(
    (link) =>
      link.connectionId === item.connectionId &&
      link.externalAccountId === item.externalAccountId &&
      Boolean(link.debtId)
  );
  const named = card && product ? { cardId: card.id, cardName: product.name } : {};

  if (item.amount < 0) {
    if ((linkedToDebt || card) && isInterestCharge(item.description)) {
      return { kind: "interest", ...named };
    }
    if (
      card &&
      product &&
      product.annualFee > 0 &&
      matchesAnyPattern(item.description, ANNUAL_FEE_PATTERNS) &&
      Math.abs(item.amount) >= product.annualFee * 0.5
    ) {
      const date = parseBenefitDate(item.postedAt);
      return {
        kind: "annualFee",
        ...named,
        month: date ? date.getMonth() + 1 : undefined,
      };
    }
    return null;
  }

  if (item.amount > 0 && card && product) {
    const benefit = product.benefits.find(
      (candidate) =>
        candidate.tracking === "statementCredit" &&
        matchesAnyPattern(item.description, candidate.creditPatterns)
    );
    if (benefit) return { kind: "benefitCredit", ...named, benefitName: benefit.name };
  }
  return null;
};

/** Custom category names that read as the right home for a card line. */
const CATEGORY_HINTS: Record<CardLineKind, readonly string[]> = {
  annualFee: ["annual fee", "card fee", "premium fee", "membership fee", "fees"],
  interest: ["interest", "finance charge"],
  benefitCredit: [],
};

const BUILT_IN_CATEGORY: Partial<Record<CardLineKind, string>> = {
  annualFee: "Card Fees",
  interest: "Interest",
};

/**
 * The category to pre-fill: the user's own category when one reads that
 * way ("Premium fee", "Card interest"...), since they made it for this,
 * otherwise the built-in "Card Fees" / "Interest". A benefit credit gets
 * none - it is money back on whatever it offset.
 */
export const suggestedCategoryForCardLine = (
  kind: CardLineKind,
  customCategoryNames: readonly string[]
): string | undefined =>
  customCategoryNames.find((name) =>
    matchesAnyPattern(name, CATEGORY_HINTS[kind])
  ) ?? BUILT_IN_CATEGORY[kind];
