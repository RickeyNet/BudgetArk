/**
 * BudgetArk - Debt Tracker Math tests
 * File: src/utils/__tests__/debtTrackerMath.test.ts
 *
 * Pins the three derivations the Debts tab renders from: the summary totals,
 * the Build Your Ark milestone progress ring, and the payoff ordering of the
 * list. The interesting cases are the degenerate ones - a household whose only
 * debt is a mortgage, a list with no original balances, two cards sitting at
 * the same APR - which used to be reachable only by hand-editing data on a
 * device.
 */

import type { Debt, DebtMilestoneKey, DebtMilestonePlan } from "../../types";
import { FIXTURE_TIME, makeBudgetEntry, makeDebt, makeSavingsGoal } from "../../__tests__/fixtures";
import {
  computeMilestoneProgress,
  emergencyFundTarget,
  milestoneSpendInputs,
  shouldPromoteSecuredDebts,
  sortDebtsForPayoff,
  summarizeDebtTotals,
  type MilestoneProgressInput,
} from "../debtTrackerMath";
import { localizeUsdTarget } from "../currencyConversion";

/** Stand-in for the CurrencyProvider formatter; stable and locale-free. */
const formatCurrency = (value: number): string => `$${value}`;

const makePlan = (
  keys: DebtMilestoneKey[],
  over: Partial<Record<DebtMilestoneKey, { isCompleted?: boolean; targetAmount?: number }>> = {}
): DebtMilestonePlan => ({
  currentStepKey: keys[0],
  updatedAt: FIXTURE_TIME,
  steps: keys.map((key) => ({
    key,
    title: key,
    description: `${key} description`,
    isCompleted: over[key]?.isCompleted ?? false,
    ...(over[key]?.targetAmount === undefined ? {} : { targetAmount: over[key]?.targetAmount }),
  })),
});

const milestoneInput = (
  over: Partial<MilestoneProgressInput> = {}
): MilestoneProgressInput => ({
  plan: makePlan(["keel"]),
  debts: [],
  savingsGoals: [],
  effectiveReserve: 0,
  monthlyEssentialsEstimate: 0,
  retirementInvestingMonthly: 0,
  formatCurrency,
  ...over,
});

const progressFor = (
  key: DebtMilestoneKey,
  over: Partial<MilestoneProgressInput> = {}
): number => {
  const [step] = computeMilestoneProgress(
    milestoneInput({ plan: makePlan([key]), ...over })
  );
  return step.progress;
};

describe("summarizeDebtTotals", () => {
  it("sums balances and derives the paid-off percentage", () => {
    const totals = summarizeDebtTotals([
      makeDebt({ id: "a", balance: 400, originalBalance: 1000 }),
      makeDebt({ id: "b", balance: 100, originalBalance: 1000 }),
    ]);

    expect(totals.totalDebt).toBe(500);
    expect(totals.totalOriginal).toBe(2000);
    expect(totals.totalPaid).toBe(1500);
    expect(totals.overallPercent).toBe(75);
  });

  it("rounds the percentage to a whole number", () => {
    const totals = summarizeDebtTotals([
      makeDebt({ balance: 667, originalBalance: 1000 }),
    ]);

    // 333 / 1000 = 33.3% -> 33
    expect(totals.overallPercent).toBe(33);
  });

  it("returns zeros for an empty list instead of NaN", () => {
    // 0 / 0 would be NaN and render as "NaN%" in the summary ring.
    const totals = summarizeDebtTotals([]);

    expect(totals).toEqual({
      totalDebt: 0,
      totalOriginal: 0,
      totalPaid: 0,
      overallPercent: 0,
    });
  });

  it("guards a zero original total (debts entered with no original balance)", () => {
    const totals = summarizeDebtTotals([
      makeDebt({ balance: 0, originalBalance: 0 }),
      makeDebt({ id: "b", balance: 0, originalBalance: 0 }),
    ]);

    expect(totals.overallPercent).toBe(0);
    expect(Number.isNaN(totals.overallPercent)).toBe(false);
  });

  it("reports a negative paid total when balances grew past the original", () => {
    // Interest can push a balance above what it started at; the totals report
    // that honestly rather than clamping, and the percent goes negative with it.
    const totals = summarizeDebtTotals([
      makeDebt({ balance: 1200, originalBalance: 1000 }),
    ]);

    expect(totals.totalPaid).toBe(-200);
    expect(totals.overallPercent).toBe(-20);
  });
});

describe("computeMilestoneProgress", () => {
  it("returns an empty list before the plan loads", () => {
    expect(computeMilestoneProgress(milestoneInput({ plan: null }))).toEqual([]);
  });

  it("carries the stored step state through and localizes the display text", () => {
    const plan = makePlan(["keel"], { keel: { isCompleted: true, targetAmount: 2000 } });
    const [step] = computeMilestoneProgress(
      milestoneInput({ plan, effectiveReserve: 500 })
    );

    // Completion is the user's own checkbox - progress never overrides it.
    expect(step.key).toBe("keel");
    // Title/description/nextAction come from the translation tree keyed by
    // milestone id, not from the stored (English seed) plan text.
    expect(step.title).toBe("Keel");
    expect(step.description).toBe(
      "Save a starter emergency fund so your plan has a stable base."
    );
    expect(step.nextAction).toBe(
      "Set aside your first cushion target before pushing harder elsewhere."
    );
    expect(step.isCompleted).toBe(true);
    expect(step.targetAmount).toBe(2000);
    expect(step.progress).toBeCloseTo(0.25);
    expect(step.metricLabel).toBe("$500 / $2000");
  });

  it("computes every step of a full plan", () => {
    const plan = makePlan([
      "keel",
      "hull",
      "deck",
      "supplies",
      "gather_animals",
      "moorings",
      "sail",
    ]);
    const steps = computeMilestoneProgress(milestoneInput({ plan }));

    expect(steps.map((step) => step.key)).toEqual([
      "keel",
      "hull",
      "deck",
      "supplies",
      "gather_animals",
      "moorings",
      "sail",
    ]);
    expect(steps.every((step) => Number.isFinite(step.progress))).toBe(true);
    expect(steps.every((step) => step.nextAction.length > 0)).toBe(true);
  });

  describe("keel", () => {
    it("tracks the reserve against the step target", () => {
      expect(
        progressFor("keel", {
          plan: makePlan(["keel"], { keel: { targetAmount: 1000 } }),
          effectiveReserve: 250,
        })
      ).toBeCloseTo(0.25);
    });

    it("falls back to the $1200 default target and clamps at 1", () => {
      expect(progressFor("keel", { effectiveReserve: 600 })).toBeCloseTo(0.5);
      expect(progressFor("keel", { effectiveReserve: 99999 })).toBe(1);
    });
  });

  describe("hull", () => {
    it("tracks non-mortgage debt paid down", () => {
      const debts = [
        makeDebt({ id: "card", debtClass: "personal_credit", balance: 250, originalBalance: 1000 }),
        makeDebt({ id: "car", debtClass: "car", balance: 250, originalBalance: 1000 }),
      ];

      expect(progressFor("hull", { debts })).toBeCloseTo(0.75);
    });

    it("ignores the mortgage", () => {
      const debts = [
        makeDebt({ id: "card", debtClass: "personal_credit", balance: 500, originalBalance: 1000 }),
        makeDebt({ id: "house", debtClass: "house", balance: 200000, originalBalance: 200000 }),
      ];

      expect(progressFor("hull", { debts })).toBeCloseTo(0.5);
    });

    it("returns 0, not NaN, when the only debt is a mortgage", () => {
      // The NaN guard: `nonMortgageOriginal` is 0 here, and the old inline
      // math divided by it. 0 is the deliberate reading rather than 1/100%:
      // the bar measures non-mortgage debt actually paid down, and a full bar
      // for someone who never carried any would claim work that never
      // happened. Hull is still *completable* - `isCompleted` is the user's
      // own checkbox, which this function never touches.
      const debts = [
        makeDebt({ id: "house", debtClass: "house", balance: 200000, originalBalance: 250000 }),
      ];
      const progress = progressFor("hull", { debts });

      expect(progress).toBe(0);
      expect(Number.isNaN(progress)).toBe(false);
    });

    it("returns 0 when there are no debts at all", () => {
      expect(progressFor("hull", { debts: [] })).toBe(0);
    });

    it("labels the remaining non-mortgage balance", () => {
      const [step] = computeMilestoneProgress(
        milestoneInput({
          plan: makePlan(["hull"]),
          debts: [makeDebt({ balance: 250, originalBalance: 1000 })],
        })
      );

      expect(step.metricLabel).toBe("$250 remaining");
    });
  });

  describe("deck", () => {
    it("defaults its target to three months of essentials", () => {
      expect(
        progressFor("deck", { effectiveReserve: 900, monthlyEssentialsEstimate: 600 })
      ).toBeCloseTo(0.5);
    });

    it("returns 0 when no essentials estimate exists yet", () => {
      // target = 0 * 3 = 0; guarded rather than dividing to NaN/Infinity.
      expect(
        progressFor("deck", { effectiveReserve: 900, monthlyEssentialsEstimate: 0 })
      ).toBe(0);
    });
  });

  describe("supplies", () => {
    it("tracks monthly retirement investing against the $500 default", () => {
      expect(progressFor("supplies", { retirementInvestingMonthly: 125 })).toBeCloseTo(0.25);
    });
  });

  describe("gather_animals", () => {
    it("sums education goals against their combined target", () => {
      const savingsGoals = [
        makeSavingsGoal({ id: "g1", category: "education", currentAmount: 1000, targetAmount: 4000 }),
        makeSavingsGoal({ id: "g2", category: "education", currentAmount: 0, targetAmount: 4000 }),
        makeSavingsGoal({ id: "g3", category: "emergency_fund", currentAmount: 9999, targetAmount: 1 }),
      ];
      const [step] = computeMilestoneProgress(
        milestoneInput({ plan: makePlan(["gather_animals"]), savingsGoals })
      );

      expect(step.progress).toBeCloseTo(0.125);
      expect(step.metricLabel).toBe("$1000 / $8000");
    });

    it("prompts for a goal when none exist", () => {
      const [step] = computeMilestoneProgress(
        milestoneInput({ plan: makePlan(["gather_animals"]) })
      );

      expect(step.progress).toBe(0);
      expect(step.metricLabel).toBe("Add an education savings goal to track");
    });
  });

  describe("moorings", () => {
    it("tracks the mortgage paid down", () => {
      const debts = [
        makeDebt({ id: "house", debtClass: "house", balance: 150000, originalBalance: 200000 }),
        makeDebt({ id: "card", debtClass: "personal_credit", balance: 500, originalBalance: 500 }),
      ];

      expect(progressFor("moorings", { debts })).toBeCloseTo(0.25);
    });

    it("returns 0 and says so when no mortgage is tracked", () => {
      const [step] = computeMilestoneProgress(
        milestoneInput({
          plan: makePlan(["moorings"]),
          debts: [makeDebt({ debtClass: "personal_credit" })],
        })
      );

      expect(step.progress).toBe(0);
      expect(step.metricLabel).toBe("No mortgage debt tracked");
    });
  });

  describe("sail", () => {
    it("is all-or-nothing on the user's own completion flag", () => {
      expect(progressFor("sail")).toBe(0);
      expect(
        progressFor("sail", { plan: makePlan(["sail"], { sail: { isCompleted: true } }) })
      ).toBe(1);
    });

    it("shows the monthly giving target until completed", () => {
      const [step] = computeMilestoneProgress(milestoneInput({ plan: makePlan(["sail"]) }));

      expect(step.metricLabel).toBe("Target: $1000 /mo");
    });
  });
});

describe("shouldPromoteSecuredDebts", () => {
  const hullDone = makePlan(["hull"], { hull: { isCompleted: true } });
  const hullOpen = makePlan(["hull"]);

  it("stays closed before the plan loads", () => {
    expect(shouldPromoteSecuredDebts([], null)).toBe(false);
  });

  it("stays closed while Hull is incomplete, even with credit cleared", () => {
    expect(
      shouldPromoteSecuredDebts(
        [makeDebt({ debtClass: "personal_credit", balance: 0 })],
        hullOpen
      )
    ).toBe(false);
  });

  it("stays closed while any credit card still carries a balance", () => {
    expect(
      shouldPromoteSecuredDebts(
        [makeDebt({ debtClass: "personal_credit", balance: 1 })],
        hullDone
      )
    ).toBe(false);
  });

  it("opens once Hull is complete and every credit balance is zero", () => {
    expect(
      shouldPromoteSecuredDebts(
        [
          makeDebt({ id: "card", debtClass: "personal_credit", balance: 0 }),
          makeDebt({ id: "house", debtClass: "house", balance: 200000 }),
        ],
        hullDone
      )
    ).toBe(true);
  });
});

describe("sortDebtsForPayoff", () => {
  const ids = (debts: Debt[]): string[] => debts.map((debt) => debt.id);

  const card = makeDebt({
    id: "card",
    debtClass: "personal_credit",
    balance: 5000,
    rate: 22,
  });
  const loan = makeDebt({
    id: "loan",
    debtClass: "personal_credit",
    balance: 2000,
    rate: 9,
  });
  const car = makeDebt({ id: "car", debtClass: "car", balance: 15000, rate: 6 });
  const house = makeDebt({ id: "house", debtClass: "house", balance: 200000, rate: 3 });

  const all = [house, car, loan, card];

  it("puts credit first, then car, then house for custom and snowball", () => {
    expect(ids(sortDebtsForPayoff(all, "custom", false))).toEqual([
      "loan",
      "card",
      "car",
      "house",
    ]);
    expect(ids(sortDebtsForPayoff(all, "snowball", false))).toEqual([
      "loan",
      "card",
      "car",
      "house",
    ]);
  });

  it("orders avalanche by rate across debt types, then the home loan, then paid-off debts", () => {
    const debts = [
      makeDebt({ id: "personal", debtClass: "personal_credit", creditKind: "loan", rate: 8, balance: 3000 }),
      makeDebt({ id: "paid-car", debtClass: "car", rate: 29, balance: 0 }),
      makeDebt({ id: "house", debtClass: "house", rate: 9, balance: 200000 }),
      makeDebt({ id: "camper", debtClass: "car", rate: 15, balance: 20000 }),
      makeDebt({ id: "card", debtClass: "personal_credit", rate: 12, balance: 500 }),
    ];
    const expected = ["camper", "card", "personal", "house", "paid-car"];

    expect(ids(sortDebtsForPayoff(debts, "avalanche", false))).toEqual(expected);
    expect(ids(sortDebtsForPayoff(debts, "avalanche", true))).toEqual(expected);
  });

  it("breaks avalanche rate ties across types by tier", () => {
    const debts = [
      makeDebt({ id: "car", debtClass: "car", rate: 10, balance: 100 }),
      makeDebt({ id: "card", debtClass: "personal_credit", rate: 10, balance: 900 }),
    ];

    expect(ids(sortDebtsForPayoff(debts, "avalanche", false))).toEqual(["card", "car"]);
  });

  it("orders avalanche by rate descending within a tier", () => {
    const debts = [
      makeDebt({ id: "low", rate: 5, balance: 100 }),
      makeDebt({ id: "high", rate: 30, balance: 100 }),
      makeDebt({ id: "mid", rate: 18, balance: 100 }),
    ];

    expect(ids(sortDebtsForPayoff(debts, "avalanche", false))).toEqual([
      "high",
      "mid",
      "low",
    ]);
  });

  it("orders snowball by balance ascending within a tier", () => {
    const debts = [
      makeDebt({ id: "big", rate: 5, balance: 9000 }),
      makeDebt({ id: "small", rate: 30, balance: 100 }),
      makeDebt({ id: "mid", rate: 18, balance: 1000 }),
    ];

    expect(ids(sortDebtsForPayoff(debts, "snowball", false))).toEqual([
      "small",
      "mid",
      "big",
    ]);
  });

  it("keeps the caller's order for the custom strategy", () => {
    const debts = [
      makeDebt({ id: "c", rate: 1, balance: 300 }),
      makeDebt({ id: "a", rate: 30, balance: 100 }),
      makeDebt({ id: "b", rate: 15, balance: 200 }),
    ];

    expect(ids(sortDebtsForPayoff(debts, "custom", false))).toEqual(["c", "a", "b"]);
  });

  it("breaks ties by keeping the incoming order (stable sort)", () => {
    const tiedRates = [
      makeDebt({ id: "first", rate: 19.9, balance: 500 }),
      makeDebt({ id: "second", rate: 19.9, balance: 100 }),
    ];
    const tiedBalances = [
      makeDebt({ id: "first", rate: 5, balance: 500 }),
      makeDebt({ id: "second", rate: 25, balance: 500 }),
    ];

    expect(ids(sortDebtsForPayoff(tiedRates, "avalanche", false))).toEqual([
      "first",
      "second",
    ]);
    expect(ids(sortDebtsForPayoff(tiedBalances, "snowball", false))).toEqual([
      "first",
      "second",
    ]);
  });

  it("promotes car above house above credit once the gate opens", () => {
    const promoted = [
      house,
      makeDebt({ id: "card", debtClass: "personal_credit", balance: 5000, rate: 22 }),
      car,
    ];

    expect(ids(sortDebtsForPayoff(promoted, "snowball", true))).toEqual([
      "car",
      "house",
      "card",
    ]);
  });

  it("sinks zero-balance debts to the bottom in their original order", () => {
    const debts = [
      makeDebt({ id: "paid-a", balance: 0, rate: 30 }),
      makeDebt({ id: "active", balance: 100, rate: 1 }),
      makeDebt({ id: "paid-b", balance: -50, rate: 25 }),
    ];

    expect(ids(sortDebtsForPayoff(debts, "avalanche", false))).toEqual([
      "active",
      "paid-a",
      "paid-b",
    ]);
  });

  it("does not mutate the input array", () => {
    const debts = [
      makeDebt({ id: "low", rate: 5, balance: 100 }),
      makeDebt({ id: "high", rate: 30, balance: 100 }),
    ];
    const sorted = sortDebtsForPayoff(debts, "avalanche", false);

    expect(ids(debts)).toEqual(["low", "high"]);
    expect(ids(sorted)).toEqual(["high", "low"]);
  });

  it("returns an empty list for an empty input", () => {
    expect(sortDebtsForPayoff([], "snowball", false)).toEqual([]);
  });
});

describe("milestoneSpendInputs", () => {
  const NOW = new Date(2026, 3, 10); // 10 April 2026
  const spend = (
    category: string,
    amount: number,
    day: string,
    over: Partial<Parameters<typeof makeBudgetEntry>[0]> = {}
  ) =>
    makeBudgetEntry({
      id: `${category}-${day}-${amount}`,
      type: "expense",
      category,
      amount,
      date: `${day}T12:00:00.000Z`,
      ...over,
    });
  const essentials = (entries: ReturnType<typeof spend>[]) =>
    milestoneSpendInputs(entries, "USD", NOW).monthlyEssentialsEstimate;

  it("averages over the months that have such spending", () => {
    expect(
      milestoneSpendInputs(
        [
          spend("Housing", 1000, "2026-01-05"),
          spend("Grocery", 200, "2026-01-09"),
          spend("Housing", 1400, "2026-03-05"),
          spend("Investing", 300, "2026-03-06"),
          spend("Restaurant", 999, "2026-02-06"),
        ],
        "USD",
        NOW
      )
    ).toEqual({
      monthlyEssentialsEstimate: 1300,
      essentialsAssumed: false,
      retirementInvestingMonthly: 300,
    });
  });

  it("counts a repeating bill in every month it is due", () => {
    const rent = spend("Housing", 2000, "2026-01-01", { id: "rent", recurring: true });
    const groceries = ["2026-01-09", "2026-02-09", "2026-03-09"].map((day) =>
      spend("Grocery", 500, day)
    );
    expect(essentials([rent, ...groceries])).toBe(2500);
  });

  it("counts a filed transaction instead of its bill, not on top of it", () => {
    const rent = spend("Housing", 2000, "2026-02-01", { id: "rent", recurring: true });
    const filed = spend("Housing", 2200, "2026-03-02", { fulfillsRecurringId: "rent" });
    expect(essentials([rent, filed])).toBe(2100);
  });

  it("uses the month in progress only when there is no complete one", () => {
    const april = spend("Grocery", 90, "2026-04-03");
    expect(essentials([april])).toBe(90);
    expect(essentials([april, spend("Grocery", 600, "2026-03-03")])).toBe(600);
  });

  it("looks back 12 complete months", () => {
    expect(
      essentials([
        spend("Grocery", 9000, "2025-03-15"),
        spend("Grocery", 400, "2025-04-15"),
        spend("Grocery", 600, "2026-03-15"),
      ])
    ).toBe(500);
  });

  it("assumes 3,000 of essentials and no investing without data", () => {
    expect(milestoneSpendInputs([], "USD", NOW)).toEqual({
      monthlyEssentialsEstimate: 3000,
      essentialsAssumed: true,
      retirementInvestingMonthly: 0,
    });
  });

  it("converts only the assumed amount into the user's currency", () => {
    const assumed = milestoneSpendInputs([], "SEK", NOW).monthlyEssentialsEstimate;
    expect(assumed).toBe(localizeUsdTarget(3000, "SEK"));
    expect(assumed).toBeGreaterThan(3000);
    const logged = [spend("Grocery", 600, "2026-03-03")];
    expect(milestoneSpendInputs(logged, "SEK", NOW).monthlyEssentialsEstimate).toBe(600);
  });
});

describe("emergencyFundTarget", () => {
  const STEPS: DebtMilestoneKey[] = ["keel", "hull", "deck", "supplies", "sail"];
  const planOn = (currentStepKey: DebtMilestoneKey, deck?: number): DebtMilestonePlan => ({
    ...makePlan(STEPS, { keel: { targetAmount: 1200 }, deck: { targetAmount: deck } }),
    currentStepKey,
  });

  it("aims at Keel through Hull, then at Deck for every later step", () => {
    for (const key of ["keel", "hull"] as const) {
      expect(emergencyFundTarget(planOn(key, 9000), 2000)).toEqual({ stepKey: "keel", amount: 1200 });
    }
    for (const key of ["deck", "supplies", "sail"] as const) {
      expect(emergencyFundTarget(planOn(key, 9000), 2000)).toEqual({ stepKey: "deck", amount: 9000 });
    }
  });

  it("uses three months of essentials until a Deck target is saved", () => {
    expect(emergencyFundTarget(planOn("deck"), 1000.4).amount).toBe(3001);
  });

  it("is 0 without a plan", () => {
    expect(emergencyFundTarget(null, 2000)).toEqual({ stepKey: "keel", amount: 0 });
  });

  it("matches the target the Deck step shows", () => {
    const deck = computeMilestoneProgress(
      milestoneInput({ plan: planOn("deck"), monthlyEssentialsEstimate: 1000.4 })
    ).find((step) => step.key === "deck");
    expect(deck?.targetAmount).toBe(3001);
  });
});
