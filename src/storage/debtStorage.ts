/**
 * BudgetArk - Debt Storage Utility
 * File: src/storage/debtStorage.ts
 *
 * Handles all persistent storage operations for debt data.
 * Uses AsyncStorage (key-value store on-device) for offline-first operation.
 *
 * Design decisions:
 * - All debts are stored as a single JSON array under one key for fast reads.
 * - Writes are atomic - the entire array is replaced on each update.
 * - This is efficient for typical use (< 50 debts) and avoids key fragmentation.
 */

import * as EncryptedStorage from "./encryptedStorage";
import { Debt, DebtClass, DebtClassSource, DebtOwner, Payment } from "../types";
import {
  filterLive,
  mergePreservingTombstones,
  purgeExpiredTombstones,
  tombstone,
  untombstone,
} from "./tombstones";
import { mutateCollectionInPlace, repairCollectionInPlace } from "./collectionRepair";
import { dedupeMinimumDuePayments } from "../utils/debtPaymentDedupe";
import {
  KEEP_ALIVE_MAX_LEAD_DAYS,
  KEEP_ALIVE_MAX_WINDOW_MONTHS,
  parseKeepAliveDate,
} from "../utils/cardKeepAlive";
import { CREDIT_KIND_MAX_LENGTH } from "../utils/debtType";
import {
  planPaymentApplication,
  shouldSplitLoanInterest,
} from "../utils/loanInterest";
import { getLinks } from "./externalAccountLinksStorage";
export type PayoffStrategyPreference = "custom" | "avalanche" | "snowball";

/**
 * On-disk envelope for the payoff strategy preference. The bare value used
 * to be persisted directly (and over the wire) which gave sync no way to
 * resolve conflicts - the value flip-flopped on every sync direction. The
 * envelope lets us LWW the strategy like every other syncable field.
 */
export interface PayoffStrategyEnvelope {
  value: PayoffStrategyPreference;
  updatedAt: string;
}

const PAYOFF_LEGACY_TIMESTAMP = "1970-01-01T00:00:00.000Z";

/** Storage keys - centralized to prevent typos */
const STORAGE_KEYS = {
  DEBTS: "@budgetark_debts",
  PAYMENTS: "@budgetark_payments",
  PAYOFF_STRATEGY: "@budgetark_payoff_strategy",
} as const;

const isPayoffStrategyPreference = (
  value: unknown
): value is PayoffStrategyPreference =>
  value === "custom" || value === "avalanche" || value === "snowball";

/* ─── Debt CRUD Operations ─── */

const isDebtOwner = (value: unknown): value is DebtOwner =>
  value === "mine" || value === "partner" || value === "joint";

const isDebtClass = (value: unknown): value is DebtClass =>
  value === "personal_credit" || value === "car" || value === "house";

const isDebtClassSource = (value: unknown): value is DebtClassSource =>
  value === "manual" || value === "inferred";

const HOUSE_KEYWORDS = ["mortgage", "house", "home loan", "home"];
const CAR_KEYWORDS = ["car", "auto", "vehicle", "truck"];

export const inferDebtClassFromName = (name: string): DebtClass => {
  const normalized = name.toLowerCase();
  if (HOUSE_KEYWORDS.some((keyword) => normalized.includes(keyword))) return "house";
  if (CAR_KEYWORDS.some((keyword) => normalized.includes(keyword))) return "car";
  return "personal_credit";
};

/**
 * Splits the legacy "car_house" value introduced before BudgetArk separated
 * cars from mortgages. House keywords win; otherwise falls back to "car"
 * (the more common secured-debt case for most users).
 */
const splitLegacyCarHouse = (name: string): DebtClass => {
  const normalized = name.toLowerCase();
  if (HOUSE_KEYWORDS.some((keyword) => normalized.includes(keyword))) return "house";
  return "car";
};

/**
 * Returns the same ref when every field is already in canonical shape, so
 * the steady-state read path (post-migration) doesn't spread + reallocate
 * every debt record on every getDebts call.
 */
const isPaymentDueDay = (value: unknown): boolean =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 1 &&
  value <= 31;

const isKeepAliveInt = (value: unknown, max: number): boolean =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= max;

/** Keep-alive fields are optional; out-of-range values are dropped on read. */
const keepAliveFieldsOk = (debt: Debt): boolean =>
  (debt.keepAliveEnabled === undefined ||
    typeof debt.keepAliveEnabled === "boolean") &&
  (debt.keepAliveWindowMonths === undefined ||
    isKeepAliveInt(debt.keepAliveWindowMonths, KEEP_ALIVE_MAX_WINDOW_MONTHS)) &&
  (debt.keepAliveLeadDays === undefined ||
    isKeepAliveInt(debt.keepAliveLeadDays, KEEP_ALIVE_MAX_LEAD_DAYS)) &&
  (debt.keepAliveLastUsedAt === undefined ||
    parseKeepAliveDate(debt.keepAliveLastUsedAt) !== null);

/**
 * Debt.creditKind: any short string survives (a kind from a newer app must
 * round-trip); a non-string or oversized value is junk and is dropped.
 */
const isCreditKindOk = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === "string" &&
    value.length > 0 &&
    value.length <= CREDIT_KIND_MAX_LENGTH);

const normalizeDebt = (debt: Debt): Debt => {
  const rawClass = (debt as { debtClass?: unknown }).debtClass;
  const ownerOk = isDebtOwner(debt.owner);
  const classOk = isDebtClass(rawClass);
  const sourceOk = isDebtClassSource(debt.debtClassSource);
  const stampOk = !!debt.updatedAt;
  const dueDayOk =
    debt.paymentDueDay === undefined || isPaymentDueDay(debt.paymentDueDay);
  const keepAliveOk = keepAliveFieldsOk(debt);
  const creditKindOk = isCreditKindOk(debt.creditKind);
  if (
    ownerOk &&
    classOk &&
    sourceOk &&
    stampOk &&
    dueDayOk &&
    keepAliveOk &&
    creditKindOk
  ) {
    return debt;
  }

  let nextClass: DebtClass;
  if (classOk) {
    nextClass = rawClass as DebtClass;
  } else if (rawClass === "car_house") {
    nextClass = splitLegacyCarHouse(debt.name);
  } else {
    nextClass = inferDebtClassFromName(debt.name);
  }
  return {
    ...debt,
    owner: ownerOk ? debt.owner : "mine",
    debtClass: nextClass,
    // A class we just inferred (missing, or split from legacy car_house) is
    // not a user choice, whatever the stored source claimed.
    debtClassSource: sourceOk && classOk ? debt.debtClassSource : "inferred",
    paymentDueDay: isPaymentDueDay(debt.paymentDueDay)
      ? Math.floor(debt.paymentDueDay!)
      : undefined,
    keepAliveEnabled:
      typeof debt.keepAliveEnabled === "boolean"
        ? debt.keepAliveEnabled
        : undefined,
    keepAliveWindowMonths: isKeepAliveInt(
      debt.keepAliveWindowMonths,
      KEEP_ALIVE_MAX_WINDOW_MONTHS
    )
      ? debt.keepAliveWindowMonths
      : undefined,
    keepAliveLeadDays: isKeepAliveInt(
      debt.keepAliveLeadDays,
      KEEP_ALIVE_MAX_LEAD_DAYS
    )
      ? debt.keepAliveLeadDays
      : undefined,
    keepAliveLastUsedAt:
      debt.keepAliveLastUsedAt !== undefined &&
      parseKeepAliveDate(debt.keepAliveLastUsedAt) !== null
        ? debt.keepAliveLastUsedAt
        : undefined,
    creditKind: creditKindOk ? debt.creditKind : undefined,
    updatedAt: debt.updatedAt || debt.createdAt || new Date().toISOString(),
  };
};

/**
 * Retrieves all stored debts (excluding tombstones - those are an
 * implementation detail of sync; UI never sees them).
 *
 * @returns Promise<Debt[]> - array of live debt entries
 */
export const getDebts = async (): Promise<Debt[]> => {
  const all = await getDebtsIncludingDeleted();
  return filterLive(all);
};

/**
 * Sync-only: returns every debt including soft-deleted tombstones, so the
 * diff engine can emit `action: "delete"` for tombstones the partner
 * doesn't yet know about. Tombstones older than the TTL are purged here.
 */
export const getDebtsIncludingDeleted = async (): Promise<Debt[]> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEYS.DEBTS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Debt[];
    let normalizeChanged = false;
    const normalized = parsed.map((debt) => {
      const next = normalizeDebt(debt);
      if (next !== debt) normalizeChanged = true;
      return next;
    });
    const purged = purgeExpiredTombstones(normalized);
    if (normalizeChanged || purged !== normalized) {
      // Repair via atomic recompute, NOT by writing `purged`: our snapshot
      // may already be stale (a mutation or sync write can land between the
      // read above and this write), and persisting it would revert that
      // writer's change.
      await repairCollectionInPlace(STORAGE_KEYS.DEBTS, normalizeDebt);
    }
    return purged;
  } catch {
    return [];
  }
};

/**
 * Raw write - persists exactly the array given. Only for callers that
 * already hold the tombstone-aware array (internal CRUD helpers and the
 * purge path, which must be able to drop expired tombstones).
 */
const writeDebts = async (debts: Debt[]): Promise<void> => {
  await EncryptedStorage.setItem(STORAGE_KEYS.DEBTS, JSON.stringify(debts));
};

/**
 * Incoming-sync merge, atomic against every other writer on the key (see
 * budgetStorage.mergeBudgetEntriesFromSync). `merge` sees the current
 * stored array normalized exactly as the getter would.
 */
export const mergeDebtsFromSync = async (
  merge: (stored: Debt[]) => Debt[]
): Promise<void> => {
  await mutateCollectionInPlace<Debt>(STORAGE_KEYS.DEBTS, (stored) =>
    merge(stored.map(normalizeDebt))
  );
};

/**
 * Persists the debts array. Safe to call with a live-only (`getDebts`)
 * array: stored tombstones missing from `debts` are merged back in so a
 * screen-level save can't erase the soft-deletes that Undo and sync need.
 */
export const saveDebts = async (debts: Debt[]): Promise<void> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEYS.DEBTS);
  let stored: Debt[] = [];
  if (raw) {
    try {
      stored = JSON.parse(raw) as Debt[];
    } catch {
      stored = [];
    }
  }
  await writeDebts(mergePreservingTombstones(debts, stored));
};

/**
 * Adds a single new debt to storage.
 * Appends to the existing array and saves.
 *
 * @param debt - the new debt to add (must include all required fields)
 * @returns Promise<Debt[]> - the updated debts array
 */
export const addDebt = async (debt: Debt): Promise<Debt[]> => {
  const debts = await getDebtsIncludingDeleted();
  debts.push(debt);
  await writeDebts(debts);
  return filterLive(debts);
};

/**
 * Soft-deletes a debt by marking it with `deletedAt: now` and keeping the
 * record in storage. The next paired sync emits `action: "delete"` for
 * this tombstone so the partner removes it locally too. Without the
 * tombstone, the partner would just upsert the record back on its next
 * sync - silently resurrecting the deletion.
 *
 * @param id - the unique ID of the debt to remove
 * @returns Promise<Debt[]> - live (non-tombstoned) debts after the delete
 */
export const deleteDebt = async (id: string): Promise<Debt[]> => {
  const debts = await getDebtsIncludingDeleted();
  const now = new Date().toISOString();
  const next = debts.map((d) => (d.id === id ? tombstone(d, now) : d));
  await writeDebts(next);
  return filterLive(next);
};

/**
 * Updates a specific debt entry by replacing it in the array.
 * Matches by ID and merges the partial update.
 *
 * @param id - the debt ID to update
 * @param updates - partial debt object with only the fields to change
 * @returns Promise<Debt[]> - live (non-tombstoned) debts after the update
 */
export const updateDebt = async (
  id: string,
  updates: Partial<Debt>
): Promise<Debt[]> => {
  const debts = await getDebtsIncludingDeleted();
  const now = new Date().toISOString();
  const updated = debts.map((d) =>
    d.id === id ? { ...d, ...updates, updatedAt: now } : d
  );
  await writeDebts(updated);
  return filterLive(updated);
};

/**
 * Undo a soft-deleted debt: clears the tombstone so it's live again.
 * No-op if the id isn't a tombstone.
 */
export const restoreDebt = async (id: string): Promise<Debt[]> => {
  const debts = await getDebtsIncludingDeleted();
  const now = new Date().toISOString();
  const next = debts.map((d) =>
    d.id === id && d.deletedAt ? untombstone(d, now) : d
  );
  await writeDebts(next);
  return filterLive(next);
};

/* ─── Payment History Operations ─── */

/**
 * Retrieves all payment records from storage.
 *
 * @returns Promise<Payment[]> - array of all payments
 */
const normalizePayment = (payment: Payment): Payment => {
  if (payment.updatedAt) return payment;
  return {
    ...payment,
    updatedAt: payment.date || new Date().toISOString(),
  };
};

/**
 * Bulk-writes the full payments array (including tombstones) to storage.
 * Mirrors the raw write in `recordPayment`/`deletePayment` but without
 * touching debts. Used by the currency-conversion migration, which loads
 * every payment via `getPaymentsIncludingDeleted`, scales the amounts, and
 * writes them back in one shot. Callers must pass the complete set (live +
 * tombstoned) so this never silently drops records.
 */
export const savePayments = async (payments: Payment[]): Promise<void> => {
  await EncryptedStorage.setItem(
    STORAGE_KEYS.PAYMENTS,
    JSON.stringify(payments)
  );
};

/**
 * Incoming-sync merge for payments, atomic against every other writer on
 * the payments key (see budgetStorage.mergeBudgetEntriesFromSync). The
 * debts the caller's merge may consult are read separately - a debt write
 * landing in between only affects the minimum-due dedupe heuristic, never
 * which payment records survive.
 */
export const mergePaymentsFromSync = async (
  merge: (stored: Payment[]) => Payment[]
): Promise<void> => {
  await mutateCollectionInPlace<Payment>(STORAGE_KEYS.PAYMENTS, (stored) =>
    merge(stored.map(normalizePayment))
  );
};

export const getPayments = async (): Promise<Payment[]> => {
  const all = await getPaymentsIncludingDeleted();
  return filterLive(all);
};

/**
 * Sync-only: like `getPayments` but returns tombstones too. There's no
 * UI delete for payments today, but the sync layer still needs the
 * tombstone-aware path for symmetry with debts/budget entries - and so
 * a future delete feature plugs in without changing the sync wiring.
 */
export const getPaymentsIncludingDeleted = async (): Promise<Payment[]> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEYS.PAYMENTS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Payment[];
    let normalizeChanged = false;
    const normalized = parsed.map((payment) => {
      const next = normalizePayment(payment);
      if (next !== payment) normalizeChanged = true;
      return next;
    });
    const purged = purgeExpiredTombstones(normalized);
    if (normalizeChanged || purged !== normalized) {
      // Atomic recompute instead of writing our own (possibly stale)
      // snapshot - see the debts getter above.
      await repairCollectionInPlace(STORAGE_KEYS.PAYMENTS, normalizePayment);
    }
    return purged;
  } catch {
    return [];
  }
};

/**
 * Repair pass for the double-counted minimum-payment sync bug: both
 * partners confirmed the same "minimum due" prompt before syncing, and the
 * merge kept both randomly-id'd rows (see debtPaymentDedupe for the full
 * story and the safety gate). Tombstones the duplicate rows WITHOUT
 * touching the debt balance - the balance was only ever decremented once -
 * and the tombstones propagate to the partner on the next sync.
 *
 * Runs on every app launch (App.tsx, deferred past first paint): it's a
 * cheap no-op on healthy data, and re-running also catches duplicates
 * reintroduced later by a JSON import or a partner on an older app version.
 *
 * @returns number of duplicate rows tombstoned
 */
export const repairDuplicateMinimumDuePayments = async (): Promise<number> => {
  const [debts, payments] = await Promise.all([
    getDebtsIncludingDeleted(),
    getPaymentsIncludingDeleted(),
  ]);
  const { payments: deduped, removedCount } = dedupeMinimumDuePayments(
    debts,
    payments,
    new Date().toISOString()
  );
  if (removedCount > 0) {
    await savePayments(deduped);
  }
  return removedCount;
};

/**
 * This phone's bank links, for the "is this loan's balance bank-fed" half
 * of the interest split. A failed read must not fail the payment: no links
 * means the hand-tracked rule, which the next bank sync corrects if the
 * balance was bank-fed after all.
 */
const readLinksForSplit = async () => {
  try {
    return await getLinks();
  } catch {
    return [];
  }
};

/**
 * A payment stamped with what it did to its debt: `appliedAmount` always
 * (0 when the debt is gone, as before), `interestAmount` only when a loan's
 * interest was taken - a stale share from an earlier application of the
 * same record is dropped.
 */
const withApplication = (
  payment: Payment,
  plan: { applied: number; interest: number } | null
): Payment => {
  const { interestAmount: _previous, ...rest } = payment;
  return {
    ...rest,
    appliedAmount: plan ? plan.applied : 0,
    ...(plan && plan.interest > 0 ? { interestAmount: plan.interest } : {}),
  };
};

/**
 * Records a new payment and updates the associated debt's balance.
 * This is a compound operation - it modifies both payments and debts.
 *
 * On a loan whose balance this phone tracks by hand, the month's interest
 * comes out of the payment first and only the rest reduces the balance
 * (utils/loanInterest: `interestAmount` + `appliedAmount` on the record).
 * Cards and bank-fed balances keep the whole-amount rule.
 *
 * Both keys are written through a single `multiSet` so a write timeout
 * can't leave the debt's balance reduced without a matching payment row
 * (or vice versa). The per-key write queue inside `EncryptedStorage` also
 * keeps this serialized against any concurrent `setItem`/`removeItem` on
 * either key, including incoming sync diffs that touch debts/payments.
 *
 * @param payment - the payment to record
 * @returns Promise<{ debts: Debt[]; payments: Payment[] }> - updated state
 */
export const recordPayment = async (
  payment: Payment
): Promise<{ debts: Debt[]; payments: Payment[] }> => {
  /* Load full state including tombstones so we don't overwrite them. The
   * links are read alongside, not between read and write, so the window a
   * concurrent writer could fall into doesn't grow. */
  const [debts, payments, links] = await Promise.all([
    getDebtsIncludingDeleted(),
    getPaymentsIncludingDeleted(),
    readLinksForSplit(),
  ]);

  /* Prompt-logged minimums carry a deterministic id (see
   * minimumDuePaymentId), so the same real-world payment can arrive twice:
   * if a live record with this id already exists - e.g. the partner's copy
   * of this month's minimum synced in while the prompt was on screen -
   * recording again must be a no-op, or one payment decrements the balance
   * twice. A tombstoned match (the user deleted this month's log, then
   * re-confirmed the prompt) is revived in place below instead of appended,
   * so two records never share an id. */
  const existing = payments.find((p) => p.id === payment.id);
  if (existing && !existing.deletedAt) {
    return { debts: filterLive(debts), payments: filterLive(payments) };
  }

  /* Calculate updated debt balance - only matches a live debt, never a
   * tombstone (UI couldn't have surfaced a deleted debt to pay). */
  const now = new Date().toISOString();
  const targetDebt = debts.find((d) => d.id === payment.debtId && !d.deletedAt);
  const plan = targetDebt
    ? planPaymentApplication({
        debt: targetDebt,
        payment,
        payments,
        splitInterest: shouldSplitLoanInterest(targetDebt, links),
      })
    : null;
  const updatedDebts = debts.map((d) => {
    if (plan && d.id === payment.debtId && !d.deletedAt) {
      return { ...d, balance: plan.balance, updatedAt: now };
    }
    return d;
  });

  /* Append the new payment (stamped with the delta actually applied, so
   * deletePayment can reverse exactly), preserving existing tombstones. A
   * tombstoned record with the same id is replaced in place - the fresh
   * record has no deletedAt and a newer updatedAt, so the revival also wins
   * LWW against the delete on the next sync. */
  const stamped = withApplication(payment, plan);
  const updatedPayments = existing
    ? payments.map((p) => (p.id === payment.id ? stamped : p))
    : [...payments, stamped];

  /* Save both in one native AsyncStorage call to shrink the partial-state window. */
  await EncryptedStorage.multiSet([
    [STORAGE_KEYS.DEBTS, JSON.stringify(updatedDebts)],
    [STORAGE_KEYS.PAYMENTS, JSON.stringify(updatedPayments)],
  ]);

  return {
    debts: filterLive(updatedDebts),
    payments: filterLive(updatedPayments),
  };
};

/**
 * Soft-deletes a payment and reverses its effect on the debt balance.
 * A logged-in-error payment had reduced the debt's balance; deleting it
 * must add that amount back, or the balance silently stays wrong. Both
 * keys are written in one multiSet, mirroring recordPayment, so a write
 * timeout can't tombstone the payment without also restoring the balance.
 *
 * @returns updated live debts + payments
 */
export const deletePayment = async (
  paymentId: string
): Promise<{ debts: Debt[]; payments: Payment[] }> => {
  const [debts, payments] = await Promise.all([
    getDebtsIncludingDeleted(),
    getPaymentsIncludingDeleted(),
  ]);
  const now = new Date().toISOString();
  const target = payments.find((p) => p.id === paymentId && !p.deletedAt);

  const updatedPayments = payments.map((p) =>
    p.id === paymentId && !p.deletedAt ? tombstone(p, now) : p
  );
  const updatedDebts =
    target == null
      ? debts
      : debts.map((d) =>
          d.id === target.debtId && !d.deletedAt
            ? {
                ...d,
                // Reverse only the delta the payment actually applied - an
                // overpayment clamped at zero must not add back its full
                // amount or the balance exceeds what was ever owed.
                balance: d.balance + (target.appliedAmount ?? target.amount),
                updatedAt: now,
              }
            : d
        );

  await EncryptedStorage.multiSet([
    [STORAGE_KEYS.DEBTS, JSON.stringify(updatedDebts)],
    [STORAGE_KEYS.PAYMENTS, JSON.stringify(updatedPayments)],
  ]);
  return {
    debts: filterLive(updatedDebts),
    payments: filterLive(updatedPayments),
  };
};

/**
 * Undo a payment delete: clears the tombstone and re-applies the balance
 * reduction it originally caused. Inverse of deletePayment.
 */
export const restorePayment = async (
  paymentId: string
): Promise<{ debts: Debt[]; payments: Payment[] }> => {
  const [debts, payments, links] = await Promise.all([
    getDebtsIncludingDeleted(),
    getPaymentsIncludingDeleted(),
    readLinksForSplit(),
  ]);
  const now = new Date().toISOString();
  const target = payments.find((p) => p.id === paymentId && p.deletedAt);

  /* Re-applied exactly like recordPayment (clamp at zero, a loan's
   * interest first), so restamp `appliedAmount` / `interestAmount` with what
   * this restore actually applied - the balance may differ from when the
   * payment was first recorded. */
  const debtForRestore = target
    ? debts.find((d) => d.id === target.debtId && !d.deletedAt)
    : undefined;
  const plan =
    target && debtForRestore
      ? planPaymentApplication({
          debt: debtForRestore,
          payment: target,
          payments,
          splitInterest: shouldSplitLoanInterest(debtForRestore, links),
        })
      : null;

  const updatedPayments = payments.map((p) =>
    p.id === paymentId && p.deletedAt
      ? withApplication(untombstone(p, now), plan)
      : p
  );
  const updatedDebts =
    target == null || plan == null
      ? debts
      : debts.map((d) =>
          d.id === target.debtId && !d.deletedAt
            ? { ...d, balance: plan.balance, updatedAt: now }
            : d
        );

  await EncryptedStorage.multiSet([
    [STORAGE_KEYS.DEBTS, JSON.stringify(updatedDebts)],
    [STORAGE_KEYS.PAYMENTS, JSON.stringify(updatedPayments)],
  ]);
  return {
    debts: filterLive(updatedDebts),
    payments: filterLive(updatedPayments),
  };
};

/**
 * Clears all stored data. Used for account reset / logout.
 * WARNING: This is destructive and cannot be undone.
 *
 * AsyncStorage's `multiRemove` isn't atomic on Android, so a transient
 * I/O failure (or `withTimeout` rejection) can leave the device with some
 * keys cleared and others intact. We use `allSettled` + a single retry
 * pass per key so partial-failure cases get a second chance to complete,
 * and surface a `FailedKeysError` if any key still hasn't cleared. The
 * caller (Profile reset confirm) can then warn the user that the reset
 * is incomplete instead of silently presenting "Done."
 */
// Keys cleared on Reset All Data. User account, pairing state, and sync
// metadata are wiped separately by `confirmReset` (deleteAccount +
// clearPairingState) - they live in different modules. Visual preferences
// (theme, density, haptics, privacy mode) intentionally survive a reset
// since they're cosmetic, not user data - KEPT_ON_RESET below lists every
// key that survives, with its reason.
export const RESET_KEYS = [
  STORAGE_KEYS.DEBTS,
  STORAGE_KEYS.PAYMENTS,
  STORAGE_KEYS.PAYOFF_STRATEGY,
  "@budgetark_budget_entries",
  "@budgetark_budget_limits_by_month",
  "@budgetark_savings_goals",
  // One-time "past savings are not counted" notice, about the entries above.
  "@budgetark_ef_savings_notice",
  "@budgetark_net_worth_snapshots",
  "@budgetark_asset_accounts",
  // Stock/ETF positions (synced, tombstones included - a fresh account must
  // not inherit the previous user's portfolio or hand it to a new partner).
  "@budgetark_holdings",
  // Per-account daily values behind the Bridge rise/drop tracker - derived
  // from the accounts wiped above, so it resets with them.
  "@budgetark_account_value_history",
  // Daily prices per held symbol behind the Bridge's "what moved it" split.
  "@budgetark_quote_price_history",
  "@budgetark_debt_milestones",
  "@budgetark_open_ark_setup_once",
  // Walkthrough state - without this, a fresh reset wouldn't re-show the
  // first-launch tour even though all the user's data is gone.
  "@budgetark_coachmarks",
  // Backup-reminder version - survives reset would mean the user wouldn't
  // see the "take a backup" nudge again until the next app upgrade.
  "@budgetark_backup_reminder",
  // Release-notes seen state + OTA-installed flag - fresh reset should
  // re-show the latest release notes the same way a fresh install would.
  "@budgetark_last_seen_release_notes_version",
  "@budgetark_ota_update_installed",
  // Update-check preferences - auto vs manual choice belongs to the user
  // identity, not the device, so it should reset with everything else.
  "@budgetark_update_preferences",
  // Learning progress (Charts lesson completions, resume pointer, affiliate
  // flags). Per-device state - a fresh reset should re-show every lesson as
  // unread and clear the Resume card.
  "@budgetark_learning_progress",
  "@budgetark_custom_categories",
  // Businesses expense entries are tagged with (tombstones included - a
  // fresh account must not inherit the previous user's client list).
  "@budgetark_businesses",
  // People spending is assigned to (same tombstone rationale as businesses).
  "@budgetark_people",
  "@budgetark_category_bucket_overrides",
  "@budgetark_debt_due_dismissals",
  "@budgetark_card_keepalive_dismissals",
  // Card Benefits tracker (tracked cards + the credits seen on them).
  "@budgetark_card_benefits",
  // Unlocked badges + the stats that drive them (streaks, export count,
  // review opens). Without these a fresh anonymous account inherits the
  // previous user's achievements after "Reset All Data."
  "@budgetark_achievements",
  "@budgetark_achievement_stats",
  // One-time sync backlog marker (see diffEngine.SYNC_BACKFILL_KEY). After
  // a reset there's no history left to claim as "already backfilled" - and
  // a backup restored later must get a full re-send, not incremental diffs.
  "@budgetark_sync_backfill_done_v1",
  // Its twin for the dismissed-transactions field: same reasoning - a
  // backup restored after the reset must re-send its dismissals in full.
  "@budgetark_sync_backfill_dismissals_v1",
  // Expense-tracking check-in notification settings. The nudge schedule is
  // anchored to the user's entry history, so it resets with the data (the
  // reset flow also cancels any already-scheduled notifications).
  "@budgetark_tracking_reminder_settings",
  // "Offer answered" marker for the one-time check-in offer: reset with the
  // settings it guards, so the fresh account is offered it again (as the
  // coachmarks above re-show the tour).
  "@budgetark_tracking_reminder_offer",
  // App-lock PIN record. A fresh account must not inherit the previous
  // user's PIN - after a reset there is no data left to protect, and the
  // reset drops back into first-launch onboarding.
  "@budgetark_app_lock",
  // Auto-backup preferences (the backup FILES are wiped separately by
  // clearAllAutoBackups in ProfileScreen's reset flow - RESET_KEYS only
  // clears AsyncStorage).
  "@budgetark_auto_backup_settings",
  // Month-start checking balances (cash-flow projection) + the per-device
  // once-per-month prompt marker.
  "@budgetark_month_start_balances",
  "@budgetark_month_balance_prompt",
  // Remembered bank-statement CSV column layouts (per device, see
  // statementImportMappingsStorage) - a fresh account starts with none.
  "@budgetark_statement_import_mappings",
  // Bank connections (BYO SimpleFIN/Teller) and everything hanging off them.
  // Per-device and never exported, so no backup or partner can restore
  // them - but a reset must still wipe them: a reset (or handed-down) phone
  // must not keep the previous user's bank credentials, keep fetching their
  // transactions into the fresh account, or show their account names.
  // The ingest ledger is kept on a single deleteConnection (so a reconnect
  // doesn't re-offer decided transactions); on reset there are no entries
  // left for it to protect, so it goes too. The disclosure consent resets
  // with them: a fresh account sees the off-device notice again.
  "@budgetark_connection_secrets",
  "@budgetark_bank_connections",
  "@budgetark_external_account_links",
  "@budgetark_pending_transactions",
  "@budgetark_connection_ingest_ledger",
  "@budgetark_skipped_transactions",
  "@budgetark_connections_settings",
  // Per-device data that is deliberately not synced or backed up - but
  // "not synced" is not "survives reset". Each is the previous user's
  // financial picture or choices (category rules, goals, paydays, tax
  // marks, watched symbols), and the reset dialog promises "everything in
  // BudgetArk on this device". Only cosmetic preferences (theme, density,
  // haptics, privacy mode) and device identity outlive a reset.
  "@budgetark_merchant_rules",
  "@budgetark_net_worth_goal",
  "@budgetark_paycheck_cycle",
  "@budgetark_quarterly_tax_paid",
  "@budgetark_subscription_ignored_merchants",
  "@budgetark_hidden_builtin_categories",
  "@budgetark_purchase_plan_settings",
  "@budgetark_sync_activity",
  // Live Holdings opt-in + its off-device disclosure consent, and the price
  // cache (whose symbols reveal what the previous user held).
  "@budgetark_holdings_settings",
  "@budgetark_quote_cache",
  // Which partner-sync groups to send. Pairing itself is cleared by
  // clearPairingState; the previous user's sharing choices go with it.
  "@budgetark_sync_preferences",
] as const;

/**
 * Storage keys deliberately NOT in RESET_KEYS, each with its reason.
 * `resetCoverage.test.ts` scans the source for every `@budgetark_*` key and
 * fails if one is in none of RESET_KEYS, this map or
 * CLEARED_ELSEWHERE_ON_RESET - so a new key forces a decision instead of
 * silently surviving Reset All Data (the holdings and bank-connection bugs).
 * Only cosmetic preferences, device identity and the app's own bookkeeping
 * belong here; anything the user entered or chose about their money resets.
 */
export const KEPT_ON_RESET: Readonly<Record<string, string>> = {
  "@budgetark_theme_id": "cosmetic preference",
  "@budgetark_density_id": "cosmetic preference",
  "@budgetark_surface_style_id": "cosmetic preference",
  "@budgetark_text_size_id": "cosmetic preference",
  "@budgetark_background_effects_enabled": "cosmetic preference",
  "@budgetark_haptics_enabled": "cosmetic preference",
  "@budgetark_bridge_hidden_cards": "cosmetic preference (cards hidden on the Bridge)",
  "@budgetark_language_id": "cosmetic preference (app language)",
  "@budgetark_privacy_mode": "device protection; turning it off by reset would expose the next screen",
  "@budgetark_device_id": "device identity",
  "@budgetark_master_key_device_only": "device identity: the encryption master key",
  "@budgetark_exchange_rates_settings": "device setting for public rate fetching, no user data",
  "@budgetark_fx_rates": "cache of public exchange rates",
  "@budgetark_fx_converter_rates": "cache of public exchange rates (converter)",
  "@budgetark_acked_feature_badges": "app bookkeeping: NEW badges seen on this device",
  "@budgetark_seen_feature_spotlights": "app bookkeeping: feature spotlights seen on this device",
  "@budgetark_attachment_sweep_last_run": "app bookkeeping: maintenance timestamp",
  "@budgetark_tip_nudge": "app bookkeeping: Tip Jar mention cadence, no financial data",
};

/** Keys the reset flow clears outside clearAllData, and the function that does it. */
export const CLEARED_ELSEWHERE_ON_RESET: Readonly<Record<string, string>> = {
  "@budgetark_user": "deleteAccount (storage/userStorage.ts)",
  "@budgetark_pairing": "clearPairingState (sync/pairingStorage.ts)",
  "@budgetark_sync_meta": "clearPairingState (sync/pairingStorage.ts)",
  "@budgetark_sync_peer_groups": "clearPairingState (sync/pairingStorage.ts)",
};

export class ResetIncompleteError extends Error {
  constructor(public readonly failedKeys: readonly string[]) {
    super(`Reset incomplete: ${failedKeys.length} key(s) failed to clear`);
    this.name = "ResetIncompleteError";
  }
}

const removeAllSettled = async (
  keys: readonly string[]
): Promise<string[]> => {
  const results = await Promise.allSettled(
    keys.map((key) => EncryptedStorage.removeItem(key))
  );
  const failed: string[] = [];
  results.forEach((result, idx) => {
    if (result.status === "rejected") failed.push(keys[idx]);
  });
  return failed;
};

export const clearAllData = async (): Promise<void> => {
  let failed = await removeAllSettled(RESET_KEYS);
  if (failed.length > 0) {
    // Single retry - handles transient timeouts where the underlying
    // AsyncStorage call eventually flushed but our `withTimeout` wrapper
    // already rejected.
    failed = await removeAllSettled(failed);
  }
  if (failed.length > 0) {
    throw new ResetIncompleteError(failed);
  }
};

/**
 * Reads the strategy + the timestamp it was set. New writes go through
 * `savePayoffStrategyPreference`, which stamps `updatedAt: now`. Legacy
 * data persisted as a bare string (no envelope) is normalized to the epoch
 * so any fresh remote edit wins LWW on the next sync.
 */
export const getPayoffStrategyEnvelope = async (): Promise<PayoffStrategyEnvelope | null> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEYS.PAYOFF_STRATEGY);
  if (raw === null) return null;
  // Legacy: bare string was written directly to encrypted storage before
  // the envelope existed. Synthesize an epoch-stamped envelope and write
  // it back so subsequent reads skip this branch.
  if (isPayoffStrategyPreference(raw)) {
    const legacy: PayoffStrategyEnvelope = {
      value: raw,
      updatedAt: PAYOFF_LEGACY_TIMESTAMP,
    };
    await EncryptedStorage.setItem(
      STORAGE_KEYS.PAYOFF_STRATEGY,
      JSON.stringify(legacy)
    );
    return legacy;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      isPayoffStrategyPreference((parsed as Record<string, unknown>).value) &&
      typeof (parsed as Record<string, unknown>).updatedAt === "string"
    ) {
      return parsed as PayoffStrategyEnvelope;
    }
  } catch {
    // fallthrough - treat as missing
  }
  return null;
};

export const getPayoffStrategyPreference = async (): Promise<PayoffStrategyPreference | null> => {
  const env = await getPayoffStrategyEnvelope();
  return env?.value ?? null;
};

export const savePayoffStrategyPreference = async (
  strategy: PayoffStrategyPreference
): Promise<void> => {
  const envelope: PayoffStrategyEnvelope = {
    value: strategy,
    updatedAt: new Date().toISOString(),
  };
  await EncryptedStorage.setItem(
    STORAGE_KEYS.PAYOFF_STRATEGY,
    JSON.stringify(envelope)
  );
};

/**
 * Sync-only setter that preserves an incoming peer's `updatedAt` instead of
 * stamping it `now`. Lets `applyIncomingDiff` honour LWW correctly: if Bob
 * later sends a sync without changing strategy, his value loses to Alice's
 * because Alice's stamp is older only if hers really is older.
 */
export const savePayoffStrategyEnvelope = async (
  envelope: PayoffStrategyEnvelope
): Promise<void> => {
  await EncryptedStorage.setItem(
    STORAGE_KEYS.PAYOFF_STRATEGY,
    JSON.stringify(envelope)
  );
};
