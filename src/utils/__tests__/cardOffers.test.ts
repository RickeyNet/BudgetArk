/**
 * BudgetArk - Card offers, closed cards and yearly totals tests
 * File: src/utils/__tests__/cardOffers.test.ts
 *
 * Pins the money-and-date rules: when an ending intro rate or an unmet
 * bonus is raised, that synced bonus spend never doubles or shrinks,
 * that deleting a card keeps its insights unless purged (and a purge can
 * be undone), and what the yearly report adds up.
 */

import type { CardBenefitsState } from "../cardBenefits";
import { summarizeCardBenefits } from "../cardBenefits";
import {
  bonusProgress,
  cardYearTotals,
  closeDebtInsights,
  closedCardSummaries,
  debtHasInsights,
  dismissOfferNotice,
  introAprStatus,
  offerNotices,
  planBonusSync,
  purgeDebtInsights,
  reopenDebtInsights,
  restoreDebtInsights,
  setBonusManualSpent,
  setCardOffers,
} from "../cardOffers";

const NOW = new Date(2026, 11, 5, 12); // 5 Dec 2026
const NOW_ISO = NOW.toISOString();
const EMPTY: CardBenefitsState = { cards: [], usage: [] };
const debt = { id: "d1", name: "Everyday Visa", balance: 2400 };

const withBonus = (): CardBenefitsState =>
  setCardOffers(EMPTY, "d1", {
    bonus: { target: 4000, start: "2026-11-01", deadline: "2026-12-20" },
  });

const tx = (day: string, amount: number, description = "STORE", extra = {}) => ({
  externalAccountId: "a1",
  postedAt: `${day}T12:00:00Z`,
  amount,
  description,
  pending: false,
  ...extra,
});
const accounts = [{ externalAccountId: "a1", debtId: "d1" }];

describe("intro rate", () => {
  it("says how long is left and what clears the balance in time", () => {
    const state = setCardOffers(EMPTY, "d1", { introAprEnd: "2027-03-05" });
    const status = introAprStatus(state.offers?.d1, debt, NOW);
    expect(status).toMatchObject({ daysLeft: 90, balance: 2400, monthlyToClear: 800 });
  });

  it("is raised inside the window only while a balance remains", () => {
    const soon = setCardOffers(EMPTY, "d1", { introAprEnd: "2027-01-10" });
    expect(offerNotices(soon, [debt], NOW)).toMatchObject([
      { kind: "intro", debtId: "d1", daysLeft: 36 },
    ]);
    expect(offerNotices(soon, [{ ...debt, balance: 0 }], NOW)).toEqual([]);
    const far = setCardOffers(EMPTY, "d1", { introAprEnd: "2027-06-01" });
    expect(offerNotices(far, [debt], NOW)).toEqual([]);
  });

  it("a dismissal lasts until the date changes", () => {
    const soon = setCardOffers(EMPTY, "d1", { introAprEnd: "2027-01-10" });
    const [notice] = offerNotices(soon, [debt], NOW);
    const dismissed = dismissOfferNotice(soon, "d1", notice.key);
    expect(offerNotices(dismissed, [debt], NOW)).toEqual([]);
    const moved = setCardOffers(dismissed, "d1", { introAprEnd: "2027-01-20" });
    expect(offerNotices(moved, [debt], NOW)).toHaveLength(1);
  });

  it("ignores a malformed date and clears offers when nothing is left", () => {
    expect(setCardOffers(EMPTY, "d1", { introAprEnd: "soon" })).toBe(EMPTY);
    const set = setCardOffers(EMPTY, "d1", { introAprEnd: "2027-01-10" });
    expect(setCardOffers(set, "d1", {}).offers).toEqual({});
  });
});

describe("welcome bonus", () => {
  it("counts charges in the window, not fees, interest, payments or pending rows", () => {
    const { state } = planBonusSync({
      state: withBonus(),
      accounts,
      transactions: [
        tx("2026-11-10", -300),
        tx("2026-11-10", -200),
        tx("2026-11-12", -795, "ANNUAL MEMBERSHIP FEE"),
        tx("2026-11-13", -40, "PURCHASE INTEREST CHARGE"),
        tx("2026-11-14", 500, "PAYMENT THANK YOU"),
        tx("2026-11-15", -90, "STORE", { pending: true }),
        tx("2026-10-20", -999),
      ],
    });
    expect(bonusProgress(state.offers!.d1.bonus!, NOW)).toMatchObject({
      spent: 500,
      remaining: 3500,
      met: false,
      daysLeft: 15,
    });
  });

  it("re-fetching a day never doubles it and a partial day never shrinks it", () => {
    const first = planBonusSync({
      state: withBonus(),
      accounts,
      transactions: [tx("2026-11-10", -300), tx("2026-11-10", -200)],
    }).state;
    const again = planBonusSync({
      state: first,
      accounts,
      transactions: [tx("2026-11-10", -300), tx("2026-11-11", -50)],
    });
    expect(bonusProgress(again.state.offers!.d1.bonus!, NOW).spent).toBe(550);
    expect(planBonusSync({ state: again.state, accounts, transactions: [] }).changed).toBe(false);
  });

  it("the user's own figure replaces the synced one until cleared", () => {
    const synced = planBonusSync({
      state: withBonus(),
      accounts,
      transactions: [tx("2026-11-10", -300)],
    }).state;
    const typed = setBonusManualSpent(synced, "d1", 4100);
    expect(bonusProgress(typed.offers!.d1.bonus!, NOW)).toMatchObject({
      spent: 4100,
      met: true,
      manual: true,
    });
    const cleared = setBonusManualSpent(typed, "d1", undefined);
    expect(bonusProgress(cleared.offers!.d1.bonus!, NOW).spent).toBe(300);
  });

  it("is raised near the deadline while unmet, and keeps counted spend on edit", () => {
    const synced = planBonusSync({
      state: withBonus(),
      accounts,
      transactions: [tx("2026-11-10", -300)],
    }).state;
    expect(offerNotices(synced, [debt], NOW)).toMatchObject([
      { kind: "bonus", remaining: 3700, daysLeft: 15 },
    ]);
    const edited = setCardOffers(synced, "d1", {
      bonus: { target: 300, start: "2026-11-01", deadline: "2026-12-20" },
    });
    expect(bonusProgress(edited.offers!.d1.bonus!, NOW).met).toBe(true);
    expect(offerNotices(edited, [debt], NOW)).toEqual([]);
  });

  it("reports a missed deadline", () => {
    const late = new Date(2026, 11, 25, 12);
    expect(bonusProgress(withBonus().offers!.d1.bonus!, late)).toMatchObject({
      expired: true,
      met: false,
    });
  });
});

describe("deleting a card from the Debts tab", () => {
  const tracked = (): CardBenefitsState => ({
    cards: [
      {
        id: "debt:d1",
        productId: "amex-gold",
        debtId: "d1",
        source: "manual",
        trackedSince: "2026-01-01",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    ],
    usage: [
      { id: "u1", cardId: "debt:d1", benefitId: "dining", amount: 10, date: "2026-03-02", source: "credit" },
    ],
    interest: [
      { id: "i1", debtId: "d1", date: "2026-04-01", amount: 25, source: "bank" },
      { id: "i2", debtId: "other", date: "2026-04-01", amount: 7, source: "bank" },
    ],
  });

  it("keeps the insights and lists the card as closed, not as a live card", () => {
    const closed = closeDebtInsights(tracked(), { debtId: "d1", name: "Gold", nowISO: NOW_ISO });
    expect(closed.usage).toHaveLength(1);
    expect(closed.interest).toHaveLength(2);
    expect(summarizeCardBenefits(closed, [], NOW)).toEqual([]);
    expect(closedCardSummaries(closed)).toMatchObject([
      { debtId: "d1", name: "Gold", captured: 10, interest: 25 },
    ]);
    // Undoing the delete makes it live again.
    expect(summarizeCardBenefits(reopenDebtInsights(closed, "d1"), [], NOW)).toHaveLength(1);
  });

  it("records nothing for a card that had no insights", () => {
    expect(debtHasInsights(tracked(), "nope")).toBe(false);
    const state = tracked();
    expect(closeDebtInsights(state, { debtId: "nope", name: "X", nowISO: NOW_ISO })).toBe(state);
  });

  it("purges only on request, only that card, and can be undone", () => {
    const before = closeDebtInsights(tracked(), { debtId: "d1", name: "Gold", nowISO: NOW_ISO });
    const purged = purgeDebtInsights(before, "d1", NOW_ISO);
    expect(purged.cards).toEqual([]);
    expect(purged.usage).toEqual([]);
    expect(purged.interest).toEqual([
      { id: "i2", debtId: "other", date: "2026-04-01", amount: 7, source: "bank" },
    ]);
    expect(purged.closedCards).toEqual([]);
    const restored = restoreDebtInsights(purged, before, "d1");
    expect(restored.cards).toHaveLength(1);
    expect(restored.usage).toHaveLength(1);
    expect(restored.interest).toHaveLength(2);
    expect(restored.closedCards).toEqual([]);
  });
});

describe("cardYearTotals", () => {
  it("adds up what the cards gave back, their fees and interest for one year", () => {
    const state: CardBenefitsState = {
      cards: [
        {
          id: "gold",
          productId: "amex-gold",
          source: "manual",
          trackedSince: "2026-02-01",
          createdAt: NOW_ISO,
          updatedAt: NOW_ISO,
        },
      ],
      usage: [
        { id: "u1", cardId: "gold", benefitId: "dining", amount: 100, date: "2026-03-02", source: "credit" },
        { id: "u2", cardId: "gold", benefitId: "dining", amount: 50, date: "2025-12-02", source: "credit" },
      ],
      interest: [
        { id: "i1", debtId: "d9", date: "2026-04-01", amount: 25, source: "manual" },
        { id: "i0", debtId: "d9", date: "2025-04-01", amount: 99, source: "manual" },
      ],
    };
    expect(cardYearTotals(state, 2026)).toEqual({ back: 100, fees: 325, interest: 25, net: -250 });
    // Before tracking began there is no fee to claim.
    expect(cardYearTotals(state, 2025)).toEqual({ back: 50, fees: 0, interest: 99, net: -49 });
    expect(cardYearTotals(state, 2020)).toBeNull();
  });
});
