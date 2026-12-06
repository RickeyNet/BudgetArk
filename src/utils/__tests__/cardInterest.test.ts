/**
 * BudgetArk - Card interest tests
 * File: src/utils/__tests__/cardInterest.test.ts
 *
 * Pins what counts as an interest charge, that a bank line is recorded
 * once, that bank and typed figures for one month are never added
 * together, and the verdict a card gets.
 */

import {
  interestBetween,
  isInterestCharge,
  manualInterestId,
  planInterestSync,
  setManualInterest,
  summarizeInterest,
  type InterestRecord,
  type InterestTransaction,
} from "../cardInterest";

const NOW = new Date(2026, 11, 5, 12);
const tx = (over: Partial<InterestTransaction>): InterestTransaction => ({
  key: "k1",
  externalAccountId: "a1",
  postedAt: "2026-12-02T12:00:00Z",
  amount: -42.5,
  description: "INTEREST CHARGE ON PURCHASES",
  pending: false,
  ...over,
});
const accounts = [{ externalAccountId: "a1", debtId: "d1" }];
const debt = { id: "d1", balance: 2400, rate: 24, minPayment: 60 };

describe("isInterestCharge", () => {
  it("recognises issuer wording and ignores look-alikes", () => {
    expect(isInterestCharge("PURCHASE INTEREST CHARGE")).toBe(true);
    expect(isInterestCharge("Interest Charged on Cash Advances")).toBe(true);
    expect(isInterestCharge("FINANCE CHARGE")).toBe(true);
    expect(isInterestCharge("INTEREST PAID")).toBe(false);
    expect(isInterestCharge("Pinterest Ads")).toBe(false);
    expect(isInterestCharge("INTEREST CHARGE REFUND")).toBe(false);
  });
});

describe("planInterestSync", () => {
  it("records a posted interest line once, as a positive amount", () => {
    const first = planInterestSync({ records: [], accounts, transactions: [tx({})] });
    expect(first.changed).toBe(true);
    expect(first.records).toEqual([
      { id: "k1", debtId: "d1", date: "2026-12-02", amount: 42.5, source: "bank" },
    ]);
    const again = planInterestSync({ records: first.records, accounts, transactions: [tx({})] });
    expect(again.changed).toBe(false);
    expect(again.records).toHaveLength(1);
  });

  it("skips pending rows, refunds, other charges and unlinked accounts", () => {
    const plan = planInterestSync({
      records: [],
      accounts,
      transactions: [
        tx({ key: "p", pending: true }),
        tx({ key: "r", amount: 42.5 }),
        tx({ key: "c", description: "COFFEE SHOP" }),
        tx({ key: "u", externalAccountId: "other" }),
      ],
    });
    expect(plan.changed).toBe(false);
  });

  it("replaces a typed amount for a month the bank reports", () => {
    const typed = setManualInterest([], "d1", "2026-12", 40);
    const plan = planInterestSync({ records: typed, accounts, transactions: [tx({})] });
    expect(plan.records).toHaveLength(1);
    expect(plan.records[0].source).toBe("bank");
  });
});

describe("setManualInterest", () => {
  it("sets, replaces and clears one amount per month", () => {
    let records = setManualInterest([], "d1", "2026-11", 30);
    records = setManualInterest(records, "d1", "2026-11", 35);
    expect(records).toEqual([
      {
        id: manualInterestId("d1", "2026-11"),
        debtId: "d1",
        date: "2026-11-01",
        amount: 35,
        source: "manual",
      },
    ]);
    expect(setManualInterest(records, "d1", "2026-11", 0)).toEqual([]);
  });

  it("refuses a bad month and a month the bank already reported", () => {
    expect(setManualInterest([], "d1", "2026-13", 5)).toEqual([]);
    const bank: InterestRecord[] = [
      { id: "k1", debtId: "d1", date: "2026-12-02", amount: 42.5, source: "bank" },
    ];
    expect(setManualInterest(bank, "d1", "2026-12", 10)).toEqual(bank);
  });
});

describe("summarizeInterest", () => {
  const records: InterestRecord[] = [
    { id: "a", debtId: "d1", date: "2026-12-02", amount: 42.5, source: "bank" },
    { id: "b", debtId: "d1", date: "2026-10-01", amount: 30, source: "manual" },
    { id: "c", debtId: "d1", date: "2025-12-02", amount: 20, source: "bank" },
    { id: "d", debtId: "other", date: "2026-12-02", amount: 99, source: "bank" },
  ];

  it("totals this month, this year and everything, for this card only", () => {
    const summary = summarizeInterest(debt, records, NOW);
    expect(summary).toMatchObject({
      thisMonth: 42.5,
      thisYear: 72.5,
      total: 92.5,
      estimatedMonthly: 48,
      hasBank: true,
      hasManual: true,
      verdict: "paying",
    });
    expect(summary.months.map((m) => m.key)).toEqual([
      "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
    ]);
    expect(summary.months[3].amount).toBe(30);
  });

  it("gives each situation its verdict", () => {
    expect(summarizeInterest(debt, [], NOW).verdict).toBe("noneRecorded");
    expect(summarizeInterest({ ...debt, balance: 0 }, [], NOW).verdict).toBe("clear");
    expect(summarizeInterest({ ...debt, rate: 0 }, [], NOW).verdict).toBe("clear");
    expect(summarizeInterest({ ...debt, minPayment: 40 }, records, NOW).verdict).toBe(
      "underwater"
    );
  });

  it("sums a card's fee year", () => {
    expect(
      interestBetween(records, "d1", new Date(2026, 0, 1), new Date(2026, 11, 31))
    ).toBe(72.5);
  });
});
