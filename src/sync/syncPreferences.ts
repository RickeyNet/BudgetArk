/**
 * BudgetArk - Partner sync preferences (pure)
 * File: src/sync/syncPreferences.ts
 *
 * What this phone shares with its partner, as a handful of groups the
 * user can tick on and off. A group that is off is neither SENT nor
 * APPLIED: unticking Budget means the partner gets none of this phone's
 * budget and this phone takes none of theirs.
 *
 * The groups follow what the data needs to stay coherent, not the
 * storage layout: payments travel with debts, custom categories with
 * the budget entries that name them, holdings with accounts. Card
 * insights hangs off Debts-tab cards, so it only syncs while Debts does.
 *
 * Turning a group back ON is the delicate case. While it was off, both
 * phones' "send only what changed since last time" watermarks moved on,
 * so changes made in between would never travel. Each diff therefore
 * says which groups its sender syncs (`SyncDiff.syncGroups`); when either
 * side sees a group appear - its own setting or the partner's - it sends
 * everything once (last-write-wins makes that safe to repeat).
 *
 * No storage import here, so the engine's tests keep their mock surface;
 * persistence lives in pairingStorage.
 */

import type { SyncDiff } from "./types";

export const SYNC_GROUPS = [
  "debts",
  "budget",
  "savings",
  "netWorth",
  "cardInsights",
] as const;

export type SyncGroup = (typeof SYNC_GROUPS)[number];
export type SyncPreferences = Record<SyncGroup, boolean>;

/** Everything on: what partner sync did before there was a choice. */
export const DEFAULT_SYNC_PREFERENCES: SyncPreferences = {
  debts: true,
  budget: true,
  savings: true,
  netWorth: true,
  cardInsights: true,
};

/**
 * Groups a peer from before this setting existed syncs: all of the
 * original ones. It knows nothing of card insights.
 */
const LEGACY_GROUPS: readonly SyncGroup[] = ["debts", "budget", "savings", "netWorth"];

/** Stored preferences, fail closed to the default per field. */
export const parseSyncPreferences = (value: unknown): SyncPreferences => {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const prefs = { ...DEFAULT_SYNC_PREFERENCES };
  for (const group of SYNC_GROUPS) {
    if (typeof raw[group] === "boolean") prefs[group] = raw[group] as boolean;
  }
  return prefs;
};

/** The groups actually in effect (card insights needs debts). */
export const enabledSyncGroups = (prefs: SyncPreferences): SyncGroup[] =>
  SYNC_GROUPS.filter(
    (group) => prefs[group] && (group !== "cardInsights" || prefs.debts)
  );

const normalizeGroups = (groups: readonly string[] | undefined): Set<string> =>
  new Set(groups ?? LEGACY_GROUPS);

/**
 * True when `next` syncs a group `previous` did not - the moment a full
 * send is owed. `undefined` on either side means a peer (or a stored
 * value) from before the setting existed, which synced the legacy groups.
 */
export const syncGroupsGained = (
  previous: readonly string[] | undefined,
  next: readonly string[] | undefined
): boolean => {
  const before = normalizeGroups(previous);
  for (const group of normalizeGroups(next)) {
    if (!before.has(group)) return true;
  }
  return false;
};

/**
 * A diff with every collection outside `groups` emptied. Used on the way
 * out (after the diff is built) and on the way in (before it is applied).
 * `dismissedTransactions` stays present, as an empty map, even with
 * Budget off: its presence is how a peer knows this version understands
 * the field (see diffEngine.peerSupportsDismissals).
 */
export const filterDiffByGroups = (
  diff: SyncDiff,
  groups: readonly SyncGroup[]
): SyncDiff => {
  const on = new Set<string>(groups);
  const next: SyncDiff = { ...diff };
  if (!on.has("debts")) {
    next.debts = [];
    next.payments = [];
    next.debtMilestonePlan = undefined;
    next.payoffStrategy = undefined;
    next.payoffStrategyUpdatedAt = undefined;
  }
  if (!on.has("budget")) {
    next.budgetEntries = [];
    next.budgetLimits = [];
    next.customCategories = undefined;
    next.businesses = undefined;
    next.people = undefined;
    next.categoryBucketOverrides = undefined;
    next.monthStartBalances = undefined;
    if (next.dismissedTransactions !== undefined) next.dismissedTransactions = {};
  }
  if (!on.has("savings")) {
    next.savingsGoals = [];
  }
  if (!on.has("netWorth")) {
    next.assetAccounts = [];
    next.holdings = undefined;
    next.netWorthSnapshots = undefined;
  }
  if (!on.has("cardInsights") || !on.has("debts")) {
    next.cardInsights = undefined;
  }
  return next;
};
