/**
 * BudgetArk - Card insights backup tests
 * File: src/utils/__tests__/cardInsightsBackup.test.ts
 *
 * Pins that a backup never carries a bank-connection pointer (out or
 * in), that malformed records are dropped, and that a merge keeps the
 * device's own cards and never doubles a month of interest.
 */

import type { CardBenefitsState, TrackedCard } from "../cardBenefits";
import {
  cardInsightsForBackup,
  mergeCardInsights,
  parseCardBenefitsState,
  sanitizeImportedCardInsights,
} from "../cardInsightsBackup";

const card = (over: Partial<TrackedCard>): TrackedCard => ({
  id: "debt:d1",
  productId: "amex-gold",
  debtId: "d1",
  source: "manual",
  trackedSince: "2026-01-01",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});
const usage = (id: string, cardId: string) => ({
  id,
  cardId,
  benefitId: "uber-cash",
  amount: 10,
  date: "2026-06-02",
  source: "manual" as const,
});

describe("cardInsightsForBackup", () => {
  it("strips account links and drops removal markers with their usage", () => {
    const state: CardBenefitsState = {
      cards: [
        card({ accountKey: "c1:a1", label: "Gold 1234", perkValues: { night: 300 } }),
        card({ id: "gone", debtId: "d2", accountKey: "c1:a2", removedAt: "2026-02-01T00:00:00.000Z" }),
      ],
      usage: [usage("u1", "debt:d1"), usage("u2", "gone")],
    };
    const backup = cardInsightsForBackup(state);
    expect(backup?.cards).toHaveLength(1);
    expect(backup?.cards[0]).not.toHaveProperty("accountKey");
    expect(backup?.cards[0]).not.toHaveProperty("label");
    expect(backup?.cards[0].perkValues).toEqual({ night: 300 });
    expect(backup?.usage.map((u) => u.id)).toEqual(["u1"]);
  });

  it("is null when nothing is tracked", () => {
    expect(cardInsightsForBackup({ cards: [], usage: [] })).toBeNull();
  });
});

describe("sanitizeImportedCardInsights", () => {
  it("rejects non-objects and drops malformed records and planted links", () => {
    expect(sanitizeImportedCardInsights("nope")).toBeUndefined();
    expect(sanitizeImportedCardInsights([])).toBeUndefined();
    const cleaned = sanitizeImportedCardInsights({
      cards: [card({ accountKey: "evil:acct" }), { id: 5 }, card({ id: "x", perkValues: { a: -1 } })],
      usage: [usage("u1", "debt:d1"), { id: "bad" }],
      interest: [
        { id: "i1", debtId: "d1", date: "2026-06-01", amount: 12, source: "manual" },
        { id: "i2", debtId: "d1", date: "June", amount: 12, source: "manual" },
        { id: "i3", debtId: "d1", date: "2026-06-01", amount: -4, source: "bank" },
      ],
    });
    expect(cleaned?.cards.map((c) => c.id)).toEqual(["debt:d1"]);
    expect(cleaned?.cards[0]).not.toHaveProperty("accountKey");
    expect(cleaned?.usage).toHaveLength(1);
    expect(cleaned?.interest?.map((r) => r.id)).toEqual(["i1"]);
  });

  it("parses to empty collections, never undefined ones", () => {
    expect(parseCardBenefitsState({})).toEqual({
      cards: [],
      usage: [],
      customProducts: [],
      interest: [],
      offers: {},
      closedCards: [],
    });
  });
});

describe("mergeCardInsights", () => {
  it("keeps the device's card for a debt and adds the backup's other cards", () => {
    const local: CardBenefitsState = {
      cards: [card({ id: "auto:c1:a1", accountKey: "c1:a1" })],
      usage: [usage("u1", "auto:c1:a1")],
    };
    const incoming: CardBenefitsState = {
      cards: [card({}), card({ id: "debt:d2", debtId: "d2" })],
      usage: [usage("u2", "debt:d1"), usage("u3", "debt:d2")],
    };
    const merged = mergeCardInsights(local, incoming);
    expect(merged.cards.map((c) => c.id)).toEqual(["auto:c1:a1", "debt:d2"]);
    expect(merged.cards[0].accountKey).toBe("c1:a1");
    expect(merged.usage.map((u) => u.id)).toEqual(["u1", "u3"]);
  });

  it("never counts a month of interest twice", () => {
    const merged = mergeCardInsights(
      {
        cards: [],
        usage: [],
        interest: [{ id: "bank1", debtId: "d1", date: "2026-06-14", amount: 40, source: "bank" }],
      },
      {
        cards: [],
        usage: [],
        interest: [
          { id: "manual:d1:2026-06", debtId: "d1", date: "2026-06-01", amount: 38, source: "manual" },
          { id: "manual:d1:2026-05", debtId: "d1", date: "2026-05-01", amount: 30, source: "manual" },
        ],
      }
    );
    expect(merged.interest?.map((r) => r.id)).toEqual(["bank1", "manual:d1:2026-05"]);
  });
});

describe("offers and closed cards in a backup", () => {
  it("round-trips valid offers and drops malformed ones field by field", () => {
    const parsed = parseCardBenefitsState({
      cards: [],
      usage: [],
      offers: {
        d1: {
          introAprEnd: "2027-03-01",
          bonus: { target: 4000, start: "2026-11-01", deadline: "2027-02-01", spendByDay: { "2026-11-02": 50, nope: 3 } },
        },
        d2: { introAprEnd: "March", bonus: { target: -1, start: "x", deadline: "y" } },
        d3: "junk",
      },
      closedCards: [{ debtId: "d9", name: "Old card", closedAt: "2026-06-01T00:00:00.000Z" }, { name: "no id" }],
    });
    expect(Object.keys(parsed?.offers ?? {})).toEqual(["d1"]);
    expect(parsed?.offers?.d1.bonus?.spendByDay).toEqual({ "2026-11-02": 50 });
    expect(parsed?.closedCards).toEqual([
      { debtId: "d9", name: "Old card", closedAt: "2026-06-01T00:00:00.000Z" },
    ]);
  });

  it("a backup holding only offers is still written, and the device's entry wins a merge", () => {
    const mine = { cards: [], usage: [], offers: { d1: { introAprEnd: "2027-03-01" } } };
    expect(cardInsightsForBackup(mine)?.offers).toEqual(mine.offers);
    const merged = mergeCardInsights(mine, {
      cards: [],
      usage: [],
      offers: { d1: { introAprEnd: "2027-09-09" }, d2: { introAprEnd: "2027-05-05" } },
    });
    expect(merged.offers).toEqual({
      d1: { introAprEnd: "2027-03-01" },
      d2: { introAprEnd: "2027-05-05" },
    });
  });
});
