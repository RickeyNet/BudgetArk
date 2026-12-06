/**
 * BudgetArk - Card insights over partner sync tests
 * File: src/utils/__tests__/cardInsightsSync.test.ts
 *
 * Pins the promises partner sync makes about card insights: no bank
 * pointer ever leaves the phone, a part only replaces an older one, one
 * partner's edit to one part never wipes another part, removals travel,
 * and facts read from a bank are never erased by a phone that cannot see
 * that bank.
 */

import type { CardBenefitsState } from "../cardBenefits";
import {
  applySyncedCardInsights,
  cardInsightsPartsToSend,
  sanitizeSyncedCardInsights,
  stampCardInsightsTouched,
} from "../cardInsightsSync";

const T1 = "2026-12-01T10:00:00.000Z";
const T2 = "2026-12-02T10:00:00.000Z";
const T3 = "2026-12-03T10:00:00.000Z";
const EMPTY: CardBenefitsState = { cards: [], usage: [] };

const card = (over: Partial<CardBenefitsState["cards"][number]> = {}) => ({
  id: "debt:d1",
  productId: "amex-gold",
  debtId: "d1",
  source: "manual" as const,
  trackedSince: "2026-01-01",
  createdAt: T1,
  updatedAt: T1,
  ...over,
});
const usage = (id: string, source: "credit" | "manual" = "credit", cardId = "debt:d1") => ({
  id,
  cardId,
  benefitId: "dining",
  amount: 10,
  date: "2026-11-05",
  source,
});
const interest = (id: string, month: string, source: "bank" | "manual") => ({
  id,
  debtId: "d1",
  date: `${month}-15`,
  amount: 20,
  source,
});

/** What device A would send after going from `before` to `after` at `at`. */
const sendFrom = (before: CardBenefitsState, after: CardBenefitsState, at: string) =>
  cardInsightsPartsToSend(stampCardInsightsTouched(before, after, at), null);

describe("stampCardInsightsTouched", () => {
  it("stamps only the part that changed", () => {
    const after: CardBenefitsState = { ...EMPTY, interest: [interest("i1", "2026-11", "manual")] };
    expect(stampCardInsightsTouched(EMPTY, after, T1).touched).toEqual({ "interest|d1": T1 });
  });

  it("ignores device-local changes: attaching a bank account is not news", () => {
    const before: CardBenefitsState = { cards: [card()], usage: [] };
    const after: CardBenefitsState = {
      cards: [card({ accountKey: "conn-1:acct-9", label: "Gold 1234", updatedAt: T2 })],
      usage: [],
    };
    expect(stampCardInsightsTouched(before, after, T2)).toBe(after);
  });
});

describe("cardInsightsPartsToSend", () => {
  it("never includes a bank pointer", () => {
    const state: CardBenefitsState = {
      cards: [card({ accountKey: "conn-1:acct-9", label: "Gold 1234" })],
      usage: [usage("tx-1")],
      touched: { "card|d1": T2 },
    };
    const parts = cardInsightsPartsToSend(state, null);
    expect(JSON.stringify(parts)).not.toMatch(/accountKey|conn-1|acct-9|1234/);
    expect(parts).toMatchObject([{ debtId: "d1", part: "card", updatedAt: T2 }]);
  });

  it("is incremental by each part's stamp, and sends an emptied part as a removal", () => {
    const state: CardBenefitsState = {
      cards: [card()],
      usage: [],
      interest: [],
      touched: { "card|d1": T1, "interest|d1": T3 },
    };
    const parts = cardInsightsPartsToSend(state, new Date(T2).getTime());
    expect(parts.map((part) => part.part)).toEqual(["interest"]);
    expect(parts[0].state.interest).toEqual([]);
  });

  it("leaves cards with no Debts-tab card and removal markers at home", () => {
    const state: CardBenefitsState = {
      cards: [
        card({ id: "auto:conn-1:a", debtId: undefined, accountKey: "conn-1:a" }),
        card({ id: "gone", debtId: "d2", accountKey: "conn-1:b", removedAt: T1 }),
      ],
      usage: [],
    };
    expect(cardInsightsPartsToSend(state, null)).toEqual([]);
  });
});

describe("sanitizeSyncedCardInsights", () => {
  it("rejects a malformed list outright", () => {
    expect(sanitizeSyncedCardInsights("nope")).toBeNull();
    expect(sanitizeSyncedCardInsights([{ debtId: "d1", part: "card", updatedAt: "soon", state: EMPTY }])).toBeNull();
    expect(sanitizeSyncedCardInsights([{ debtId: "d1", part: "secrets", updatedAt: T1, state: EMPTY }])).toBeNull();
    expect(sanitizeSyncedCardInsights([{ debtId: "d1", part: "card", updatedAt: T1, state: null }])).toBeNull();
  });

  it("strips bank pointers and anything that is not this card's, this part's", () => {
    const [part] = sanitizeSyncedCardInsights([
      {
        debtId: "d1",
        part: "card",
        updatedAt: T1,
        state: {
          cards: [
            card({ accountKey: "conn-9:acct", label: "x" }),
            card({ id: "other", debtId: "d2" }),
          ],
          usage: [usage("tx-1"), usage("tx-2", "credit", "other")],
          interest: [interest("i1", "2026-11", "bank")],
          offers: { d1: { introAprEnd: "2027-03-01" } },
        },
      },
    ])!;
    expect(part.state.cards.map((c) => c.id)).toEqual(["debt:d1"]);
    expect(part.state.cards[0]).not.toHaveProperty("accountKey");
    expect(part.state.usage.map((u) => u.id)).toEqual(["tx-1"]);
    expect(part.state.interest).toBeUndefined();
    expect(part.state.offers).toBeUndefined();
  });
});

describe("applySyncedCardInsights", () => {
  it("takes a part this phone has nothing for, and does not echo it back", () => {
    const parts = sendFrom(EMPTY, { cards: [card()], usage: [usage("tx-1")] }, T2);
    const { state, applied } = applySyncedCardInsights(EMPTY, parts);
    expect(applied).toBe(1);
    expect(state.cards).toHaveLength(1);
    expect(state.usage).toHaveLength(1);
    // Same stamp as the sender: nothing to send back after this sync.
    expect(cardInsightsPartsToSend(state, new Date(T2).getTime())).toEqual([]);
  });

  it("is last-write-wins per part: older parts are ignored", () => {
    const local = stampCardInsightsTouched(
      EMPTY,
      { ...EMPTY, offers: { d1: { introAprEnd: "2027-06-01" } } },
      T3
    );
    const parts = sendFrom(EMPTY, { ...EMPTY, offers: { d1: { introAprEnd: "2027-01-01" } } }, T2);
    const result = applySyncedCardInsights(local, parts);
    expect(result.applied).toBe(0);
    expect(result.state.offers?.d1.introAprEnd).toBe("2027-06-01");
  });

  it("one partner typing interest never wipes the card type the other set", () => {
    // This phone set a card type at T1; the partner typed interest at T2.
    const local = stampCardInsightsTouched(EMPTY, { cards: [card()], usage: [usage("m1", "manual")] }, T1);
    const parts = sendFrom(EMPTY, { ...EMPTY, interest: [interest("i1", "2026-11", "manual")] }, T2);
    const { state } = applySyncedCardInsights(local, parts);
    expect(state.cards).toHaveLength(1);
    expect(state.usage).toHaveLength(1);
    expect(state.interest).toHaveLength(1);
  });

  it("keeps this phone's bank link on a received card", () => {
    const local = stampCardInsightsTouched(
      EMPTY,
      { cards: [card({ id: "auto:conn-1:a", accountKey: "conn-1:a", label: "Gold" })], usage: [] },
      T1
    );
    const parts = sendFrom(EMPTY, { cards: [card({ perkValues: { "free-night": 200 } })], usage: [] }, T2);
    const { state } = applySyncedCardInsights(local, parts);
    expect(state.cards).toEqual([
      expect.objectContaining({ id: "debt:d1", accountKey: "conn-1:a", label: "Gold", perkValues: { "free-night": 200 } }),
    ]);
  });

  it("never erases credits only this phone's bank can see, and offers them back", () => {
    const local = stampCardInsightsTouched(EMPTY, { cards: [card()], usage: [usage("bank-1")] }, T1);
    // The partner (no bank connection) marked a benefit by hand later.
    const parts = sendFrom(EMPTY, { cards: [card()], usage: [usage("m1", "manual")] }, T2);
    const { state } = applySyncedCardInsights(local, parts);
    expect(state.usage.map((u) => u.id).sort()).toEqual(["bank-1", "m1"]);
    // This phone now holds more than it was sent, so the part goes back.
    const back = cardInsightsPartsToSend(state, new Date(T2).getTime());
    expect(back.map((part) => part.part)).toEqual(["card"]);
    expect(back[0].state.usage).toHaveLength(2);
  });

  it("a credit the partner took back does not return from this phone's copy", () => {
    const local = stampCardInsightsTouched(EMPTY, { cards: [card()], usage: [usage("bank-1")] }, T1);
    const parts = sendFrom(EMPTY, { cards: [card({ ignoredUsageIds: ["bank-1"] })], usage: [] }, T2);
    expect(applySyncedCardInsights(local, parts).state.usage).toEqual([]);
  });

  it("a changed card type does not inherit the old type's credits", () => {
    const local = stampCardInsightsTouched(EMPTY, { cards: [card()], usage: [usage("bank-1")] }, T1);
    const parts = sendFrom(EMPTY, { cards: [card({ productId: "amex-platinum" })], usage: [] }, T2);
    expect(applySyncedCardInsights(local, parts).state.usage).toEqual([]);
  });

  it("a removal travels, leaving a marker for a card this phone has linked", () => {
    const had: CardBenefitsState = { cards: [card()], usage: [usage("tx-1")] };
    const parts = sendFrom(had, EMPTY, T3);
    const local = stampCardInsightsTouched(
      EMPTY,
      { cards: [card({ accountKey: "conn-1:a" })], usage: [usage("tx-1")] },
      T1
    );
    const { state } = applySyncedCardInsights(local, parts);
    expect(state.usage).toEqual([]);
    expect(state.cards).toEqual([expect.objectContaining({ accountKey: "conn-1:a", removedAt: T3 })]);
  });

  it("bank interest survives, and replaces a typed figure for the same month", () => {
    const local = stampCardInsightsTouched(EMPTY, { ...EMPTY, interest: [interest("b-nov", "2026-11", "bank")] }, T1);
    const parts = sendFrom(
      EMPTY,
      { ...EMPTY, interest: [interest("m-nov", "2026-11", "manual"), interest("m-oct", "2026-10", "manual")] },
      T2
    );
    const { state } = applySyncedCardInsights(local, parts);
    expect((state.interest ?? []).map((r) => r.id).sort()).toEqual(["b-nov", "m-oct"]);
  });

  it("keeps the larger synced bonus spend for a day", () => {
    const bonus = { target: 4000, start: "2026-11-01", deadline: "2027-01-31" };
    const local = stampCardInsightsTouched(
      EMPTY,
      { ...EMPTY, offers: { d1: { bonus: { ...bonus, spendByDay: { "2026-11-02": 300 } } } } },
      T1
    );
    const parts = sendFrom(
      EMPTY,
      { ...EMPTY, offers: { d1: { bonus: { ...bonus, spendByDay: { "2026-11-02": 100, "2026-11-03": 50 } } } } },
      T2
    );
    expect(applySyncedCardInsights(local, parts).state.offers?.d1.bonus?.spendByDay).toEqual({
      "2026-11-02": 300,
      "2026-11-03": 50,
    });
  });
});
