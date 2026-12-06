import {
  buildAnnualReport,
  buildAnnualCategoryBreakdown,
  filterBreakdownToMonth,
  summarizeYearForEntries,
  listReportYears,
  formatAnnualReportShareText,
  type AnnualReportInputs,
} from "../annualReport";
import {
  makeBudgetEntry,
  makePayment,
  makeNetWorthSnapshot,
} from "../../__tests__/fixtures";
import type { BudgetEntry, Payment, NetWorthSnapshot } from "../../types";

// All scenarios use a PAST calendar year (2025) so every month is counted and
// the report is deterministic regardless of when the suite runs. (For the
// current year the aggregator stops at the current month.)
const YEAR = 2025;

const entry = (over: Partial<BudgetEntry> = {}): BudgetEntry =>
  makeBudgetEntry({
    id: "e",
    date: "2025-03-15T12:00:00",
    recurring: false,
    ...over,
  });

const payment = (over: Partial<Payment> = {}): Payment =>
  makePayment({ id: "p", debtId: "d1", date: "2025-02-10T12:00:00", ...over });

const snapshot = (dayKey: string, netWorth: number): NetWorthSnapshot =>
  makeNetWorthSnapshot({
    dayKey,
    capturedAt: `${dayKey}T12:00:00.000Z`,
    totalAssets: netWorth,
    totalDebt: 0,
    netWorth,
  });

const baseInputs = (): AnnualReportInputs => ({
  entries: [
    entry({ id: "inc", type: "income", category: "Salary", amount: 5000, date: "2025-03-01T12:00:00" }),
    entry({ id: "food1", category: "Food", amount: 1000, date: "2025-03-10T12:00:00" }),
    entry({ id: "save", category: "Savings", amount: 2000, date: "2025-03-12T12:00:00" }), // reserve
    entry({ id: "food2", category: "Food", amount: 500, date: "2025-07-04T12:00:00" }),
  ],
  payments: [
    payment({ id: "pa", amount: 300, date: "2025-02-10T12:00:00" }),
    payment({ id: "pb", amount: 200, date: "2025-05-10T12:00:00" }),
    payment({ id: "old", amount: 999, date: "2024-12-31T12:00:00" }), // wrong year
    payment({ id: "zero", amount: 0, date: "2025-06-10T12:00:00" }), // non-positive
  ],
  snapshots: [
    snapshot("2024-12-31", 1000), // prior-year baseline
    snapshot("2025-02-01", 1500),
    snapshot("2025-11-01", 4000),
  ],
  limitsByMonth: {
    "2025-03": [{ category: "Food", monthlyLimit: 2000, updatedAt: "x" }], // 1000 <= 2000 -> under
    "2025-07": [{ category: "Food", monthlyLimit: 100, updatedAt: "x" }], // 500 > 100 -> over
  },
});

describe("buildAnnualReport", () => {
  it("totals income, expenses and net saved", () => {
    const r = buildAnnualReport(YEAR, baseInputs());
    expect(r.totalIncome).toBe(5000);
    expect(r.totalExpenses).toBe(3500); // 1000 + 2000 (reserve still an expense) + 500
    expect(r.netSaved).toBe(1500);
    expect(r.savingsRate).toBe(30); // 1500 / 5000
    expect(r.hasData).toBe(true);
  });

  it("separates reserve contributions from spending categories", () => {
    const r = buildAnnualReport(YEAR, baseInputs());
    expect(r.totalContributed).toBe(2000); // Savings
    // Reserve categories are excluded from the spending ranking
    expect(r.topCategories.map((c) => c.category)).not.toContain("Savings");
    expect(r.biggestCategory).toMatchObject({ category: "Food", amount: 1500 });
  });

  it("sums only positive debt payments dated within the year", () => {
    const r = buildAnnualReport(YEAR, baseInputs());
    expect(r.debtPaid).toBe(500); // 300 + 200; 2024 + zero excluded
    expect(r.paymentCount).toBe(2);
  });

  it("uses the last pre-year snapshot as the net-worth baseline", () => {
    const nw = buildAnnualReport(YEAR, baseInputs()).netWorth;
    expect(nw.start).toBe(1000); // 2024-12-31 baseline, not first in-year
    expect(nw.end).toBe(4000);
    expect(nw.change).toBe(3000);
    expect(nw.startDayKey).toBe("2024-12-31");
    expect(nw.endDayKey).toBe("2025-11-01");
  });

  it("falls back to the first in-year snapshot when no prior baseline exists", () => {
    const inputs = baseInputs();
    inputs.snapshots = [snapshot("2025-02-01", 1500), snapshot("2025-11-01", 4000)];
    const nw = buildAnnualReport(YEAR, inputs).netWorth;
    expect(nw.start).toBe(1500);
    expect(nw.change).toBe(2500);
  });

  it("counts months under budget only among months that have limits", () => {
    const r = buildAnnualReport(YEAR, baseInputs());
    expect(r.monthsWithLimits).toBe(2);
    expect(r.monthsUnderBudget).toBe(1); // March under, July over
  });

  it("builds a 12-month spending sparkline, Jan→Dec", () => {
    const r = buildAnnualReport(YEAR, baseInputs());
    expect(r.monthlySpending).toHaveLength(12);
    expect(r.monthlySpending[0]).toEqual({ label: "Jan", value: 0 });
    expect(r.monthlySpending[2]).toEqual({ label: "Mar", value: 3000 }); // 1000 + 2000
    expect(r.monthlySpending[6]).toEqual({ label: "Jul", value: 500 });
  });

  it("projects recurring entries across every month of a past year", () => {
    const inputs: AnnualReportInputs = {
      entries: [entry({ id: "rent", category: "Housing", amount: 100, date: "2025-01-01T12:00:00", recurring: true, recurrenceInterval: 1 })],
      payments: [],
      snapshots: [],
      limitsByMonth: {},
    };
    const r = buildAnnualReport(YEAR, inputs);
    expect(r.totalExpenses).toBe(1200); // 100 × 12 months
  });

  it("reports no data and a null savings rate for an empty year", () => {
    const r = buildAnnualReport(YEAR, {
      entries: [],
      payments: [],
      snapshots: [],
      limitsByMonth: {},
    });
    expect(r.hasData).toBe(false);
    expect(r.savingsRate).toBeNull();
    expect(r.biggestCategory).toBeNull();
    expect(r.netWorth.change).toBeNull();
  });

  it("caps top categories at five, highest first", () => {
    const inputs: AnnualReportInputs = {
      entries: [
        entry({ id: "a", category: "Food", amount: 600 }),
        entry({ id: "b", category: "Housing", amount: 500 }),
        entry({ id: "c", category: "Transport", amount: 400 }),
        entry({ id: "d", category: "Health", amount: 300 }),
        entry({ id: "e2", category: "Entertainment", amount: 200 }),
        entry({ id: "f", category: "Shopping", amount: 100 }),
      ],
      payments: [],
      snapshots: [],
      limitsByMonth: {},
    };
    const top = buildAnnualReport(YEAR, inputs).topCategories;
    expect(top).toHaveLength(5);
    expect(top[0].category).toBe("Food");
    expect(top.map((c) => c.category)).not.toContain("Shopping"); // smallest dropped
  });
});

describe("listReportYears", () => {
  it("always includes the current year and sorts newest first", () => {
    // Freeze the clock so the "current year" assertion checks a real,
    // independently-known expected value instead of recomputing
    // `new Date().getFullYear()` the same way the source does (which would
    // pass even if the source's current-year logic were broken).
    jest.useFakeTimers().setSystemTime(new Date(2026, 5, 1));
    try {
      const years = listReportYears({
        entries: [entry({ date: "2023-05-01T12:00:00" })],
        payments: [payment({ date: "2021-01-01T12:00:00" })],
        snapshots: [snapshot("2022-06-01", 0)],
      });
      expect(years).toContain(2026);
      expect(years).toContain(2023);
      expect(years).toContain(2022);
      expect(years).toContain(2021);
      // sorted descending
      expect([...years].sort((a, b) => b - a)).toEqual(years);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("formatAnnualReportShareText", () => {
  const fmt = (n: number) => `$${n}`;

  it("renders aggregates only (no category amounts, no PII fields)", () => {
    const data = buildAnnualReport(YEAR, baseInputs());
    const text = formatAnnualReportShareText(data, fmt);
    expect(text).toContain("My 2025 BudgetArk Report");
    expect(text).toContain("Debt paid: $500");
    expect(text).toContain("Set aside: $2000");
    expect(text).toContain("Savings rate: 30%");
    expect(text).toContain("Months under budget: 1/2");
    expect(text).toContain("Top category: Food");
    // the category name appears, but never its dollar amount
    expect(text).not.toContain("$1500");
  });

  it("shows a signed net-worth line for a gain", () => {
    const data = buildAnnualReport(YEAR, baseInputs());
    const text = formatAnnualReportShareText(data, fmt);
    expect(text).toContain("Net worth: +$3000");
  });

  it("omits optional lines when their data is absent", () => {
    const data = buildAnnualReport(YEAR, {
      entries: [],
      payments: [],
      snapshots: [],
      limitsByMonth: {},
    });
    const text = formatAnnualReportShareText(data, fmt);
    expect(text).not.toContain("Savings rate");
    expect(text).not.toContain("Months under budget");
    expect(text).not.toContain("Top category");
    expect(text).not.toContain("Net worth");
  });
});

describe("buildAnnualReport - full category list", () => {
  it("lists every category with its share and monthly average", () => {
    const r = buildAnnualReport(YEAR, {
      ...baseInputs(),
      entries: [
        entry({ id: "a", category: "Food", amount: 900 }),
        entry({ id: "b", category: "Tech", amount: 300 }),
        entry({ id: "s", category: "Savings", amount: 5000 }), // reserve: not listed
      ],
    });
    expect(r.categories).toEqual([
      { category: "Food", amount: 900, share: 75, monthlyAverage: 75, previousAmount: null },
      { category: "Tech", amount: 300, share: 25, monthlyAverage: 25, previousAmount: null },
    ]);
  });

  it("keeps categories past the top five", () => {
    const names = ["Food", "Tech", "Shopping", "Transport", "Health", "Entertainment", "Housing"];
    const r = buildAnnualReport(YEAR, {
      ...baseInputs(),
      entries: names.map((category, i) =>
        entry({ id: `c${i}`, category: category as BudgetEntry["category"], amount: 100 * (i + 1) })
      ),
    });
    expect(r.topCategories).toHaveLength(5);
    expect(r.categories).toHaveLength(7);
  });
});

describe("buildAnnualCategoryBreakdown", () => {
  const techEntries = (): BudgetEntry[] => [
    // A monthly subscription that started in March: 10 months of 2025.
    entry({ id: "claude", category: "Tech", amount: 20, description: "Claude", recurring: true, date: "2025-03-05T12:00:00" }),
    // Bank imports of one store with noisy descriptions.
    entry({ id: "bb1", category: "Tech", amount: 80, description: "BEST BUY #1234", date: "2025-04-02T12:00:00" }),
    entry({ id: "bb2", category: "Tech", amount: 40, description: "Best Buy #0456", date: "2025-09-20T12:00:00" }),
    entry({ id: "bb3", category: "Tech", amount: 10, description: "Best Buy #0456", date: "2025-10-01T12:00:00" }),
    // No description at all.
    entry({ id: "blank", category: "Tech", amount: 15, date: "2025-06-01T12:00:00" }),
    // Other category / other year / income: never counted.
    entry({ id: "food", category: "Food", amount: 999, description: "Claude", date: "2025-06-01T12:00:00" }),
    entry({ id: "old", category: "Tech", amount: 999, description: "Old laptop", date: "2024-06-01T12:00:00" }),
    entry({ id: "pay", type: "income", category: "Salary", amount: 5000, date: "2025-03-01T12:00:00" }),
  ];

  it("groups a category's spending by name, biggest first", () => {
    const b = buildAnnualCategoryBreakdown(YEAR, techEntries(), "Tech");
    expect(b.groups.map((g) => [g.label, g.amount, g.count])).toEqual([
      ["Claude", 200, 10],
      ["Best Buy #0456", 130, 3], // most-used spelling labels the group
      ["", 15, 1],
    ]);
    expect(b.groups[2].key).toBe("");
  });

  it("splits recurring from one-time spending", () => {
    const b = buildAnnualCategoryBreakdown(YEAR, techEntries(), "Tech");
    expect(b.amount).toBe(345);
    expect(b.recurringAmount).toBe(200);
    expect(b.oneOffAmount).toBe(145);
    expect(b.groups[0].recurringAmount).toBe(200);
    expect(b.groups[1].recurringAmount).toBe(0);
  });

  it("matches the category total the report shows", () => {
    const entries = techEntries();
    const report = buildAnnualReport(YEAR, { ...baseInputs(), entries });
    const tech = report.categories.find((c) => c.category === "Tech");
    expect(tech?.amount).toBe(buildAnnualCategoryBreakdown(YEAR, entries, "Tech").amount);
  });

  it("lists a group's entries newest first, one line per recurring month", () => {
    const b = buildAnnualCategoryBreakdown(YEAR, techEntries(), "Tech");
    expect(b.groups[1].lines.map((l) => l.entryId)).toEqual(["bb3", "bb2", "bb1"]);
    expect(b.groups[1].lines[0]).toMatchObject({
      monthKey: "2025-10",
      date: "2025-10-01T12:00:00",
      recurring: false,
    });
    const claude = b.groups[0].lines;
    expect(claude[0]).toMatchObject({ entryId: "claude", monthKey: "2025-12", date: null, recurring: true });
    expect(claude[claude.length - 1].monthKey).toBe("2025-03");
  });

  it("counts the actual charge logged for a bill as recurring, replacing the estimate", () => {
    const b = buildAnnualCategoryBreakdown(
      YEAR,
      [
        entry({ id: "bill", category: "Tech", amount: 20, description: "Claude", recurring: true, date: "2025-11-05T12:00:00" }),
        entry({ id: "actual", category: "Tech", amount: 23, description: "Claude", fulfillsRecurringId: "bill", date: "2025-12-06T12:00:00" }),
      ],
      "Tech"
    );
    // November estimate (20) + December actual (23), not 20 + 20 + 23.
    expect(b.amount).toBe(43);
    expect(b.recurringAmount).toBe(43);
    expect(b.groups).toHaveLength(1);
  });

  it("nets a refund against its group", () => {
    const b = buildAnnualCategoryBreakdown(
      YEAR,
      [
        entry({ id: "buy", category: "Tech", amount: 100, description: "Best Buy" }),
        entry({ id: "back", type: "income", refund: true, category: "Tech", amount: 30, description: "Best Buy", date: "2025-04-01T12:00:00" }),
      ],
      "Tech"
    );
    expect(b.amount).toBe(70);
    expect(b.groups[0].lines.map((l) => l.amount)).toEqual([-30, 100]);
  });

  it("is empty for a category with no spending", () => {
    const b = buildAnnualCategoryBreakdown(YEAR, techEntries(), "Pets");
    expect(b).toMatchObject({ amount: 0, recurringAmount: 0, oneOffAmount: 0, groups: [] });
  });
});

describe("year-over-year comparison", () => {
  it("is null when the previous year has no budget data", () => {
    const entries = [entry({ id: "a", category: "Tech", amount: 300 })];
    expect(buildAnnualReport(YEAR, { ...baseInputs(), entries }).categories[0].previousAmount).toBeNull();
    expect(buildAnnualCategoryBreakdown(YEAR, entries, "Tech").previousAmount).toBeNull();
  });

  it("reports the previous year's total for the category", () => {
    const entries = [
      entry({ id: "now", category: "Tech", amount: 569 }),
      entry({ id: "then1", category: "Tech", amount: 300, date: "2024-02-01T12:00:00" }),
      entry({ id: "then2", category: "Tech", amount: 59, date: "2024-11-01T12:00:00" }),
      entry({ id: "food", category: "Food", amount: 40, date: "2024-05-01T12:00:00" }),
    ];
    const tech = buildAnnualReport(YEAR, { ...baseInputs(), entries }).categories.find(
      (c) => c.category === "Tech"
    );
    expect(tech?.previousAmount).toBe(359);
    expect(buildAnnualCategoryBreakdown(YEAR, entries, "Tech").previousAmount).toBe(359);
  });

  it("is 0, not null, for a category that is new this year", () => {
    const entries = [
      entry({ id: "now", category: "Tech", amount: 100 }),
      entry({ id: "food", category: "Food", amount: 40, date: "2024-05-01T12:00:00" }),
    ];
    expect(buildAnnualCategoryBreakdown(YEAR, entries, "Tech").previousAmount).toBe(0);
  });

  it("compares a part-way current year with the same months of last year", () => {
    jest.useFakeTimers().setSystemTime(new Date("2025-03-20T12:00:00"));
    try {
      const entries = [
        entry({ id: "now", category: "Tech", amount: 100, date: "2025-02-01T12:00:00" }),
        entry({ id: "early", category: "Tech", amount: 70, date: "2024-03-30T12:00:00" }),
        entry({ id: "late", category: "Tech", amount: 900, date: "2024-08-01T12:00:00" }), // after March
      ];
      const b = buildAnnualCategoryBreakdown(2025, entries, "Tech");
      expect(b.monthsCounted).toBe(3);
      expect(b.previousAmount).toBe(70);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("month strip and month filter", () => {
  const entries = (): BudgetEntry[] => [
    entry({ id: "sub", category: "Tech", amount: 20, description: "Claude", recurring: true, date: "2025-03-05T12:00:00" }),
    entry({ id: "bb1", category: "Tech", amount: 80, description: "Best Buy", date: "2025-04-02T12:00:00" }),
    entry({ id: "bb2", category: "Tech", amount: 40, description: "Best Buy", date: "2025-09-20T12:00:00" }),
  ];

  it("gives twelve monthly totals that add up to the category", () => {
    const b = buildAnnualCategoryBreakdown(YEAR, entries(), "Tech");
    expect(b.monthly).toEqual([0, 0, 20, 100, 20, 20, 20, 20, 60, 20, 20, 20]);
    expect(b.monthly.reduce((sum, n) => sum + n, 0)).toBe(b.amount);
    expect(b.monthsCounted).toBe(12);
    expect(b.monthKey).toBeNull();
  });

  it("narrows totals, split and groups to one month", () => {
    const year = buildAnnualCategoryBreakdown(YEAR, entries(), "Tech");
    const april = filterBreakdownToMonth(year, "2025-04");
    expect(april.monthKey).toBe("2025-04");
    expect(april.amount).toBe(100);
    expect(april.recurringAmount).toBe(20);
    expect(april.oneOffAmount).toBe(80);
    expect(april.groups.map((g) => [g.label, g.amount, g.count])).toEqual([
      ["Best Buy", 80, 1],
      ["Claude", 20, 1],
    ]);
    // The strip still describes the whole year.
    expect(april.monthly).toEqual(year.monthly);
  });

  it("drops groups with nothing in the month", () => {
    const year = buildAnnualCategoryBreakdown(YEAR, entries(), "Tech");
    const may = filterBreakdownToMonth(year, "2025-05");
    expect(may.groups.map((g) => g.label)).toEqual(["Claude"]);
    expect(filterBreakdownToMonth(year, "2025-01").groups).toEqual([]);
  });
});

describe("summarizeYearForEntries", () => {
  const entries = (): BudgetEntry[] => [
    entry({ id: "sub", category: "Tech", amount: 20, description: "Claude", recurring: true, date: "2025-03-05T12:00:00" }),
    entry({ id: "one", category: "Tech", amount: 80, description: "Claude credits", date: "2025-04-02T12:00:00" }),
    entry({ id: "old", category: "Tech", amount: 500, description: "Claude", date: "2024-04-02T12:00:00" }),
    entry({ id: "other", category: "Food", amount: 999, date: "2025-04-02T12:00:00" }),
    entry({ id: "pay", type: "income", category: "Salary", amount: 1000, date: "2025-05-01T12:00:00" }),
    entry({ id: "back", type: "income", refund: true, category: "Tech", amount: 30, date: "2025-06-01T12:00:00" }),
  ];

  it("counts a recurring match once per month and one-offs once", () => {
    const s = summarizeYearForEntries(YEAR, entries(), new Set(["sub", "one"]));
    expect(s).toEqual({ year: YEAR, spent: 280, spentCount: 11, earned: 0, earnedCount: 0 });
  });

  it("ignores matches dated in another year and entries not matched", () => {
    const s = summarizeYearForEntries(YEAR, entries(), new Set(["old"]));
    expect(s.spent).toBe(0);
    expect(s.spentCount).toBe(0);
  });

  it("keeps earned income apart and nets refunds against spending", () => {
    const s = summarizeYearForEntries(YEAR, entries(), new Set(["one", "pay", "back"]));
    expect(s).toMatchObject({ spent: 50, spentCount: 2, earned: 1000, earnedCount: 1 });
  });

  it("is all zeros for an empty match set", () => {
    expect(summarizeYearForEntries(YEAR, entries(), new Set())).toEqual({
      year: YEAR, spent: 0, spentCount: 0, earned: 0, earnedCount: 0,
    });
  });
});
