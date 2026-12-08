/**
 * SyncDiff is a cross-version wire contract (CLAUDE.md, "P2P LAN sync"):
 * a phone on an older app version must still be able to sync with a newer
 * partner. That only holds if every field added after launch is OPTIONAL -
 * an older peer simply omits it. A required field slipped into SyncDiff
 * compiles, passes every same-version test, and breaks partner sync for
 * whoever updates first.
 *
 * This suite pins the contract twice:
 *   - at the type level (enforced by `npm run typecheck`, which covers tests)
 *   - by reading src/sync/types.ts (enforced by Jest, which does not typecheck)
 *
 * Adding a collection? Make it optional (`foo?:`), then add its name to
 * OPTIONAL_FIELDS below. Never add to REQUIRED_FIELDS.
 */
import fs from "node:fs";
import path from "node:path";
import type { SyncDiff } from "../types";

/** Fields that existed at launch. Frozen: this list only ever shrinks. */
const REQUIRED_FIELDS = [
  "debts",
  "payments",
  "budgetEntries",
  "budgetLimits",
  "savingsGoals",
  "assetAccounts",
  "syncTimestamp",
] as const;

/** Everything added since: must stay optional. Append new fields here. */
const OPTIONAL_FIELDS = [
  "holdings",
  "customCategories",
  "businesses",
  "people",
  "categoryBucketOverrides",
  "netWorthSnapshots",
  "monthStartBalances",
  "dismissedTransactions",
  "debtMilestonePlan",
  "payoffStrategy",
  "payoffStrategyUpdatedAt",
  "cardInsights",
  "syncGroups",
] as const;

// --- type-level pins (fail `npm run typecheck`) ---------------------------

type RequiredKeys<T> = {
  [K in keyof T]-?: object extends Pick<T, K> ? never : K;
}[keyof T];
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

// A new required field, or a launch field made optional, breaks this line.
const requiredPinned: Equals<RequiredKeys<SyncDiff>, (typeof REQUIRED_FIELDS)[number]> = true;
// A field added to SyncDiff but not listed above breaks this line.
const allPinned: Equals<
  keyof SyncDiff,
  (typeof REQUIRED_FIELDS)[number] | (typeof OPTIONAL_FIELDS)[number]
> = true;

// --- source-level pins (fail Jest) ----------------------------------------

/** Top-level `name:` / `name?:` members of `interface SyncDiff`. */
const readSyncDiffFields = (): { name: string; optional: boolean }[] => {
  const src = fs
    .readFileSync(path.join(__dirname, "..", "types.ts"), "utf8")
    .replace(/\r\n?/g, "\n");
  const start = src.indexOf("export interface SyncDiff {");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = src.indexOf("\n}", start);
  const body = src.slice(start, end);
  const fields: { name: string; optional: boolean }[] = [];
  for (const line of body.split("\n")) {
    const m = line.match(/^ {2}([A-Za-z_$][\w$]*)(\?)?:/);
    if (m) fields.push({ name: m[1], optional: m[2] === "?" });
  }
  return fields;
};

describe("SyncDiff wire contract", () => {
  it("type-level pins hold", () => {
    expect(requiredPinned).toBe(true);
    expect(allPinned).toBe(true);
  });

  it("only launch-era fields are required", () => {
    const required = readSyncDiffFields()
      .filter((f) => !f.optional)
      .map((f) => f.name);
    expect(required.sort()).toEqual([...REQUIRED_FIELDS].sort());
  });

  it("every post-launch field is optional and listed", () => {
    const optional = readSyncDiffFields()
      .filter((f) => f.optional)
      .map((f) => f.name);
    expect(optional.sort()).toEqual([...OPTIONAL_FIELDS].sort());
  });
});
