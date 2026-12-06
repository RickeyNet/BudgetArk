/**
 * BudgetArk - Card Benefits engine tests
 *
 * Covers the three promises the tracker makes: it recognises the right
 * card, it counts a credit once and in the right period, and it never
 * reports a loss for a time it had no data for.
 */

import {
  EMPTY_CARD_BENEFITS_STATE,
  addTrackedCard,
  autoCardId,
  benefitPeriodAmount,
  benefitPeriodFor,
  buildCardInsights,
  detectCardProduct,
  matchesAnyPattern,
  planCardBenefitsSync,
  removeTrackedCard,
  setCardAnniversaryMonth,
  summarizeCard,
  toggleManualUsage,
  totalRemainingNow,
  unlinkCardsForConnection,
  type BenefitTransaction,
  type BenefitUsage,
  type CardBenefitsState,
  type TrackedCard,
} from "../cardBenefits";
import { findCardProduct } from "../../data/cardBenefitsCatalog";

const NOW = new Date(2026, 11, 5, 12); // 5 Dec 2026
const NOW_ISO = NOW.toISOString();

const gold = (over: Partial<TrackedCard> = {}): TrackedCard => ({
  id: "gold",
  productId: "amex-gold",
  source: "manual",
  trackedSince: "2026-01-01",
  createdAt: NOW_ISO,
  updatedAt: NOW_ISO,
  ...over,
});

const credit = (
  benefitId: string,
  date: string,
  amount: number,
  over: Partial<BenefitUsage> = {}
): BenefitUsage => ({
  id: `tx:${benefitId}:${date}:${amount}`,
  cardId: "gold",
  benefitId,
  amount,
  date,
  source: "credit",
  ...over,
});

const tx = (over: Partial<BenefitTransaction> = {}): BenefitTransaction => ({
  externalAccountId: "acct-1",
  postedAt: "2026-12-02",
  amount: 7,
  description: "AMEX Dunkin' Credit",
  pending: false,
  key: "simplefin:acct-1:t1",
  ...over,
});

const ACCOUNT = {
  accountKey: "c1:acct-1",
  externalAccountId: "acct-1",
  names: ["American Express Gold Card"],
};

describe("matching", () => {
  it("needs every word of a pattern, in any order", () => {
    expect(matchesAnyPattern("Platinum Resy Credit", ["resy credit"])).toBe(true);
    expect(matchesAnyPattern("CREDIT - RESY", ["resy credit"])).toBe(true);
    expect(matchesAnyPattern("RESY *RESTAURANT", ["resy credit"])).toBe(false);
    expect(matchesAnyPattern("anything", undefined)).toBe(false);
  });

  it("recognises a card only when exactly one product fits", () => {
    expect(detectCardProduct(["Chase Sapphire Reserve"])?.id).toBe(
      "chase-sapphire-reserve"
    );
    expect(detectCardProduct(["CHASE SAPPHIRE PREFERRED"])?.id).toBe(
      "chase-sapphire-preferred"
    );
    expect(detectCardProduct(["United Quest Card"])?.id).toBe(
      "chase-united-quest"
    );
    expect(
      detectCardProduct(["Marriott Bonvoy Brilliant® American Express® Card"])?.id
    ).toBe("amex-marriott-brilliant");
    expect(detectCardProduct(["Platinum Card®"])?.id).toBe("amex-platinum");
    expect(detectCardProduct(["Delta SkyMiles Platinum Card"])?.id).toBe(
      "amex-delta-platinum"
    );
    expect(detectCardProduct(["Business Gold Card"])?.id).toBe(
      "amex-business-gold"
    );
    expect(detectCardProduct(["Business Platinum Card"])?.id).toBe(
      "amex-business-platinum"
    );
    expect(detectCardProduct(["Sapphire Reserve for Business"])?.id).toBe(
      "chase-sapphire-reserve-business"
    );
    expect(detectCardProduct(["Delta SkyMiles Reserve Business Card"])?.id).toBe(
      "amex-delta-reserve-business"
    );
    expect(detectCardProduct(["Delta SkyMiles Reserve Card"])?.id).toBe(
      "amex-delta-reserve"
    );
    expect(detectCardProduct(["Hilton Honors Business Card"])?.id).toBe(
      "amex-hilton-business"
    );
    expect(detectCardProduct(["World of Hyatt Business Credit Card"])?.id).toBe(
      "chase-hyatt-business"
    );
    expect(
      detectCardProduct(["Citi AAdvantage Platinum Select World Elite Mastercard"])?.id
    ).toBe("citi-aadvantage-platinum-select");
    expect(detectCardProduct(["Capital One Venture X"])?.id).toBe(
      "capital-one-venture-x"
    );
    // A masked account number is not the "X" in Venture X.
    expect(detectCardProduct(["Capital One Venture xxxx1234"])?.id).toBe(
      "capital-one-venture"
    );
    expect(detectCardProduct(["Capital One VentureOne"])).toBeNull();
    expect(detectCardProduct(["Venture X Business"])?.id).toBe(
      "capital-one-venture-x-business"
    );
    expect(detectCardProduct(["CREDIT CARD ...1234"])).toBeNull();
    expect(detectCardProduct([])).toBeNull();
  });

  it("uses the linked debt's name when the bank's name is generic", () => {
    expect(
      detectCardProduct(["CREDIT CARD ...1234", "United Explorer"])?.id
    ).toBe("chase-united-explorer");
  });
});

describe("periods", () => {
  it("builds calendar periods for each cadence", () => {
    const at = new Date(2026, 4, 20);
    const period = (cadence: "monthly" | "quarterly" | "semiannual" | "annual") =>
      benefitPeriodFor({ cadence, basis: "calendar" }, undefined, at).key;
    expect(period("monthly")).toBe("2026-05/1");
    expect(period("quarterly")).toBe("2026-04/3");
    expect(period("semiannual")).toBe("2026-01/6");
    expect(period("annual")).toBe("2026-01/12");
  });

  it("starts card-year periods in the renewal month once known", () => {
    const benefit = { cadence: "annual", basis: "cardYear" } as const;
    expect(benefitPeriodFor(benefit, 9, new Date(2026, 4, 20)).key).toBe(
      "2025-09/12"
    );
    expect(benefitPeriodFor(benefit, 9, new Date(2026, 8, 1)).key).toBe(
      "2026-09/12"
    );
    expect(benefitPeriodFor(benefit, undefined, new Date(2026, 4, 20)).key).toBe(
      "2026-01/12"
    );
  });

  it("adds the December top-up only to the period holding December", () => {
    const uber = { amount: 15, decemberExtra: 20 };
    const monthly = { cadence: "monthly", basis: "calendar" } as const;
    expect(
      benefitPeriodAmount(uber, benefitPeriodFor(monthly, undefined, new Date(2026, 11, 3)))
    ).toBe(35);
    expect(
      benefitPeriodAmount(uber, benefitPeriodFor(monthly, undefined, new Date(2026, 10, 3)))
    ).toBe(15);
  });
});

describe("summarizeCard", () => {
  const statusOf = (
    usage: BenefitUsage[],
    benefitId: string,
    card = gold(),
    spend: { date: string; description: string }[] = []
  ) => {
    const summary = summarizeCard(card, usage, spend, NOW);
    if (!summary) throw new Error("no summary");
    const status = summary.benefits.find((s) => s.benefit.id === benefitId);
    if (!status) throw new Error("no status");
    return { summary, status };
  };

  it("reports used, remaining and days left for the current period", () => {
    const { status } = statusOf([credit("dunkin", "2026-12-02", 4)], "dunkin");
    expect(status.used).toBe(4);
    expect(status.remaining).toBe(3);
    expect(status.done).toBe(false);
    expect(status.daysLeft).toBe(27);
  });

  it("caps a period at its allowance", () => {
    const { status } = statusOf(
      [credit("dunkin", "2026-12-10", 7), credit("dunkin", "2026-12-12", 7)],
      "dunkin"
    );
    expect(status.used).toBe(7);
    expect(status.done).toBe(true);
  });

  it("hands an early extra credit back to the previous period", () => {
    // November's purchase credited on 2 Dec, December's own on the 3rd.
    const { summary, status } = statusOf(
      [credit("dunkin", "2026-12-02", 7), credit("dunkin", "2026-12-03", 7)],
      "dunkin",
      gold({ trackedSince: "2026-11-01" })
    );
    expect(status.used).toBe(7);
    expect(status.missedStreak).toBe(0);
    // Both months count toward the year, not one capped month.
    expect(summary.captured).toBe(14);
  });

  it("counts missed value only for closed periods after tracking began", () => {
    const { summary, status } = statusOf(
      [],
      "dunkin",
      gold({ trackedSince: "2026-10-01" })
    );
    // Oct + Nov of each monthly statement credit: dining $10, Dunkin' $7.
    expect(status.missedStreak).toBe(2);
    expect(status.missedStreakAmount).toBe(14);
    expect(summary.missed).toBe(2 * (10 + 7));
  });

  it("never counts a hand-tracked (manual) benefit as missed", () => {
    const { status } = statusOf([], "uber-cash", gold({ trackedSince: "2026-06-01" }));
    expect(status.missedStreak).toBe(0);
  });

  it("totals the year against the fee", () => {
    const { summary } = statusOf(
      [credit("resy", "2026-03-04", 50), credit("dining", "2026-05-04", 10)],
      "resy"
    );
    expect(summary.fee).toBe(325);
    expect(summary.captured).toBe(60);
    // 12×$10 dining + 12×$10 Uber + 2×$50 Resy + 12×$7 Dunkin'
    expect(summary.available).toBe(424);
    expect(summary.renewsInDays).toBeNull();
  });

  it("flags qualifying spend that earned no credit, once it has settled", () => {
    const settled = statusOf([], "dunkin", gold(), [
      { date: "2026-12-01T12:00:00.000Z", description: "DUNKIN #3345" },
    ]);
    expect(settled.status.missedSpend).toBe(false);

    const later = summarizeCard(
      gold(),
      [],
      [{ date: "2026-12-01", description: "DUNKIN #3345" }],
      new Date(2026, 11, 20, 12)
    );
    expect(
      later?.benefits.find((s) => s.benefit.id === "dunkin")?.missedSpend
    ).toBe(true);
  });

  it("returns nothing for a removed card or an unknown product", () => {
    expect(summarizeCard(gold({ removedAt: NOW_ISO }), [], [], NOW)).toBeNull();
    expect(summarizeCard(gold({ productId: "nope" }), [], [], NOW)).toBeNull();
  });
});

describe("buildCardInsights", () => {
  it("lists an expiring credit and skips ones already used", () => {
    const now = new Date(2026, 11, 24, 12);
    const summary = summarizeCard(
      gold(),
      [credit("dunkin", "2026-12-10", 7)],
      [],
      now
    );
    const insights = buildCardInsights(summary ? [summary] : []);
    const expiring = insights.filter((i) => i.kind === "expiring");
    expect(expiring.map((i) => i.kind === "expiring" && i.benefitId).sort()).toEqual(
      ["dining", "resy", "uber-cash"]
    );
    expect(totalRemainingNow(summary ? [summary] : [])).toBe(10 + 10 + 50);
  });

  it("prefers the missed-spend line over a plain expiry", () => {
    const now = new Date(2026, 11, 24, 12);
    const summary = summarizeCard(
      gold(),
      [],
      [{ date: "2026-12-03", description: "Dunkin Donuts" }],
      now
    );
    const insights = buildCardInsights(summary ? [summary] : []);
    expect(insights[0]).toMatchObject({ kind: "missedSpend", benefitId: "dunkin" });
    expect(
      insights.some((i) => i.kind === "expiring" && i.benefitId === "dunkin")
    ).toBe(false);
  });

  it("warns before renewal when the card has not paid for itself", () => {
    const summary = summarizeCard(gold({ anniversaryMonth: 1 }), [], [], NOW);
    const insights = buildCardInsights(summary ? [summary] : []);
    expect(insights).toContainEqual(
      expect.objectContaining({ kind: "renewal", daysLeft: 27, fee: 325 })
    );
  });

  it("says so when the fee is already covered", () => {
    const product = findCardProduct("amex-gold");
    if (!product) throw new Error("catalog");
    const cheap = { ...product, annualFee: 5 };
    const summary = summarizeCard(
      gold(),
      [credit("dunkin", "2026-12-02", 7)],
      [],
      NOW,
      cheap
    );
    expect(buildCardInsights(summary ? [summary] : [])).toContainEqual(
      expect.objectContaining({ kind: "covered", captured: 7, fee: 5 })
    );
  });
});

describe("planCardBenefitsSync", () => {
  const run = (
    state: CardBenefitsState,
    transactions: BenefitTransaction[],
    accounts = [ACCOUNT]
  ) => planCardBenefitsSync({ state, accounts, transactions, nowISO: NOW_ISO });

  it("starts tracking a recognised account and records its credits", () => {
    const { state, changed } = run(EMPTY_CARD_BENEFITS_STATE, [
      tx(),
      tx({ key: "k2", postedAt: "2026-10-14", amount: -12, description: "DUNKIN" }),
    ]);
    expect(changed).toBe(true);
    expect(state.cards).toHaveLength(1);
    expect(state.cards[0]).toMatchObject({
      id: autoCardId("c1:acct-1"),
      productId: "amex-gold",
      source: "auto",
      trackedSince: "2026-10-14",
    });
    expect(state.usage).toEqual([
      expect.objectContaining({ benefitId: "dunkin", amount: 7, source: "credit" }),
    ]);
  });

  it("is idempotent across overlapping fetches", () => {
    const first = run(EMPTY_CARD_BENEFITS_STATE, [tx()]);
    const second = run(first.state, [tx()]);
    expect(second.changed).toBe(false);
    expect(second.state).toBe(first.state);
  });

  it("ignores pending credits, payments and unrelated accounts", () => {
    const { state } = run(EMPTY_CARD_BENEFITS_STATE, [
      tx({ pending: true }),
      tx({ key: "k2", description: "ONLINE PAYMENT - THANK YOU", amount: 500 }),
      tx({ key: "k3", externalAccountId: "other" }),
    ]);
    expect(state.usage).toHaveLength(0);
  });

  it("does not track an account it cannot identify", () => {
    const { state, changed } = run(
      EMPTY_CARD_BENEFITS_STATE,
      [tx()],
      [{ ...ACCOUNT, names: ["CREDIT CARD ...1234"] }]
    );
    expect(changed).toBe(false);
    expect(state.cards).toHaveLength(0);
  });

  it("learns the renewal month from the annual fee, unless set by hand", () => {
    const fee = tx({
      key: "fee",
      postedAt: "2026-09-03",
      amount: -325,
      description: "ANNUAL MEMBERSHIP FEE",
    });
    const learned = run(EMPTY_CARD_BENEFITS_STATE, [fee]);
    expect(learned.state.cards[0].anniversaryMonth).toBe(9);

    const manual = setCardAnniversaryMonth(
      learned.state,
      learned.state.cards[0].id,
      3,
      NOW_ISO
    );
    expect(run(manual, [fee]).state.cards[0].anniversaryMonth).toBe(3);
  });

  it("does not bring back a card the user removed", () => {
    const first = run(EMPTY_CARD_BENEFITS_STATE, [tx()]);
    const removed = removeTrackedCard(first.state, first.state.cards[0].id, NOW_ISO);
    expect(removed.usage).toHaveLength(0);
    const again = run(removed, [tx({ key: "k9" })]);
    expect(again.state.cards.filter((c) => !c.removedAt)).toHaveLength(0);
    expect(again.state.usage).toHaveLength(0);
  });

  it("drops usage past the retention window", () => {
    const old: BenefitUsage = credit("dunkin", "2023-01-05", 7, {
      cardId: autoCardId("c1:acct-1"),
    });
    const first = run(EMPTY_CARD_BENEFITS_STATE, [tx()]);
    const { state } = run({ ...first.state, usage: [...first.state.usage, old] }, []);
    expect(state.usage.some((u) => u.id === old.id)).toBe(false);
  });
});

describe("user edits", () => {
  it("adds a hand-picked card and removes it completely", () => {
    const added = addTrackedCard(EMPTY_CARD_BENEFITS_STATE, {
      id: "m1",
      productId: "amex-platinum",
      nowISO: NOW_ISO,
    });
    expect(added.cards[0]).toMatchObject({ id: "m1", source: "manual" });
    expect(removeTrackedCard(added, "m1", NOW_ISO).cards).toHaveLength(0);
  });

  it("marks what is left as used, and takes the mark back on a second tap", () => {
    const state: CardBenefitsState = { cards: [gold()], usage: [] };
    const status = () => {
      const summary = summarizeCard(state.cards[0], current.usage, [], NOW);
      const found = summary?.benefits.find((s) => s.benefit.id === "uber-cash");
      if (!found) throw new Error("no status");
      return found;
    };
    let current = state;
    current = toggleManualUsage(current, status(), "gold", NOW);
    expect(status()).toMatchObject({ done: true, manualMarked: true, used: 10 });
    current = toggleManualUsage(current, status(), "gold", NOW);
    expect(status()).toMatchObject({ done: false, manualMarked: false, used: 0 });
  });

  it("keeps a card but drops its account when the connection goes", () => {
    const first = planCardBenefitsSync({
      state: EMPTY_CARD_BENEFITS_STATE,
      accounts: [ACCOUNT],
      transactions: [tx()],
      nowISO: NOW_ISO,
    }).state;
    const unlinked = unlinkCardsForConnection(first, "c1", NOW_ISO);
    expect(unlinked.cards[0].accountKey).toBeUndefined();
    expect(unlinked.usage).toHaveLength(1);
    expect(unlinkCardsForConnection(first, "other", NOW_ISO)).toBe(first);
  });
});
