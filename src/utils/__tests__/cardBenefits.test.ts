/**
 * BudgetArk - Card Benefits engine tests
 *
 * Covers the three promises the tracker makes: it recognises the right
 * card, it counts a credit once and in the right period, and it never
 * reports a loss for a time it had no data for.
 */

import {
  EMPTY_CARD_BENEFITS_STATE,
  applyCardSetting,
  cardDashboardTotals,
  cardNowProgress,
  cardVerdict,
  creditPatternFrom,
  markInboxCredit,
  matchCreditBenefit,
  unmarkInboxCredit,
  dismissFeeNotice,
  feeNotices,
  planFeeReminders,
  MAX_SCHEDULED_FEE_REMINDERS,
  chargeSignByAccount,
  type CardBenefitsSummary,
  cardSettingForDebt,
  cardSettingFromDraft,
  draftFromCardSetting,
  searchCardProducts,
  setPerkValue,
  summarizeCardBenefits,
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

describe("card type setting (the card's edit sheet)", () => {
  const pick = (state: CardBenefitsState, productId: string, accountKey?: string) =>
    applyCardSetting(state, {
      debtId: "d1",
      name: "My card",
      accountKey,
      setting: { kind: "catalog", productId },
      nowISO: NOW_ISO,
    });

  it("searches the catalog by any words of issuer and name", () => {
    expect(searchCardProducts("sapphire res").map((p) => p.id)).toEqual([
      "chase-sapphire-reserve",
      "chase-sapphire-reserve-business",
    ]);
    expect(searchCardProducts("amex gold").map((p) => p.id)).toContain("amex-gold");
    expect(searchCardProducts("zzz")).toEqual([]);
    expect(searchCardProducts("").length).toBeGreaterThan(40);
  });

  it("tracks a picked card against its debt and reads it back", () => {
    const state = pick(EMPTY_CARD_BENEFITS_STATE, "amex-gold");
    expect(state.cards).toHaveLength(1);
    expect(state.cards[0]).toMatchObject({ debtId: "d1", productId: "amex-gold" });
    expect(cardSettingForDebt(state, "d1")).toEqual({
      declined: false,
      setting: { kind: "catalog", productId: "amex-gold", anniversaryMonth: undefined },
    });
  });

  it("keeps history when the same type is saved again, drops it on a change", () => {
    let state = pick(EMPTY_CARD_BENEFITS_STATE, "amex-gold");
    const cardId = state.cards[0].id;
    state = {
      ...state,
      usage: [
        {
          id: "u1",
          cardId,
          benefitId: "uber-cash",
          date: "2026-12-02",
          amount: 10,
          source: "manual",
        },
      ],
    };
    expect(pick(state, "amex-gold").usage).toHaveLength(1);
    const changed = pick(state, "amex-platinum");
    expect(changed.usage).toHaveLength(0);
    expect(changed.cards).toHaveLength(1);
    expect(changed.cards[0].productId).toBe("amex-platinum");
  });

  it("removing a linked card leaves a marker so sync does not re-add it", () => {
    const tracked = pick(EMPTY_CARD_BENEFITS_STATE, "amex-gold", "c1:a1");
    const removed = applyCardSetting(tracked, {
      debtId: "d1",
      name: "My card",
      accountKey: "c1:a1",
      setting: { kind: "none" },
      nowISO: NOW_ISO,
    });
    expect(removed.cards[0].removedAt).toBe(NOW_ISO);
    expect(cardSettingForDebt(removed, "d1").declined).toBe(true);
    const plan = planCardBenefitsSync({
      state: removed,
      accounts: [
        {
          accountKey: "c1:a1",
          externalAccountId: "a1",
          names: ["American Express Gold Card"],
          debtId: "d1",
        },
      ],
      transactions: [],
      nowISO: NOW_ISO,
    });
    expect(plan.state.cards.filter((c) => !c.removedAt)).toHaveLength(0);
    // An unlinked card has nothing to re-detect, so it is simply gone.
    const plain = pick(EMPTY_CARD_BENEFITS_STATE, "amex-gold");
    expect(
      applyCardSetting(plain, {
        debtId: "d1",
        name: "My card",
        setting: { kind: "none" },
        nowISO: NOW_ISO,
      }).cards
    ).toHaveLength(0);
  });

  it("replaces a card the sync created for the same account", () => {
    const synced = planCardBenefitsSync({
      state: EMPTY_CARD_BENEFITS_STATE,
      accounts: [
        {
          accountKey: "c1:a1",
          externalAccountId: "a1",
          names: ["American Express Gold Card"],
        },
      ],
      transactions: [],
      nowISO: NOW_ISO,
    }).state;
    expect(synced.cards).toHaveLength(1);
    // Found through the account even before a sync stamps the debt on it.
    expect(cardSettingForDebt(synced, "d1", "c1:a1").setting).toMatchObject({
      kind: "catalog",
      productId: "amex-gold",
    });
    const state = pick(synced, "amex-platinum", "c1:a1");
    expect(state.cards).toHaveLength(1);
    expect(state.cards[0]).toMatchObject({ debtId: "d1", productId: "amex-platinum" });
  });

  it("sync attaches a newly linked account to a hand-picked card", () => {
    const state = pick(EMPTY_CARD_BENEFITS_STATE, "amex-gold");
    const plan = planCardBenefitsSync({
      state,
      accounts: [
        {
          accountKey: "c1:a1",
          externalAccountId: "a1",
          names: ["CREDIT CARD 1234"],
          debtId: "d1",
        },
      ],
      transactions: [],
      nowISO: NOW_ISO,
    });
    expect(plan.changed).toBe(true);
    expect(plan.state.cards).toHaveLength(1);
    expect(plan.state.cards[0].accountKey).toBe("c1:a1");
  });

  it("stores a hand-described card and summarises its benefits", () => {
    const setting = cardSettingFromDraft(
      {
        kind: "custom",
        annualFee: "250",
        benefits: [
          { key: "a", name: " Dining credit ", amount: "10", cadence: "monthly" },
          { key: "b", name: "Lounge visits", amount: "", cadence: "annual" },
          { key: "c", name: "   ", amount: "99", cadence: "annual" },
        ],
      },
      (text) => (text.trim() === "" ? null : Number(text))
    );
    expect(setting).toMatchObject({ kind: "custom", annualFee: 250 });
    const state = applyCardSetting(EMPTY_CARD_BENEFITS_STATE, {
      debtId: "d1",
      name: "Credit Union Rewards",
      setting,
      nowISO: NOW_ISO,
    });
    const [summary] = summarizeCardBenefits(state, [], NOW);
    expect(summary.product).toMatchObject({ name: "Credit Union Rewards", annualFee: 250 });
    expect(summary.benefits.map((b) => [b.benefit.name, b.benefit.amount, b.benefit.tracking])).toEqual([
      ["Dining credit", 10, "manual"],
      ["Lounge visits", 0, "manual"],
    ]);

    // Round trip through the sheet keeps benefit ids, so history survives.
    const reopened = cardSettingForDebt(state, "d1").setting;
    const draft = draftFromCardSetting(reopened);
    expect(draft.benefits.map((b) => b.id)).toEqual(summary.benefits.map((b) => b.benefit.id));
    const diningId = summary.benefits[0].benefit.id;
    const used: CardBenefitsState = {
      ...state,
      usage: [
        {
          id: "u1",
          cardId: state.cards[0].id,
          benefitId: diningId,
          date: "2026-12-02",
          amount: 10,
          source: "manual",
        },
      ],
    };
    const resaved = applyCardSetting(used, {
      debtId: "d1",
      name: "Credit Union Rewards",
      setting: cardSettingFromDraft(draft, (text) => Number(text)),
      nowISO: NOW_ISO,
    });
    expect(resaved.usage).toHaveLength(1);
    expect(resaved.customProducts).toHaveLength(1);
  });

  it("an empty custom card saves as nothing", () => {
    expect(
      cardSettingFromDraft(
        { kind: "custom", annualFee: "", benefits: [{ key: "a", name: "", amount: "", cadence: "annual" }] },
        () => null
      )
    ).toEqual({ kind: "none" });
  });
});

describe("dashboard figures", () => {
  it("adds up what can be used now and the year's totals", () => {
    const state = applyCardSetting(EMPTY_CARD_BENEFITS_STATE, {
      debtId: "d1",
      name: "Own card",
      setting: {
        kind: "custom",
        annualFee: 100,
        benefits: [
          { name: "Dining", amount: 10, cadence: "monthly" },
          { name: "Lounge", amount: 0, cadence: "annual" },
        ],
      },
      nowISO: NOW_ISO,
    });
    const [summary] = summarizeCardBenefits(state, [], NOW);
    expect(cardNowProgress(summary)).toEqual({ total: 10, used: 0, remaining: 10, percent: 0 });
    const marked = toggleManualUsage(state, summary.benefits[0], state.cards[0].id, NOW);
    const after = summarizeCardBenefits(marked, [], NOW);
    expect(cardNowProgress(after[0])).toEqual({ total: 10, used: 10, remaining: 0, percent: 100 });
    expect(cardDashboardTotals(after)).toMatchObject({
      remainingNow: 0,
      captured: 10,
      fees: 100,
      percent: 10,
    });
    expect(cardDashboardTotals([])).toMatchObject({ fees: 0, percent: 0 });
  });
});

describe("is the card paying off", () => {
  const base = (over: Partial<CardBenefitsSummary>): CardBenefitsSummary =>
    ({
      card: { trackedSince: "2026-01-01" },
      yearStart: new Date(2026, 0, 1),
      yearEnd: new Date(2026, 11, 31),
      captured: 0,
      available: 600,
      obtainable: 0,
      fee: 400,
      ...over,
    }) as CardBenefitsSummary;
  const JULY = new Date(2026, 6, 1, 12);

  it("says ahead once more is back than the fee", () => {
    expect(cardVerdict(base({ captured: 450 }), JULY)).toMatchObject({ kind: "ahead", net: 50 });
  });
  it("says on track when the pace covers the fee by renewal", () => {
    expect(cardVerdict(base({ captured: 250, obtainable: 200 }), JULY).kind).toBe("onTrack");
  });
  it("says it can still pay off when a slow pace has enough credit left", () => {
    // The late-year case: little so far, a big credit still open.
    expect(cardVerdict(base({ captured: 100, obtainable: 350 }), JULY).kind).toBe("canStill");
  });
  it("says behind only when even every open credit falls short", () => {
    const verdict = cardVerdict(base({ captured: 100, obtainable: 120 }), JULY);
    expect(verdict).toMatchObject({ kind: "behind", net: -300, shortfall: 180 });
  });
  it("does not judge a card first tracked mid-year for under a month", () => {
    const card = { trackedSince: "2026-06-20" } as CardBenefitsSummary["card"];
    expect(cardVerdict(base({ card }), JULY).kind).toBe("tooEarly");
  });
  it("handles no-fee and perks-only cards", () => {
    expect(cardVerdict(base({ fee: 0, captured: 20 }), JULY).kind).toBe("noFee");
    expect(cardVerdict(base({ available: 0 }), JULY).kind).toBe("perksOnly");
  });
});

describe("the user's own value for a perk", () => {
  const setup = () =>
    applyCardSetting(EMPTY_CARD_BENEFITS_STATE, {
      debtId: "d1",
      name: "Hotel card",
      setting: {
        kind: "custom",
        annualFee: 95,
        benefits: [{ name: "Free night", amount: 0, cadence: "annual" }],
      },
      nowISO: NOW_ISO,
    });

  it("makes a perk count once it is valued and marked as used", () => {
    let state = setup();
    const cardId = state.cards[0].id;
    let [summary] = summarizeCardBenefits(state, [], NOW);
    expect(summary.benefits[0]).toMatchObject({ isPerk: true, perkValue: 0, amount: 0 });
    expect(summary.available).toBe(0);

    state = setPerkValue(state, cardId, summary.benefits[0].benefit.id, 300, NOW_ISO);
    [summary] = summarizeCardBenefits(state, [], NOW);
    expect(summary.benefits[0]).toMatchObject({ perkValue: 300, amount: 300, remaining: 300, done: false });
    expect(summary).toMatchObject({ available: 300, captured: 0 });

    state = toggleManualUsage(state, summary.benefits[0], cardId, NOW);
    [summary] = summarizeCardBenefits(state, [], NOW);
    expect(summary.benefits[0]).toMatchObject({ done: true, used: 300 });
    expect(summary.captured).toBe(300);
    expect(cardVerdict(summary, NOW).kind).toBe("ahead");
  });

  it("counts a mark made before the value was set, and follows a changed value", () => {
    let state = setup();
    const cardId = state.cards[0].id;
    let [summary] = summarizeCardBenefits(state, [], NOW);
    const benefitId = summary.benefits[0].benefit.id;
    state = toggleManualUsage(state, summary.benefits[0], cardId, NOW);
    state = setPerkValue(state, cardId, benefitId, 200, NOW_ISO);
    [summary] = summarizeCardBenefits(state, [], NOW);
    expect(summary.captured).toBe(200);
    state = setPerkValue(state, cardId, benefitId, 250, NOW_ISO);
    expect(summarizeCardBenefits(state, [], NOW)[0].captured).toBe(250);
    state = setPerkValue(state, cardId, benefitId, 0, NOW_ISO);
    [summary] = summarizeCardBenefits(state, [], NOW);
    expect(summary.captured).toBe(0);
    expect(summary.benefits[0]).toMatchObject({ done: true, perkValue: 0 });
  });

  it("ignores an unknown card", () => {
    const state = setup();
    expect(setPerkValue(state, "nope", "x", 5, NOW_ISO)).toBe(state);
  });
});

describe("credits never yet detected on a linked card", () => {
  const reserve = (over: Partial<TrackedCard> = {}): TrackedCard => ({
    id: "csr",
    productId: "chase-sapphire-reserve",
    accountKey: "c1:a1",
    source: "auto",
    trackedSince: "2026-01-01",
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    ...over,
  });
  const dining = (card: TrackedCard, usage: BenefitUsage[] = []) => {
    const summary = summarizeCard(card, usage, [], NOW);
    const status = summary?.benefits.find((b) => b.benefit.id === "doordash");
    if (!summary || !status) throw new Error("no status");
    return { summary, status };
  };

  it("are flagged and never counted as missed", () => {
    const { summary, status } = dining(reserve());
    expect(status.unconfirmed).toBe(true);
    expect(status.missedStreak).toBe(0);
    expect(summary.missed).toBe(0);
  });

  it("count as missed once a credit for that benefit has been seen", () => {
    const { summary, status } = dining(reserve({ confirmedBenefits: ["doordash"] }));
    expect(status.unconfirmed).toBe(false);
    expect(status.missedStreak).toBeGreaterThan(0);
    expect(summary.missed).toBeGreaterThan(0);
  });

  it("sync marks a benefit confirmed when its credit posts", () => {
    const plan = planCardBenefitsSync({
      state: { cards: [reserve()], usage: [] },
      accounts: [{ accountKey: "c1:a1", externalAccountId: "a1", names: ["Sapphire Reserve"] }],
      transactions: [
        {
          key: "t1",
          externalAccountId: "a1",
          postedAt: "2026-12-03T12:00:00Z",
          amount: 10,
          description: "DOORDASH CREDIT",
          pending: false,
        },
      ],
      nowISO: NOW_ISO,
    });
    expect(plan.state.cards[0].confirmedBenefits).toEqual(["doordash"]);
  });

  it("an unlinked card is self-reported, so nothing is unconfirmed", () => {
    expect(dining(reserve({ accountKey: undefined })).status.unconfirmed).toBe(false);
  });
});

describe("pattern word matching", () => {
  it("short words must start a word; long ones match anywhere", () => {
    expect(matchesAnyPattern("DOORDASH CREDIT", ["edit credit"])).toBe(false);
    expect(matchesAnyPattern("THE EDIT CREDIT", ["edit credit"])).toBe(true);
    expect(matchesAnyPattern("World Elite Mastercard", ["card"])).toBe(false);
    expect(matchesAnyPattern("DOORDASH*ORDER 123", ["doordash"])).toBe(true);
    expect(matchesAnyPattern("SQDOORDASHCREDIT", ["doordash credit"])).toBe(true);
    expect(matchesAnyPattern("XLYFT RIDE", ["lyft"])).toBe(false);
  });
});

describe("learning which sign a charge has", () => {
  const rows = (positive: number, negative: number) => [
    ...Array.from({ length: positive }, () => ({ externalAccountId: "a1", amount: 20, pending: false })),
    ...Array.from({ length: negative }, () => ({ externalAccountId: "a1", amount: -20, pending: false })),
  ];
  it("follows a clear majority and otherwise assumes negative", () => {
    expect(chargeSignByAccount(rows(9, 1)).get("a1")).toBe(1);
    expect(chargeSignByAccount(rows(1, 9)).get("a1")).toBe(-1);
    expect(chargeSignByAccount(rows(3, 1)).get("a1")).toBe(-1); // too few rows
    expect(chargeSignByAccount(rows(5, 5)).get("a1")).toBe(-1); // no majority
  });

  it("detects a credit on a provider that signs purchases positive", () => {
    const purchases = Array.from({ length: 9 }, (_, i) => ({
      key: `p${i}`,
      externalAccountId: "a1",
      postedAt: "2026-12-02T12:00:00Z",
      amount: 30,
      description: "GROCERY STORE",
      pending: false,
    }));
    const plan = planCardBenefitsSync({
      state: EMPTY_CARD_BENEFITS_STATE,
      accounts: [{ accountKey: "c1:a1", externalAccountId: "a1", names: ["Sapphire Reserve"] }],
      transactions: [
        ...purchases,
        {
          key: "credit",
          externalAccountId: "a1",
          postedAt: "2026-12-03T12:00:00Z",
          amount: -10,
          description: "DOORDASH CREDIT",
          pending: false,
        },
      ],
      nowISO: NOW_ISO,
    });
    expect(plan.state.usage).toHaveLength(1);
    expect(plan.state.usage[0]).toMatchObject({ benefitId: "doordash", amount: 10 });
  });
});

describe("the annual fee is coming", () => {
  // Renewal in January: on 5 Dec 2026 the fee is under two months away.
  const state = (): CardBenefitsState => ({
    cards: [
      {
        id: "gold",
        productId: "amex-gold",
        source: "manual",
        trackedSince: "2026-01-01",
        anniversaryMonth: 1,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    ],
    usage: [],
  });

  it("raises a notice inside the window, with whether the card paid off", () => {
    const [notice] = feeNotices(summarizeCardBenefits(state(), [], NOW));
    expect(notice).toMatchObject({ cardId: "gold", fee: 325, paidOff: false });
    expect(notice.daysLeft).toBeGreaterThan(0);
    expect(notice.daysLeft).toBeLessThanOrEqual(60);
  });

  it("stays quiet when the fee is far off or the renewal month is unknown", () => {
    const far = state();
    far.cards[0].anniversaryMonth = 6;
    expect(feeNotices(summarizeCardBenefits(far, [], NOW))).toEqual([]);
    const unknown = state();
    unknown.cards[0].anniversaryMonth = undefined;
    expect(feeNotices(summarizeCardBenefits(unknown, [], NOW))).toEqual([]);
  });

  it("a dismissal hides it for this card year and stops the reminders", () => {
    const [notice] = feeNotices(summarizeCardBenefits(state(), [], NOW));
    const dismissed = dismissFeeNotice(state(), "gold", notice.yearEndKey, NOW_ISO);
    const summaries = summarizeCardBenefits(dismissed, [], NOW);
    expect(feeNotices(summaries)).toEqual([]);
    expect(planFeeReminders(summaries, NOW)).toEqual([]);
  });

  it("plans only reminders that are still in the future", () => {
    const plan = planFeeReminders(summarizeCardBenefits(state(), [], NOW), NOW);
    // 45 days before 1 Jan is already past on 5 Dec; 14 days before is not.
    expect(plan.map((r) => r.identifier)).toEqual(["budgetark-card-fee-2026-12-18"]);
    expect(plan[0].fireDate.getTime()).toBeGreaterThan(NOW.getTime());
    expect(plan[0].fireDate.getHours()).toBe(10);
  });

  it("names requests by day, without the card, and merges cards renewing together", () => {
    const twin = state();
    twin.cards.push({ ...twin.cards[0], id: "green" });
    const plan = planFeeReminders(summarizeCardBenefits(twin, [], NOW), NOW);
    expect(plan.map((r) => r.identifier)).toEqual(["budgetark-card-fee-2026-12-18"]);
  });

  it("keeps only the soonest MAX_SCHEDULED_FEE_REMINDERS, in date order", () => {
    // Five cards renewing Feb..Jun: ten future reminders before the cap.
    const many: CardBenefitsState = {
      cards: [2, 3, 4, 5, 6].map((month) => ({
        ...state().cards[0],
        id: `card-${month}`,
        anniversaryMonth: month,
      })),
      usage: [],
    };
    const summaries = summarizeCardBenefits(many, [], NOW);
    const uncapped = summaries
      .flatMap((summary) => planFeeReminders([summary], NOW))
      .sort((a, b) => a.fireDate.getTime() - b.fireDate.getTime());
    expect(uncapped.length).toBeGreaterThan(MAX_SCHEDULED_FEE_REMINDERS);

    const plan = planFeeReminders(summaries, NOW);
    expect(plan).toHaveLength(MAX_SCHEDULED_FEE_REMINDERS);
    expect(plan.map((r) => r.identifier)).toEqual(
      uncapped.slice(0, MAX_SCHEDULED_FEE_REMINDERS).map((r) => r.identifier)
    );
  });
});

describe("corrections from the Review Inbox", () => {
  const state = (): CardBenefitsState => ({
    cards: [
      {
        id: "gold",
        productId: "amex-gold",
        debtId: "d1",
        accountKey: "c1:a1",
        source: "auto",
        trackedSince: "2026-01-01",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    ],
    usage: [],
  });
  const gold = findCardProduct("amex-gold")!;
  const dining = gold.benefits.find((benefit) => benefit.id === "dining")!;

  it("turns a statement line into a reusable pattern without its numbers", () => {
    expect(creditPatternFrom("AMEX Dining Credit 12/03 REF#88231")).toBe(
      "amex dining credit ref"
    );
    expect(creditPatternFrom("0042 99")).toBe("");
  });

  it("records the credit once, confirms the benefit and learns the wording", () => {
    const marked = markInboxCredit(state(), {
      cardId: "gold",
      benefitId: dining.id,
      txKey: "tx-1",
      amount: 10,
      date: "2026-12-01",
      description: "MEMBERSHIP REWARD ADJ 4471",
      nowISO: NOW_ISO,
    });
    expect(marked.usage).toEqual([
      { id: "tx-1", cardId: "gold", benefitId: dining.id, amount: 10, date: "2026-12-01", source: "credit" },
    ]);
    expect(marked.cards[0].confirmedBenefits).toContain(dining.id);
    expect(
      matchCreditBenefit(marked.cards[0], gold, "MEMBERSHIP REWARD ADJ 9002")?.id
    ).toBe(dining.id);
    // Marking the same transaction again does not add a second record.
    const twice = markInboxCredit(marked, {
      cardId: "gold",
      benefitId: dining.id,
      txKey: "tx-1",
      amount: 10,
      date: "2026-12-01",
      description: "MEMBERSHIP REWARD ADJ 4471",
      nowISO: NOW_ISO,
    });
    expect(twice.usage).toHaveLength(1);
  });

  it("'not a benefit credit' takes the record back and stops the wording matching", () => {
    const pattern = dining.creditPatterns?.[0] ?? "";
    const line = `${pattern.toUpperCase()} 5521`;
    expect(matchCreditBenefit(state().cards[0], gold, line)?.id).toBe(dining.id);
    const withUsage: CardBenefitsState = {
      ...state(),
      usage: [
        { id: "tx-2", cardId: "gold", benefitId: dining.id, amount: 10, date: "2026-12-01", source: "credit" },
      ],
    };
    const undone = unmarkInboxCredit(withUsage, {
      cardId: "gold",
      txKey: "tx-2",
      description: line,
      nowISO: NOW_ISO,
    });
    expect(undone.usage).toEqual([]);
    expect(matchCreditBenefit(undone.cards[0], gold, line)).toBeUndefined();
    // The sync honours it too.
    const synced = planCardBenefitsSync({
      state: undone,
      accounts: [{ accountKey: "c1:a1", externalAccountId: "a1", names: ["Gold"], debtId: "d1" }],
      transactions: [
        { externalAccountId: "a1", postedAt: "2026-12-02T12:00:00Z", amount: 10, description: line, pending: false, key: "tx-3" },
      ],
      nowISO: NOW_ISO,
    });
    expect(synced.state.usage).toEqual([]);
  });
});

describe("changing a card's type", () => {
  it("keeps what the old product gave back as a line of history", () => {
    const start = applyCardSetting(
      { cards: [], usage: [] },
      { debtId: "d1", name: "Card", setting: { kind: "catalog", productId: "chase-sapphire-reserve" }, nowISO: "2026-01-10T12:00:00.000Z" }
    );
    const cardId = start.cards[0].id;
    const used: CardBenefitsState = {
      ...start,
      usage: [
        { id: "u1", cardId, benefitId: "travel", amount: 300, date: "2026-02-01", source: "credit" },
      ],
    };
    const changed = applyCardSetting(used, {
      debtId: "d1",
      name: "Card",
      setting: { kind: "catalog", productId: "chase-sapphire-preferred" },
      nowISO: NOW_ISO,
    });
    expect(changed.usage).toEqual([]);
    expect(changed.cards[0].previous).toEqual([
      {
        productName: findCardProduct("chase-sapphire-reserve")!.name,
        from: "2026-01-10",
        to: "2026-12-05",
        captured: 300,
        fee: 795,
      },
    ]);
    // Saving again without changing the type adds nothing.
    const again = applyCardSetting(changed, {
      debtId: "d1",
      name: "Card",
      setting: { kind: "catalog", productId: "chase-sapphire-preferred" },
      nowISO: NOW_ISO,
    });
    expect(again.cards[0].previous).toHaveLength(1);
  });
});

describe("the detail behind a benefit row", () => {
  const detailOf = (
    benefitId: string,
    usage: BenefitUsage[],
    card: TrackedCard = gold()
  ) => {
    const summary = summarizeCard(card, usage, [], NOW);
    const status = summary?.benefits.find((b) => b.benefit.id === benefitId);
    if (!status) throw new Error(`no ${benefitId}`);
    return status.detail;
  };

  it("lists what counted this period, newest first, with where it came from", () => {
    const detail = detailOf("dining", [
      credit("dining", "2026-12-02", 4),
      credit("dining", "2026-12-04", 3, { source: "manual", id: "manual:1" }),
      credit("dining", "2026-11-20", 10),
    ]);
    expect(detail.credits).toEqual([
      { amount: 3, date: "2026-12-04", source: "manual" },
      { amount: 4, date: "2026-12-02", source: "credit" },
    ]);
    expect(detail.lastUsed).toBe("2026-12-04");
  });

  it("totals the benefit's own year, not the whole card's", () => {
    const detail = detailOf("dining", [
      credit("dining", "2026-03-10", 10),
      credit("dining", "2026-04-10", 25), // capped at the month's $10
      credit("resy", "2026-04-10", 50),
    ]);
    expect(detail.yearAllowance).toBe(120);
    expect(detail.yearUsed).toBe(20);
  });

  it("looks back over closed periods and says how each went", () => {
    const detail = detailOf("dining", [
      credit("dining", "2026-11-12", 10),
      credit("dining", "2026-10-12", 4),
    ]);
    expect(detail.history).toHaveLength(6);
    expect(detail.history.map((h) => h.outcome)).toEqual([
      "used",
      "partial",
      "missed",
      "missed",
      "missed",
      "missed",
    ]);
    expect(detail.history[0].period.key).toBe("2026-11/1");
    expect(detail.history[1]).toMatchObject({ used: 4, allowance: 10 });
  });

  it("stops at the start of tracking instead of inventing misses", () => {
    const detail = detailOf("dining", [], gold({ trackedSince: "2026-10-15" }));
    // October began before tracking did: shown, but not called a miss.
    expect(detail.history.map((h) => [h.period.key, h.outcome])).toEqual([
      ["2026-11/1", "missed"],
      ["2026-10/1", "unknown"],
    ]);
    expect(detail.lastUsed).toBeNull();
    expect(detail.credits).toEqual([]);
  });

  it("keeps a period from before tracking when a credit was recorded in it", () => {
    const detail = detailOf(
      "dining",
      [credit("dining", "2026-09-03", 10)],
      gold({ trackedSince: "2026-11-01" })
    );
    // October has no record and ended before tracking: the look back
    // stops there, so September is not reached.
    expect(detail.history.map((h) => h.period.key)).toEqual(["2026-11/1"]);
    const withOctober = detailOf(
      "dining",
      [credit("dining", "2026-10-03", 10)],
      gold({ trackedSince: "2026-11-01" })
    );
    expect(withOctober.history.map((h) => h.outcome)).toEqual(["missed", "used"]);
  });

  it("never calls a hand-marked benefit missed", () => {
    const detail = detailOf("uber-cash", [
      credit("uber-cash", "2026-11-03", 10, { source: "manual", id: "manual:u" }),
    ]);
    expect(detail.history.slice(0, 2).map((h) => h.outcome)).toEqual([
      "used",
      "unmarked",
    ]);
  });

  it("does not call a never-detected credit on a linked card missed", () => {
    const detail = detailOf("dining", [], gold({ accountKey: "simplefin:acct-1" }));
    expect(detail.history.every((h) => h.outcome === "unknown")).toBe(true);
  });

  it("gives an unvalued perk no year allowance and marks its periods", () => {
    const card: TrackedCard = {
      ...gold(),
      id: "csr",
      productId: "chase-sapphire-reserve",
      trackedSince: "2024-01-01",
    };
    const summary = summarizeCard(
      card,
      [
        {
          id: "manual:apple",
          cardId: "csr",
          benefitId: "apple",
          amount: 0,
          date: "2025-06-01",
          source: "manual",
        },
      ],
      [],
      NOW
    );
    const detail = summary?.benefits.find((b) => b.benefit.id === "apple")?.detail;
    expect(detail?.yearAllowance).toBe(0);
    expect(detail?.history.map((h) => h.outcome)).toEqual(["used", "unmarked"]);
  });
});
