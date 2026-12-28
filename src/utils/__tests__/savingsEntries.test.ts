/** Repeating Savings add up month by month, and survive a stop or a change. */

import type { AssetAccount, BudgetEntry } from "../../types";
import { makeAssetAccount, makeBudgetEntry } from "../../__tests__/fixtures";
import { entriesForMonth, fulfilledMonthsByBill } from "../billFulfillment";
import { sumEmergencyFundEntries, sumUndecidedSavings, undecidedFiledAgainst } from "../emergencyFund";
import { applyMissedRecurringLinkedAccountContributions } from "../linkedAccountRecurring";
import { calculateNetWorthTotals } from "../netWorth";
import { leaveLinkedAccount, pastSavingsOnLink, savedAmount, savedMonths, splitPastSavings } from "../savingsEntries";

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
    // One that starts in a later month has saved nothing yet.
    expect(savedMonths(monthly({ date: "2026-08-01T12:00:00.000Z" }), none, JUNE_5)).toEqual([]);
    expect(savedMonths(monthly({ recurring: undefined }), none, JUNE_20)).toEqual(["2026-01"]);
  });
});

describe("totals", () => {
  const netWorth = (entries: BudgetEntry[], assetAccounts: AssetAccount[] = []) =>
    calculateNetWorthTotals({ entries, debts: [], savingsGoals: [], assetAccounts, now: JUNE_20 })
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

  it("leaves linked entries to their account", () => {
    expect(netWorth([monthly({ linkedAccountId: "a1" })])).toBe(0);
  });

  it("adds up Retirement and Investing only while no such account is tracked", () => {
    const investment = makeAssetAccount({ category: "investment", balance: 0 });
    const savings = makeAssetAccount({ category: "savings", balance: 0 });
    for (const category of ["Retirement", "Investing"] as const) {
      expect(netWorth([monthly({ category })])).toBe(600);
      expect(netWorth([monthly({ category })], [savings])).toBe(600);
      expect(netWorth([monthly({ category })], [investment])).toBe(100);
      expect(netWorth([monthly({ category })], [{ ...investment, deletedAt: "x" }])).toBe(600);
    }
    expect(netWorth([monthly()], [investment])).toBe(600);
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
    return splitPastSavings(original, updated, fulfilledMonthsByBill([original, ...others]), [], now);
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
    const result = splitPastSavings(original, { ...original, amount: 150 }, none, [], JUNE_20);
    expect(result?.next?.date.slice(0, 7)).toBe("2026-07");
  });

  it("doesn't ask when no past month is at stake or the whole entry is moved", () => {
    expect(split(monthly({ description: "New name" }))).toBeNull();
    expect(split(monthly({ amount: 150, category: "Grocery" }))).toBeNull();
    expect(split(monthly({ amount: 150, linkedAccountId: "a1" }))).toBeNull();
    const fresh = monthly({ date: "2026-06-01T12:00:00.000Z" });
    expect(splitPastSavings(fresh, null, none, [], JUNE_20)).toBeNull();
    expect(splitPastSavings(monthly({ category: "Grocery" }), null, none, [], JUNE_20)).toBeNull();
    expect(splitPastSavings(monthly({ recurring: undefined }), null, none, [], JUNE_20)).toBeNull();
  });
});

describe("splitPastSavings for Retirement", () => {
  it("asks only when the months add up in net worth", () => {
    const entry = monthly({ category: "Retirement" });
    const account = makeAssetAccount({ category: "retirement" });
    expect(splitPastSavings(entry, null, none, [], JUNE_20)?.keptTotal).toBe(600);
    // One month counted: keeping six one-off entries would raise net worth.
    expect(splitPastSavings(entry, null, none, [account], JUNE_20)).toBeNull();
    expect(splitPastSavings(entry, monthly({ amount: 150 }), none, [], JUNE_20)).toBeNull();
  });
});

describe("pastSavingsOnLink", () => {
  const linked = (over: Partial<BudgetEntry> = {}) => monthly({ linkedAccountId: "a1", ...over });

  it("settles every month due, so the catch-up can't add them again", () => {
    const past = pastSavingsOnLink(monthly(), linked(), [monthly()], JUNE_20);
    expect(past).toEqual({ total: 600, filedIds: [], lastAppliedMonth: "2026-06" });
    const saved = linked({ lastAppliedMonth: past!.lastAppliedMonth });
    const account = makeAssetAccount({ id: "a1", balance: 600 });
    expect(applyMissedRecurringLinkedAccountContributions([saved], [account], JUNE_20).changed).toBe(false);
    const july = applyMissedRecurringLinkedAccountContributions([saved], [account], new Date(2026, 6, 20, 12));
    expect(july.assetAccounts[0].balance).toBe(700);
  });

  it("leaves this month to the catch-up before its day", () => {
    expect(pastSavingsOnLink(monthly(), linked(), [monthly()], JUNE_5)).toEqual({
      total: 500,
      filedIds: [],
      lastAppliedMonth: "2026-05",
    });
  });

  it("links filed transactions along, once per month everywhere", () => {
    const entries = [
      monthly(),
      actual("2026-02"),
      actual("2026-03", { linkedAccountId: "a1" }),
      actual("2026-04", { fulfillsRecurringId: "other" }),
    ];
    const past = pastSavingsOnLink(monthly(), linked(), entries, JUNE_20)!;
    // Four projected months and February's real 130; March is in the account.
    expect(past).toMatchObject({ total: 530, filedIds: ["actual-2026-02"] });
    const after = entries.map((e) =>
      e.id === "rec" ? linked() : past.filedIds.includes(e.id) ? { ...e, linkedAccountId: "a1" } : e
    );
    expect(entriesForMonth(after, "2026-02").map((e) => e.id)).toEqual(["actual-2026-02"]);
    expect(entriesForMonth(after, "2026-05").map((e) => e.id)).toEqual(["rec"]);
  });

  it("settles this month when its transaction came early", () => {
    const entries = [monthly(), actual("2026-06")];
    expect(pastSavingsOnLink(monthly(), linked(), entries, JUNE_5)).toEqual({
      total: 630,
      filedIds: ["actual-2026-06"],
      lastAppliedMonth: "2026-06",
    });
  });

  it("asks about a filed transaction even in the entry's first month", () => {
    const date = "2026-06-01T12:00:00.000Z";
    const entries = [monthly({ date }), actual("2026-06")];
    expect(pastSavingsOnLink(monthly({ date }), linked({ date }), entries, JUNE_20)).toMatchObject({
      total: 130,
      lastAppliedMonth: "2026-06",
    });
  });

  it("isn't needed without a new link or past months", () => {
    expect(pastSavingsOnLink(linked(), linked({ linkedAccountId: "a2" }), [monthly()], JUNE_20)).toBeNull();
    expect(pastSavingsOnLink(monthly(), monthly(), [monthly()], JUNE_20)).toBeNull();
    expect(pastSavingsOnLink(monthly(), linked({ recurring: undefined }), [monthly()], JUNE_20)).toBeNull();
    const date = "2026-06-01T12:00:00.000Z";
    expect(pastSavingsOnLink(monthly({ date }), linked({ date }), [monthly()], JUNE_20)).toBeNull();
  });
});

describe("leaveLinkedAccount", () => {
  const accounts = [makeAssetAccount({ id: "a1", balance: 5000 }), makeAssetAccount({ id: "a2" })];
  const linked = monthly({ linkedAccountId: "a1", lastAppliedMonth: "2026-06", forEmergencyFund: undefined });
  const leave = (updated: BudgetEntry | null, others: BudgetEntry[] = [], original = linked) =>
    leaveLinkedAccount(original, updated, fulfilledMonthsByBill([original, ...others]), accounts, JUNE_20);
  const netWorth = (entries: BudgetEntry[], balance: number) =>
    calculateNetWorthTotals({
      entries,
      debts: [],
      savingsGoals: [],
      assetAccounts: [makeAssetAccount({ id: "a1", balance })],
      now: JUNE_20,
    }).netWorth;
  const withIds = (kept: Omit<BudgetEntry, "id">[]): BudgetEntry[] =>
    kept.map((entry, i) => ({ ...entry, id: `k${i}` }));

  it("keeps the balance or takes out every month on delete", () => {
    const result = leave(null);
    expect(result).toMatchObject({ asks: true, total: 600 });
    expect(result?.keep.deltas).toEqual([]);
    expect(result?.keep.kept).toHaveLength(6);
    expect(result?.keep.kept.every((e) => e.linkedAccountId === "a1" && !e.recurring)).toBe(true);
    expect(result?.all.deltas).toEqual([{ accountId: "a1", amount: -600 }]);
  });

  it("leaves filed transactions in the account", () => {
    const filed = actual("2026-02", { linkedAccountId: "a1" });
    expect(leave(null, [filed])?.all.deltas).toEqual([{ accountId: "a1", amount: -500 }]);
  });

  it("unlinks without changing net worth, whichever answer", () => {
    const updated = { ...linked, linkedAccountId: undefined };
    const result = leave(updated);
    const next = result?.keep.next as BudgetEntry;
    expect(next).toMatchObject({ date: expect.stringMatching(/^2026-07-15/), lastAppliedMonth: undefined });
    expect(netWorth([linked], 5000)).toBe(5000);
    expect(netWorth([next, ...withIds(result?.keep.kept ?? [])], 5000)).toBe(5000);
    expect(netWorth([result?.all.next as BudgetEntry], 5000 - 600)).toBe(5000);
  });

  it("shows every month of the budget once after unlinking", () => {
    const result = leave({ ...linked, linkedAccountId: undefined });
    const entries = [result?.keep.next as BudgetEntry, ...withIds(result?.keep.kept ?? [])];
    for (const month of ["2026-01", "2026-05", "2026-06", "2026-07"]) {
      expect(entriesForMonth(entries, month)).toHaveLength(1);
    }
  });

  it("starts a new account after the months kept in the old one", () => {
    const result = leave({ ...linked, linkedAccountId: "a2" });
    const next = result?.keep.next as BudgetEntry;
    expect(next.lastAppliedMonth).toBe("2026-06");
    const caughtUp = (now: Date) =>
      applyMissedRecurringLinkedAccountContributions([next], accounts, now).assetAccounts[1].balance -
      accounts[1].balance;
    expect(caughtUp(JUNE_20)).toBe(0);
    expect(caughtUp(new Date(2026, 6, 20, 12))).toBe(100);
    expect(result?.all.deltas).toEqual([
      { accountId: "a1", amount: -600 },
      { accountId: "a2", amount: 600 },
    ]);
  });

  it("moves only its own month out when also turned into a one-off", () => {
    const result = leave({ ...linked, linkedAccountId: undefined, recurring: undefined });
    expect(result?.keep.kept).toHaveLength(5);
    expect(result?.keep.deltas).toEqual([{ accountId: "a1", amount: -100 }]);
  });

  it("doesn't ask when only this month is at stake", () => {
    const fresh = monthly({ date: "2026-06-15T12:00:00.000Z", linkedAccountId: "a1", lastAppliedMonth: "2026-06" });
    expect(leave(null, [], fresh)).toMatchObject({ asks: false, all: { deltas: [{ amount: -100 }] } });
  });

  it("isn't needed while the entry stays, or without an account", () => {
    expect(leave({ ...linked, amount: 150 })).toBeNull();
    expect(leave(null, [], monthly())).toBeNull();
    expect(leave(null, [], { ...linked, linkedAccountId: "gone" })).toBeNull();
  });
});
