// BudgetArk - Emergency Fund Resolution tests
//
// Pins the linked-accounts-over-goal resolution that Bridge, Budget, Charts,
// net worth, achievements, and the spreadsheet export all share.

import {
  getEmergencyFundSource,
  resolveEmergencyFundAmount,
  resolveEmergencyFundGoal,
  fundSavingsNotice,
  isUndecidedSavingsEntry,
  sumEmergencyFundEntries,
  withFundTarget,
} from "../emergencyFund";
import type { AssetAccount, BudgetEntry, SavingsGoal } from "../../types";

const efGoal = (over: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id: "g1",
  name: "Emergency Fund",
  category: "emergency_fund",
  targetAmount: 1000,
  currentAmount: 250,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

const account = (over: Partial<AssetAccount> = {}): AssetAccount => ({
  id: "a1",
  name: "HYSA",
  category: "savings",
  balance: 500,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("getEmergencyFundSource", () => {
  it("is not linked when no account carries the flag", () => {
    const source = getEmergencyFundSource([account()]);
    expect(source).toEqual({ linked: false, accounts: [], linkedAmount: 0 });
  });

  it("sums the balances of all designated live accounts", () => {
    const a = account({ id: "a1", balance: 500, isEmergencyFund: true });
    const b = account({ id: "a2", balance: 250.5, isEmergencyFund: true });
    const c = account({ id: "a3", balance: 9999 });
    const source = getEmergencyFundSource([a, b, c]);
    expect(source.linked).toBe(true);
    expect(source.accounts).toEqual([a, b]);
    expect(source.linkedAmount).toBe(750.5);
  });

  it("ignores tombstoned accounts even when flagged", () => {
    const dead = account({
      isEmergencyFund: true,
      deletedAt: "2026-02-01T00:00:00.000Z",
    });
    expect(getEmergencyFundSource([dead]).linked).toBe(false);
  });

  it("treats a non-boolean truthy flag as not designated", () => {
    const smuggled = account({
      isEmergencyFund: "yes" as unknown as boolean,
    });
    expect(getEmergencyFundSource([smuggled]).linked).toBe(false);
  });
});

describe("resolveEmergencyFundAmount", () => {
  it("prefers the linked-account total over the goal amount", () => {
    const linked = account({ balance: 1200, isEmergencyFund: true });
    expect(resolveEmergencyFundAmount([efGoal()], [linked], [])).toBe(1200);
  });

  it("falls back to the emergency-fund goal when nothing is linked", () => {
    expect(resolveEmergencyFundAmount([efGoal()], [account()], [])).toBe(250);
  });

  it("returns 0 with no goal and no linked accounts", () => {
    expect(resolveEmergencyFundAmount([], [], [])).toBe(0);
  });

  it("skips a tombstoned emergency-fund goal", () => {
    const dead = efGoal({ deletedAt: "2026-02-01T00:00:00.000Z" });
    expect(resolveEmergencyFundAmount([dead], [], [])).toBe(0);
  });
});

const entry = (over: Partial<BudgetEntry> = {}): BudgetEntry => ({
  id: "e1",
  type: "expense",
  category: "Savings",
  amount: 100,
  date: "2026-03-01",
  createdAt: "2026-03-01T00:00:00.000Z",
  updatedAt: "2026-03-01T00:00:00.000Z",
  ...over,
});

describe("sumEmergencyFundEntries", () => {
  it("counts only Savings expenses the user marked", () => {
    expect(
      sumEmergencyFundEntries([
        entry({ amount: 100, forEmergencyFund: true }),
        entry({ id: "e2", amount: 50 }),
        entry({ id: "e3", amount: 70, forEmergencyFund: false }),
        entry({ id: "e4", category: "Retirement", amount: 999, forEmergencyFund: true }),
        entry({ id: "e5", type: "income", amount: 999, forEmergencyFund: true }),
        // Already inside an account's balance.
        entry({ id: "e6", amount: 999, forEmergencyFund: true, linkedAccountId: "a1" }),
      ])
    ).toBe(100);
    expect(sumEmergencyFundEntries([])).toBe(0);
  });
});

describe("isUndecidedSavingsEntry", () => {
  it("is true only for unlinked Savings nobody was asked about", () => {
    expect(isUndecidedSavingsEntry(entry())).toBe(true);
    expect(isUndecidedSavingsEntry(entry({ forEmergencyFund: false }))).toBe(false);
    expect(isUndecidedSavingsEntry(entry({ forEmergencyFund: true }))).toBe(false);
    expect(isUndecidedSavingsEntry(entry({ linkedAccountId: "a1" }))).toBe(false);
    expect(isUndecidedSavingsEntry(entry({ category: "Grocery" }))).toBe(false);
  });
});

describe("resolveEmergencyFundAmount with entries", () => {
  const marked = entry({ amount: 450, forEmergencyFund: true });
  it("adds marked entries to the goal, and never goes below zero", () => {
    expect(resolveEmergencyFundAmount([efGoal({ currentAmount: 50 })], [], [marked])).toBe(500);
    expect(resolveEmergencyFundAmount([], [], [entry({ amount: 450 })])).toBe(0);
    expect(resolveEmergencyFundAmount([], [], [{ ...marked, amount: -20 }])).toBe(0);
  });
  it("ignores entries when accounts are designated", () => {
    expect(
      resolveEmergencyFundAmount([], [account({ isEmergencyFund: true, balance: 800 })], [marked])
    ).toBe(800);
  });
});

describe("resolveEmergencyFundGoal", () => {
  const resolve = (over: Partial<Parameters<typeof resolveEmergencyFundGoal>[0]> = {}) =>
    resolveEmergencyFundGoal({
      savingsGoals: [],
      assetAccounts: [],
      fundTarget: 0,
      markedSavings: 0,
      ...over,
    });

  it("is null when there is no goal, no Keel target, and no savings yet", () => {
    expect(resolve()).toBeNull();
  });

  it("adds marked entries to the explicit goal and shows the live Keel target", () => {
    const goal = efGoal({ targetAmount: 1200, currentAmount: 300 });
    expect(
      resolve({ savingsGoals: [goal], fundTarget: 2000, markedSavings: 42 })
    ).toMatchObject({ id: "g1", targetAmount: 2000, currentAmount: 342 });
    expect(goal.targetAmount).toBe(1200);
    // No plan loaded: the stored target is all there is.
    expect(resolve({ savingsGoals: [goal] })).toEqual(goal);
  });

  it("synthesises a goal from the Keel target + Savings reserve", () => {
    expect(resolve({ fundTarget: 3000, markedSavings: 450 })).toMatchObject({
      id: "__keel_ef__",
      category: "emergency_fund",
      targetAmount: 3000,
      currentAmount: 450,
    });
    // Either side alone is enough for the fund to appear.
    expect(resolve({ markedSavings: 10 })?.currentAmount).toBe(10);
    expect(resolve({ fundTarget: 10 })?.targetAmount).toBe(10);
  });

  it("linked mode overlays the designated accounts' total, keeping the explicit target", () => {
    const goal = efGoal({ targetAmount: 5000, currentAmount: 1200 });
    const linked = resolve({
      savingsGoals: [goal],
      assetAccounts: [
        account({ isEmergencyFund: true, balance: 800 }),
        account({ id: "a2", isEmergencyFund: true, balance: 700 }),
        account({ id: "a3", balance: 99999 }),
        account({ id: "a4", isEmergencyFund: true, balance: 5, deletedAt: "2026-02-01T00:00:00.000Z" }),
      ],
    });
    expect(linked).toMatchObject({ id: "g1", targetAmount: 5000, currentAmount: 1500 });
  });

  it("linked mode creates a synthetic goal when nothing else exists", () => {
    expect(
      resolve({ assetAccounts: [account({ isEmergencyFund: true, balance: 250 })] })
    ).toMatchObject({ id: "__linked_ef__", targetAmount: 0, currentAmount: 250 });
  });
});

describe("withFundTarget", () => {
  it("overlays only the emergency fund's target", () => {
    const travel = efGoal({ id: "g2", category: "travel", targetAmount: 700 });
    const result = withFundTarget([efGoal({ targetAmount: 1200 }), travel], 1500);
    expect(result[0].targetAmount).toBe(1500);
    expect(result[1]).toBe(travel);
  });
});

describe("fundSavingsNotice", () => {
  const old = entry({ amount: 450 });
  it("shows while past Savings are undecided and the fund isn't account-tracked", () => {
    expect(fundSavingsNotice(false, [old], [])).toBe("show");
  });
  it("settles for good when it isn't needed on the first look", () => {
    expect(fundSavingsNotice(false, [], [])).toBe("settle");
    expect(fundSavingsNotice(false, [entry({ forEmergencyFund: false })], [])).toBe("settle");
    expect(fundSavingsNotice(false, [old], [account({ isEmergencyFund: true })])).toBe("settle");
  });
  it("never returns once settled", () => {
    expect(fundSavingsNotice(true, [old], [])).toBe("none");
  });
});
