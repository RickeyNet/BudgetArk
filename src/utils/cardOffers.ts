/**
 * BudgetArk - Card offers, closed cards and yearly card totals (pure)
 * File: src/utils/cardOffers.ts
 *
 * The parts of Card insights that are about a card's life, not its
 * benefits:
 *
 *  - Time-limited terms: the day a 0% intro rate ends, and a welcome
 *    bonus (spend a target by a deadline). Both are the kind of date
 *    that costs real money when it passes unnoticed, so each produces a
 *    notice ahead of time.
 *  - What happens to a card's insights when the card is deleted from
 *    the Debts tab: KEPT unless the user says otherwise. A kept card is
 *    recorded as closed, so its history stays readable while it stops
 *    being treated as a live card.
 *  - What the cards cost and gave back in a calendar year, for the
 *    yearly report.
 *
 * Everything is keyed by the Debts-tab card id, like interest. Lives
 * apart from cardBenefits.ts because it needs the interest wording from
 * cardInterest.ts, which already depends on that module.
 */

import {
  ANNUAL_FEE_PATTERNS,
  chargeSignByAccount,
  matchesAnyPattern,
  parseBenefitDate,
  removeTrackedCard,
  resolveCardProduct,
  toDateKey,
  type CardBenefitsState,
  type CardOffers,
  type WelcomeBonus,
} from "./cardBenefits";
import { isInterestCharge } from "./cardInterest";
import { roundToCents } from "./money";

const DAY_MS = 86_400_000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Days ahead that an ending intro rate is raised. */
export const INTRO_NOTICE_DAYS = 60;
/** Days ahead that an unmet bonus deadline is raised. */
export const BONUS_NOTICE_DAYS = 30;

const daysUntil = (dateKey: string, now: Date): number | null => {
  const date = parseBenefitDate(dateKey);
  if (!date) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - today.getTime()) / DAY_MS);
};

/* ─── Editing offers ─── */

export interface CardOffersInput {
  /** `YYYY-MM-DD`, or undefined for no intro rate. */
  introAprEnd?: string;
  /** Undefined for no bonus. */
  bonus?: { target: number; start: string; deadline: string };
}

/** The editable part of what is stored, for the card's edit sheet. */
export const cardOffersInputFor = (
  state: CardBenefitsState,
  debtId: string
): CardOffersInput => {
  const offers = state.offers?.[debtId];
  return {
    introAprEnd: offers?.introAprEnd,
    bonus: offers?.bonus
      ? {
          target: offers.bonus.target,
          start: offers.bonus.start,
          deadline: offers.bonus.deadline,
        }
      : undefined,
  };
};

/**
 * Save a card's offers. Spend already counted toward a bonus survives an
 * edit of its target or deadline; moving the start date drops days that
 * fall outside the new window. Invalid input is ignored field by field.
 */
export const setCardOffers = (
  state: CardBenefitsState,
  debtId: string,
  input: CardOffersInput
): CardBenefitsState => {
  const current = state.offers?.[debtId];
  const introAprEnd =
    input.introAprEnd && DATE_KEY.test(input.introAprEnd)
      ? input.introAprEnd
      : undefined;
  let bonus: WelcomeBonus | undefined;
  if (
    input.bonus &&
    Number.isFinite(input.bonus.target) &&
    input.bonus.target > 0 &&
    DATE_KEY.test(input.bonus.start) &&
    DATE_KEY.test(input.bonus.deadline) &&
    input.bonus.start <= input.bonus.deadline
  ) {
    const { start, deadline } = input.bonus;
    const spendByDay: Record<string, number> = {};
    for (const [day, amount] of Object.entries(current?.bonus?.spendByDay ?? {})) {
      if (day >= start && day <= deadline) spendByDay[day] = amount;
    }
    bonus = {
      target: roundToCents(input.bonus.target),
      start,
      deadline,
      spendByDay,
      manualSpent: current?.bonus?.manualSpent,
    };
  }
  const offers = { ...(state.offers ?? {}) };
  if (!introAprEnd && !bonus) {
    if (!current) return state;
    delete offers[debtId];
    return { ...state, offers };
  }
  // A dismissal belongs to one date: a changed date is a new notice.
  const liveKeys = new Set(
    [
      introAprEnd ? introNoticeKey(introAprEnd) : null,
      bonus ? bonusNoticeKey(bonus.deadline) : null,
    ].filter(Boolean)
  );
  offers[debtId] = {
    introAprEnd,
    bonus,
    dismissed: (current?.dismissed ?? []).filter((key) => liveKeys.has(key)),
  };
  return { ...state, offers };
};

/** The user's own "spent so far"; undefined returns to the synced total. */
export const setBonusManualSpent = (
  state: CardBenefitsState,
  debtId: string,
  amount: number | undefined
): CardBenefitsState => {
  const current = state.offers?.[debtId];
  if (!current?.bonus) return state;
  const manualSpent =
    amount !== undefined && Number.isFinite(amount) && amount >= 0
      ? roundToCents(amount)
      : undefined;
  return {
    ...state,
    offers: {
      ...state.offers,
      [debtId]: { ...current, bonus: { ...current.bonus, manualSpent } },
    },
  };
};

/* ─── Reading offers ─── */

export interface BonusProgress {
  target: number;
  spent: number;
  remaining: number;
  /** 0-100. */
  percent: number;
  /** Negative once the deadline has passed. */
  daysLeft: number;
  met: boolean;
  /** Deadline passed without reaching the target. */
  expired: boolean;
  /** True when the figure is the user's own, not the sync's. */
  manual: boolean;
}

export const bonusProgress = (bonus: WelcomeBonus, now: Date): BonusProgress => {
  const synced = Object.values(bonus.spendByDay ?? {}).reduce(
    (sum, amount) => sum + amount,
    0
  );
  const manual = bonus.manualSpent !== undefined;
  const spent = roundToCents(manual ? (bonus.manualSpent ?? 0) : synced);
  const met = spent >= bonus.target;
  const daysLeft = daysUntil(bonus.deadline, now) ?? 0;
  return {
    target: bonus.target,
    spent,
    remaining: roundToCents(Math.max(0, bonus.target - spent)),
    percent: Math.max(0, Math.min(100, (spent / bonus.target) * 100)),
    daysLeft,
    met,
    expired: !met && daysLeft < 0,
    manual,
  };
};

export interface IntroAprStatus {
  endKey: string;
  /** Negative once it has ended. */
  daysLeft: number;
  balance: number;
  /** Paying this much a month clears the balance before the rate ends. */
  monthlyToClear: number;
}

export const introAprStatus = (
  offers: CardOffers | undefined,
  debt: { balance: number },
  now: Date
): IntroAprStatus | null => {
  if (!offers?.introAprEnd) return null;
  const daysLeft = daysUntil(offers.introAprEnd, now);
  if (daysLeft === null) return null;
  const balance = Math.max(0, debt.balance);
  // Whole payments left: one a month, at least one while any time remains.
  const paymentsLeft = Math.max(1, Math.floor(daysLeft / 30));
  return {
    endKey: offers.introAprEnd,
    daysLeft,
    balance,
    monthlyToClear: roundToCents(balance / paymentsLeft),
  };
};

/* ─── Notices ─── */

export const introNoticeKey = (endKey: string): string => `intro:${endKey}`;
export const bonusNoticeKey = (deadline: string): string => `bonus:${deadline}`;

export type OfferNotice =
  | {
      kind: "intro";
      key: string;
      debtId: string;
      cardName: string;
      daysLeft: number;
      balance: number;
      monthlyToClear: number;
    }
  | {
      kind: "bonus";
      key: string;
      debtId: string;
      cardName: string;
      daysLeft: number;
      remaining: number;
      target: number;
    };

/**
 * What needs attention soon: a 0% rate about to end on a card that
 * still carries a balance, and a welcome bonus not yet earned with its
 * deadline close. Soonest first.
 */
export const offerNotices = (
  state: CardBenefitsState,
  debts: readonly { id: string; name: string; balance: number }[],
  now: Date
): OfferNotice[] => {
  const notices: OfferNotice[] = [];
  for (const debt of debts) {
    const offers = state.offers?.[debt.id];
    if (!offers) continue;
    const dismissed = new Set(offers.dismissed ?? []);
    const intro = introAprStatus(offers, debt, now);
    if (
      intro &&
      intro.balance > 0 &&
      intro.daysLeft >= 0 &&
      intro.daysLeft <= INTRO_NOTICE_DAYS &&
      !dismissed.has(introNoticeKey(intro.endKey))
    ) {
      notices.push({
        kind: "intro",
        key: introNoticeKey(intro.endKey),
        debtId: debt.id,
        cardName: debt.name,
        daysLeft: intro.daysLeft,
        balance: intro.balance,
        monthlyToClear: intro.monthlyToClear,
      });
    }
    if (offers.bonus) {
      const progress = bonusProgress(offers.bonus, now);
      if (
        !progress.met &&
        progress.daysLeft >= 0 &&
        progress.daysLeft <= BONUS_NOTICE_DAYS &&
        !dismissed.has(bonusNoticeKey(offers.bonus.deadline))
      ) {
        notices.push({
          kind: "bonus",
          key: bonusNoticeKey(offers.bonus.deadline),
          debtId: debt.id,
          cardName: debt.name,
          daysLeft: progress.daysLeft,
          remaining: progress.remaining,
          target: progress.target,
        });
      }
    }
  }
  return notices.sort((a, b) => a.daysLeft - b.daysLeft);
};

export const dismissOfferNotice = (
  state: CardBenefitsState,
  debtId: string,
  key: string
): CardBenefitsState => {
  const current = state.offers?.[debtId];
  if (!current || current.dismissed?.includes(key)) return state;
  return {
    ...state,
    offers: {
      ...state.offers,
      [debtId]: { ...current, dismissed: [...(current.dismissed ?? []), key] },
    },
  };
};

/* ─── Bonus spend from the bank sync ─── */

/**
 * Count card charges toward open welcome bonuses. Charges are summed per
 * day and a day keeps the LARGEST total seen for it: a fetch covers
 * whole days except at its edges, so a later, shorter fetch can never
 * shrink a day already counted, and re-fetching a day never doubles it.
 * Annual fees and interest are not spending and are left out; payments
 * and refunds are money in and never counted (so a refunded purchase
 * still shows as spent - the user's own figure can correct that).
 */
export const planBonusSync = (input: {
  state: CardBenefitsState;
  accounts: readonly { externalAccountId: string; debtId?: string }[];
  transactions: readonly {
    externalAccountId: string;
    postedAt: string;
    amount: number;
    description: string;
    pending: boolean;
  }[];
}): { state: CardBenefitsState; changed: boolean } => {
  const offers = input.state.offers;
  if (!offers) return { state: input.state, changed: false };
  const signs = chargeSignByAccount(input.transactions);
  const next: Record<string, CardOffers> = { ...offers };
  let changed = false;

  for (const account of input.accounts) {
    const debtId = account.debtId;
    const bonus = debtId ? offers[debtId]?.bonus : undefined;
    if (!debtId || !bonus) continue;
    const sign = signs.get(account.externalAccountId) ?? -1;
    const batch: Record<string, number> = {};
    for (const tx of input.transactions) {
      if (tx.externalAccountId !== account.externalAccountId || tx.pending) continue;
      const flow = sign === -1 ? tx.amount : -tx.amount;
      if (!(flow < 0)) continue;
      if (
        matchesAnyPattern(tx.description, ANNUAL_FEE_PATTERNS) ||
        isInterestCharge(tx.description)
      ) {
        continue;
      }
      const date = parseBenefitDate(tx.postedAt);
      if (!date) continue;
      const day = toDateKey(date);
      if (day < bonus.start || day > bonus.deadline) continue;
      batch[day] = (batch[day] ?? 0) + Math.abs(flow);
    }
    const spendByDay = { ...(bonus.spendByDay ?? {}) };
    let grew = false;
    for (const [day, amount] of Object.entries(batch)) {
      const rounded = roundToCents(amount);
      if (rounded > (spendByDay[day] ?? 0)) {
        spendByDay[day] = rounded;
        grew = true;
      }
    }
    if (grew) {
      next[debtId] = { ...offers[debtId], bonus: { ...bonus, spendByDay } };
      changed = true;
    }
  }
  return changed
    ? { state: { ...input.state, offers: next }, changed: true }
    : { state: input.state, changed: false };
};

/* ─── Deleting a card from the Debts tab ─── */

/** Anything in Card insights that belongs to this Debts-tab card. */
export const debtHasInsights = (
  state: CardBenefitsState,
  debtId: string
): boolean =>
  state.cards.some((card) => card.debtId === debtId && !card.removedAt) ||
  (state.interest ?? []).some((record) => record.debtId === debtId) ||
  state.offers?.[debtId] !== undefined;

/**
 * The card was deleted and its insights kept: remember its name (the
 * interest history has only the id) and stop treating it as live.
 * Nothing is recorded for a card that had no insights.
 */
export const closeDebtInsights = (
  state: CardBenefitsState,
  input: { debtId: string; name: string; nowISO: string }
): CardBenefitsState => {
  if (!debtHasInsights(state, input.debtId)) return state;
  return {
    ...state,
    closedCards: [
      ...(state.closedCards ?? []).filter((card) => card.debtId !== input.debtId),
      { debtId: input.debtId, name: input.name, closedAt: input.nowISO },
    ],
  };
};

/** The delete was undone: the card is live again. */
export const reopenDebtInsights = (
  state: CardBenefitsState,
  debtId: string
): CardBenefitsState =>
  (state.closedCards ?? []).some((card) => card.debtId === debtId)
    ? {
        ...state,
        closedCards: (state.closedCards ?? []).filter(
          (card) => card.debtId !== debtId
        ),
      }
    : state;

/**
 * Delete everything Card insights holds for a Debts-tab card: its
 * tracked card and benefit history, interest, offers and closed-card
 * entry. Only ever called on the user's explicit choice.
 */
export const purgeDebtInsights = (
  state: CardBenefitsState,
  debtId: string,
  nowISO: string
): CardBenefitsState => {
  let next = state;
  for (const card of state.cards) {
    if (card.debtId === debtId) next = removeTrackedCard(next, card.id, nowISO);
  }
  const offers = { ...(next.offers ?? {}) };
  delete offers[debtId];
  return {
    ...next,
    interest: (next.interest ?? []).filter((record) => record.debtId !== debtId),
    offers,
    closedCards: (next.closedCards ?? []).filter((card) => card.debtId !== debtId),
  };
};

/**
 * Put back what a purge removed (the delete was undone). Works from the
 * state as it was BEFORE the purge and restores only this card's pieces,
 * so anything else that changed in between is left alone.
 */
export const restoreDebtInsights = (
  state: CardBenefitsState,
  before: CardBenefitsState,
  debtId: string
): CardBenefitsState => {
  const cards = before.cards.filter((card) => card.debtId === debtId);
  const cardIds = new Set(cards.map((card) => card.id));
  const productIds = new Set(cards.map((card) => card.productId));
  const haveUsage = new Set(state.usage.map((record) => record.id));
  const haveInterest = new Set((state.interest ?? []).map((record) => record.id));
  const haveProducts = new Set((state.customProducts ?? []).map((p) => p.id));
  const offers = before.offers?.[debtId];
  return {
    ...state,
    cards: [...state.cards.filter((card) => !cardIds.has(card.id)), ...cards],
    usage: [
      ...state.usage,
      ...before.usage.filter(
        (record) => cardIds.has(record.cardId) && !haveUsage.has(record.id)
      ),
    ],
    customProducts: [
      ...(state.customProducts ?? []),
      ...(before.customProducts ?? []).filter(
        (product) => productIds.has(product.id) && !haveProducts.has(product.id)
      ),
    ],
    interest: [
      ...(state.interest ?? []),
      ...(before.interest ?? []).filter(
        (record) => record.debtId === debtId && !haveInterest.has(record.id)
      ),
    ],
    offers: offers ? { ...(state.offers ?? {}), [debtId]: offers } : state.offers,
    closedCards: (state.closedCards ?? []).filter((card) => card.debtId !== debtId),
  };
};

/** One kept, closed card as the dashboard lists it. */
export interface ClosedCardSummary {
  debtId: string;
  name: string;
  closedAt: string;
  /** The card type it had, when it had one. */
  productName?: string;
  /** Everything recorded as given back by its benefits. */
  captured: number;
  /** Everything recorded as interest. */
  interest: number;
}

export const closedCardSummaries = (state: CardBenefitsState): ClosedCardSummary[] =>
  (state.closedCards ?? []).map((closed) => {
    const cards = state.cards.filter(
      (card) => card.debtId === closed.debtId && !card.removedAt
    );
    const cardIds = new Set(cards.map((card) => card.id));
    const product = cards[0]
      ? resolveCardProduct(state, cards[0].productId)
      : undefined;
    return {
      debtId: closed.debtId,
      name: closed.name,
      closedAt: closed.closedAt,
      productName: product?.name,
      captured: roundToCents(
        state.usage
          .filter((record) => cardIds.has(record.cardId))
          .reduce((sum, record) => sum + record.amount, 0)
      ),
      interest: roundToCents(
        (state.interest ?? [])
          .filter((record) => record.debtId === closed.debtId)
          .reduce((sum, record) => sum + record.amount, 0)
      ),
    };
  });

/* ─── The year in cards ─── */

export interface CardYearTotals {
  /** Recorded as given back by card benefits in the year. */
  back: number;
  /** Listed annual fees of the cards tracked during the year. */
  fees: number;
  /** Recorded interest charged in the year. */
  interest: number;
  /** back − fees − interest. */
  net: number;
}

/**
 * What the user's cards cost and returned in one calendar year, closed
 * cards included (it is history). Fees are the cards' LISTED fees, for
 * cards whose tracking had begun by the end of that year and that were
 * not closed before it started: Card insights knows a fee's amount and
 * month, not each posting. Null when there is nothing to show.
 */
export const cardYearTotals = (
  state: CardBenefitsState,
  year: number
): CardYearTotals | null => {
  const prefix = `${year}-`;
  const closedAt = new Map(
    (state.closedCards ?? []).map((card) => [card.debtId, card.closedAt])
  );
  let back = 0;
  let fees = 0;
  for (const card of state.cards) {
    if (card.removedAt) continue;
    for (const record of state.usage) {
      if (record.cardId === card.id && record.date.startsWith(prefix)) {
        back += record.amount;
      }
    }
    const closed = card.debtId ? closedAt.get(card.debtId) : undefined;
    const trackedInYear =
      card.trackedSince.slice(0, 4) <= String(year) &&
      (closed === undefined || closed.slice(0, 4) >= String(year));
    if (trackedInYear) {
      fees += resolveCardProduct(state, card.productId)?.annualFee ?? 0;
    }
  }
  let interest = 0;
  for (const record of state.interest ?? []) {
    if (record.date.startsWith(prefix)) interest += record.amount;
  }
  if (back === 0 && fees === 0 && interest === 0) return null;
  return {
    back: roundToCents(back),
    fees: roundToCents(fees),
    interest: roundToCents(interest),
    net: roundToCents(back - fees - interest),
  };
};
