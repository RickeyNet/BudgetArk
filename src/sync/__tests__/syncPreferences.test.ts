/**
 * BudgetArk - Partner sync preferences tests
 * File: src/sync/__tests__/syncPreferences.test.ts
 *
 * Pins what each "what is synced" checkbox covers, that a group that is
 * off leaves nothing of itself in a diff, and when a full send is owed.
 */

import type { SyncDiff } from "../types";
import {
  DEFAULT_SYNC_PREFERENCES,
  enabledSyncGroups,
  filterDiffByGroups,
  parseSyncPreferences,
  syncGroupsGained,
} from "../syncPreferences";

const entry = { action: "upsert" as const, record: {} as never };
const fullDiff = (): SyncDiff => ({
  debts: [entry],
  payments: [entry],
  budgetEntries: [entry],
  budgetLimits: [{ monthKey: "2026-12", limits: [] }],
  savingsGoals: [entry],
  assetAccounts: [entry],
  holdings: [entry],
  customCategories: [entry],
  businesses: [entry],
  people: [entry],
  categoryBucketOverrides: { Pets: "wants" },
  netWorthSnapshots: [{} as never],
  monthStartBalances: { "2026-12": {} as never },
  dismissedTransactions: { k: {} as never },
  debtMilestonePlan: {} as never,
  payoffStrategy: "avalanche" as never,
  payoffStrategyUpdatedAt: "2026-12-01T00:00:00.000Z",
  cardInsights: [
    { debtId: "d1", part: "interest", updatedAt: "2026-12-01T00:00:00.000Z", state: { cards: [], usage: [] } },
  ],
  syncGroups: ["debts"],
  syncTimestamp: "2026-12-05T00:00:00.000Z",
});

describe("parseSyncPreferences", () => {
  it("defaults to everything on and ignores junk", () => {
    expect(parseSyncPreferences(null)).toEqual(DEFAULT_SYNC_PREFERENCES);
    expect(parseSyncPreferences({ budget: false, savings: "no", extra: true })).toEqual({
      ...DEFAULT_SYNC_PREFERENCES,
      budget: false,
    });
  });
});

describe("enabledSyncGroups", () => {
  it("card insights only syncs while debts does", () => {
    expect(enabledSyncGroups({ ...DEFAULT_SYNC_PREFERENCES, debts: false })).toEqual([
      "budget",
      "savings",
      "netWorth",
    ]);
  });
});

describe("filterDiffByGroups", () => {
  it("passes everything through when every group is on", () => {
    expect(filterDiffByGroups(fullDiff(), enabledSyncGroups(DEFAULT_SYNC_PREFERENCES))).toEqual(
      fullDiff()
    );
  });

  it("empties exactly the group that is off", () => {
    const noBudget = filterDiffByGroups(fullDiff(), ["debts", "savings", "netWorth", "cardInsights"]);
    expect(noBudget.budgetEntries).toEqual([]);
    expect(noBudget.budgetLimits).toEqual([]);
    expect(noBudget.customCategories).toBeUndefined();
    expect(noBudget.businesses).toBeUndefined();
    expect(noBudget.people).toBeUndefined();
    expect(noBudget.categoryBucketOverrides).toBeUndefined();
    expect(noBudget.monthStartBalances).toBeUndefined();
    // Still present, but empty: its presence is a capability signal.
    expect(noBudget.dismissedTransactions).toEqual({});
    expect(noBudget.debts).toHaveLength(1);
    expect(noBudget.savingsGoals).toHaveLength(1);
    expect(noBudget.cardInsights).toHaveLength(1);

    const noDebts = filterDiffByGroups(fullDiff(), ["budget", "savings", "netWorth", "cardInsights"]);
    expect(noDebts.debts).toEqual([]);
    expect(noDebts.payments).toEqual([]);
    expect(noDebts.debtMilestonePlan).toBeUndefined();
    expect(noDebts.payoffStrategy).toBeUndefined();
    // Card insights hangs off debts.
    expect(noDebts.cardInsights).toBeUndefined();

    const noWorth = filterDiffByGroups(fullDiff(), ["debts", "budget", "savings"]);
    expect(noWorth.assetAccounts).toEqual([]);
    expect(noWorth.holdings).toBeUndefined();
    expect(noWorth.netWorthSnapshots).toBeUndefined();
    expect(noWorth.cardInsights).toBeUndefined();
    expect(filterDiffByGroups(fullDiff(), ["debts"]).savingsGoals).toEqual([]);
  });
});

describe("syncGroupsGained", () => {
  it("is true only when a group appears", () => {
    expect(syncGroupsGained(["debts"], ["debts", "budget"])).toBe(true);
    expect(syncGroupsGained(["debts", "budget"], ["debts"])).toBe(false);
    expect(syncGroupsGained(["debts"], ["debts"])).toBe(false);
  });

  it("treats a peer from before the setting as syncing the original groups", () => {
    expect(syncGroupsGained(undefined, undefined)).toBe(false);
    expect(syncGroupsGained(undefined, ["debts", "budget", "savings", "netWorth"])).toBe(false);
    // The partner updated and now offers card insights too.
    expect(
      syncGroupsGained(undefined, ["debts", "budget", "savings", "netWorth", "cardInsights"])
    ).toBe(true);
    expect(syncGroupsGained(["debts"], undefined)).toBe(true);
  });
});
