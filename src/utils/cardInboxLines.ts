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
  INBOX_STATEMENT_RECORD_PREFIX,
  matchCreditBenefit,
  matchesAnyPattern,
  parseBenefitDate,
  resolveCardProduct,
  type CardBenefitsState,
} from "./cardBenefits";
import type { CardBenefitDef } from "../data/cardBenefitsCatalog";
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
    // Honours what the user taught this card from the inbox.
    const benefit = matchCreditBenefit(card, product, item.description);
    if (benefit) return { kind: "benefitCredit", ...named, benefitName: benefit.name };
  }
  return null;
};

/**
 * The id a hand-labelled credit is stored under for a statement-file
 * inbox row, which has no bank identity key. Bank rows use
 * ingest.identityKeyFor instead, the id the sync itself records.
 */
export const inboxStatementCreditKey = (providerTxId: string): string =>
  `${INBOX_STATEMENT_RECORD_PREFIX}${providerTxId}`;

/**
 * The credit already recorded under an inbox row's key, as a card line.
 * This is how a row the user labelled by hand keeps its label (and its
 * undo) when its account is not the card's own linked account, where
 * classifyCardLine has nothing to go on.
 */
export const recordedCreditLine = (
  state: CardBenefitsState,
  creditKey: string
): CardLine | null => {
  const record = state.usage.find(
    (usage) => usage.id === creditKey && usage.source === "credit"
  );
  if (!record) return null;
  const card = state.cards.find(
    (candidate) => candidate.id === record.cardId && !candidate.removedAt
  );
  const product = card ? resolveCardProduct(state, card.productId) : undefined;
  const benefit = product?.benefits.find((b) => b.id === record.benefitId);
  if (!card || !product || !benefit) return null;
  return {
    kind: "benefitCredit",
    cardId: card.id,
    cardName: product.name,
    benefitName: benefit.name,
  };
};

/** A tracked card an inbox deposit can be labelled as a credit for. */
export interface CreditTarget {
  cardId: string;
  /** The card type's name, plus the Debts-tab name when it adds something. */
  name: string;
  benefits: readonly CardBenefitDef[];
}

/**
 * Every tracked card with benefits, for the "which card?" step. The
 * row's own linked card (when it has one) comes first so the common
 * case is one tap; the rest are there because a credit can reach the
 * inbox from a statement file or an account that is not linked to its
 * Debts-tab card, and the user still knows which card it belongs to.
 */
export const creditTargets = (
  state: CardBenefitsState,
  options: {
    accountKey?: string;
    debtNames?: ReadonlyMap<string, string>;
  } = {}
): CreditTarget[] => {
  const targets: (CreditTarget & { own: boolean })[] = [];
  for (const card of state.cards) {
    if (card.removedAt) continue;
    const product = resolveCardProduct(state, card.productId);
    if (!product || product.benefits.length === 0) continue;
    const debtName = card.debtId ? options.debtNames?.get(card.debtId) : undefined;
    targets.push({
      cardId: card.id,
      name:
        debtName && debtName.trim().toLowerCase() !== product.name.toLowerCase()
          ? `${product.name} (${debtName.trim()})`
          : product.name,
      benefits: product.benefits,
      own: Boolean(options.accountKey) && card.accountKey === options.accountKey,
    });
  }
  return targets
    .sort((a, b) => Number(b.own) - Number(a.own))
    .map(({ own: _own, ...target }) => target);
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
