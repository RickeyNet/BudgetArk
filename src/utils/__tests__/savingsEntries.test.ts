/** Repeating Savings add up month by month, and survive a stop or a change. */

import type { BudgetEntry } from "../../types";
import { makeBudgetEntry } from "../../__tests__/fixtures";
import { fulfilledMonthsByBill } from "../billFulfillment";
import { sumEmergencyFundEntries, sumUndecidedSavings, undecidedFiledAgainst } from "../emergencyFund";
import { calculateNetWorthTotals } from "../netWorth";
import { savedAmount, savedMonths, splitPastSavings } from "../savingsEntries";

const JUNE_20 = new Date(2026, 5, 20, 12);
const JUNE_5 = new Date(2026, 5, 5, 12);

const monthly = (over: Partial<BudgetEntry> = {}): BudgetEntry =>
  makeBudgetEntry({
    id: "rec",
    category: "Savings",
    amount: 100,
    date: "2026-01-15T12:00:00.000Z",
    recurring: true,
    forEmergencyFund: true,
    ...over,
  });

const actual = (month: string, over: Partial<BudgetEntry> = {}): BudgetEntry =>
  makeBudgetEntry({
    id: `actual-${month}`,
    category: "Savings",
    amount: 130,
    date: `${month}-16T12:00:00.000Z`,
    fulfillsRecurringId: "rec",
    forEmergencyFund: true,
    ...over,
  });

const none = new Map<string, Set<string>>();

describe("savedMonths", () => {
  it("counts every month that has come due", () => {
    expect(savedAmount(monthly(), none, JUNE_20)).toBe(600);
    // The 15th of June hasn't come yet.
    expect(savedAmount(monthly(), none, JUNE_5)).toBe(500);
  });

  it("follows the interval", () => {
    expect(savedMonths(monthly({ recurrenceInterval: 3 }), none, JUNE_20)).toEqual([
      "2026-01",
      "2026-04",
    ]);
  });

  it("counts a day-31 entry at the end of a shorter month", () => {
    const entry = monthly({ date: "2026-05-31T12:00:00.000Z" });
    expect(savedMonths(entry, none, new Date(2026, 5, 29, 12))).toEqual(["2026-05"]);
    expect(savedMonths(entry, none, new Date(2026, 5, 30, 12))).toEqual(["2026-05", "2026-06"]);
  });

  it("counts the first month at once, like a one-off entry", () => {
    expect(savedMonths(monthly({ date: "2026-06-25T12:00:00.000Z" }), none, JUNE_5)).toEqual(["2026-06"]);
    expect(savedMonths(monthly({ date: "2026-08-01T12:00:00.000Z" }), none, JUNE_5)).toEqual(["2026-08"]);
    expect(savedMonths(monthly({ recurring: undefined }), none, JUNE_20)).toEqual(["2026-01"]);
  });
});

describe("totals", () => {
  const netWorth = (entries: BudgetEntry[]) =>
    calculateNetWorthTotals({ entries, debts: [], savingsGoals: [], assetAccounts: [], now: JUNE_20 })
      .netWorth;

  it("counts a filed transaction instead of its month, never both", () => {
    const entries = [monthly(), actual("2026-02")];
    expect(sumEmergencyFundEntries(entries, JUNE_20)).toBe(630);
    expect(netWorth(entries)).toBe(630);
  });

  it("adds a transaction that wasn't filed against the entry", () => {
    const entries = [monthly(), actual("2026-02", { fulfillsRecurringId: undefined })];
    expect(sumEmergencyFundEntries(entries, JUNE_20)).toBe(730);
  });

  it("offers undecided repeating savings at what they add up to", () => {
    expect(sumUndecidedSavings([monthly({ forEmergencyFund: undefined })], JUNE_20)).toBe(600);
  });

  it("leaves linked entries and other reserve categories as they were", () => {
    expect(netWorth([monthly({ linkedAccountId: "a1" })])).toBe(0);
    expect(netWorth([monthly({ category: "Retirement" })])).toBe(100);
  });
});

describe("undecidedFiledAgainst", () => {
  it("finds the undecided transactions to mark along with the repeating entry", () => {
    const entries = [
      monthly(),
      actual("2026-02", { forEmergencyFund: undefined }),
      actual("2026-03", { forEmergencyFund: false }),
      actual("2026-04"),
      actual("2025-12", { forEmergencyFund: undefined }),
      actual("2026-05", { forEmergencyFund: undefined, fulfillsRecurringId: "other" }),
    ];
    expect(undecidedFiledAgainst(entries, monthly())).toEqual(["actual-2026-02"]);
    expect(undecidedFiledAgainst(entries, monthly({ forEmergencyFund: undefined }))).toEqual([]);
  });
});

describe("splitPastSavings", () => {
  const split = (updated: BudgetEntry | null, others: BudgetEntry[] = [], now = JUNE_20) => {
    const original = monthly({
      attachments: [],
      externalTxId: "tx",
      source: "bank",
      paymentUrl: "https://example.com",
      isPrivate: true,
    });
    return splitPastSavings(original, updated, fulfilledMonthsByBill([original, ...others]), now);
  };
  const fundOf = (entries: Omit<BudgetEntry, "id">[]) =>
    sumEmergencyFundEntries(entries.map((e, i) => ({ ...e, id: `k${i}` })), JUNE_20);

  it("keeps every saved month as an ordinary entry on delete", () => {
    const result = split(null);
    expect(result).toMatchObject({ keptTotal: 600, next: null });
    expect(result?.kept.map((e) => e.date.slice(0, 10))).toEqual([
      "2026-01-15", "2026-02-15", "2026-03-15", "2026-04-15", "2026-05-15", "2026-06-15",
    ]);
    expect(fundOf(result!.kept)).toBe(600);
    const [first] = result!.kept;
    expect(first).toMatchObject({ isPrivate: true, forEmergencyFund: true, amount: 100 });
    for (const key of ["id", "recurring", "attachments", "externalTxId", "source", "paymentUrl"]) {
      expect(first).not.toHaveProperty(key);
    }
  });

  it("doesn't copy a month a real transaction already covers", () => {
    const result = split(null, [actual("2026-02")]);
    expect(result?.kept.map((e) => e.date.slice(0, 7))).not.toContain("2026-02");
    expect(result?.keptTotal).toBe(500);
  });

  it("leaves the fund unchanged when repeat is turned off", () => {
    const stopped = monthly({ recurring: undefined });
    const result = split(stopped);
    expect(result?.next).toEqual(stopped);
    expect(result?.kept).toHaveLength(5);
    expect(result?.keptTotal).toBe(600);
    expect(fundOf([stopped, ...result!.kept])).toBe(600);
  });

  it("starts a new amount this month and keeps the old one before it", () => {
    const result = split(monthly({ amount: 150 }));
    expect(result?.next).toMatchObject({ amount: 150, date: "2026-06-15T12:00:00.000Z" });
    expect(result?.keptTotal).toBe(500);
    expect(fundOf([result!.next!, ...result!.kept])).toBe(650);
  });

  it("starts a quarterly change on its next cycle month", () => {
    const original = monthly({ recurrenceInterval: 3 });
    const result = splitPastSavings(original, { ...original, amount: 150 }, none, JUNE_20);
    expect(result?.next?.date.slice(0, 7)).toBe("2026-07");
  });

  it("doesn't ask when no past month is at stake or the whole entry is moved", () => {
    expect(split(monthly({ description: "New name" }))).toBeNull();
    expect(split(monthly({ amount: 150, category: "Grocery" }))).toBeNull();
    expect(split(monthly({ amount: 150, linkedAccountId: "a1" }))).toBeNull();
    const fresh = monthly({ date: "2026-06-01T12:00:00.000Z" });
    expect(splitPastSavings(fresh, null, none, JUNE_20)).toBeNull();
    expect(splitPastSavings(monthly({ category: "Grocery" }), null, none, JUNE_20)).toBeNull();
    expect(splitPastSavings(monthly({ recurring: undefined }), null, none, JUNE_20)).toBeNull();
  });
});
