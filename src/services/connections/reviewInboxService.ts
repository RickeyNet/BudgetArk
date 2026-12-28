/**
 * BudgetArk - Bank Connections: Review Inbox Service
 * File: src/services/connections/reviewInboxService.ts
 *
 * Approve/dismiss operations for Review Inbox items, plus merchant-rule
 * management (change a rule's category, flip approve/categorize/ignore,
 * delete) with inbox re-application - including the auto-approve sweep
 * that turns items covered by an "approve" rule straight into entries.
 * Approval write order is
 * deliberate: BudgetEntry FIRST, ledger second, inbox removal last - a crash
 * mid-way leaves at worst a stale inbox row that the ingest planner will not
 * recreate (the entry's externalTxId now blocks it) and the user can dismiss.
 */

import type {
  BudgetEntry,
  BudgetEntryType,
  CategoryName,
  Debt,
  IngestLedgerEntry,
  MerchantRule,
  Payment,
  PendingTransaction,
  SavingsGoal,
  SkippedReason,
} from "../../types";
import {
  addBudgetEntry,
  getBudgetEntries,
  getBudgetEntriesIncludingDeleted,
  updateBudgetEntry,
} from "../../storage/budgetStorage";
import { entryMonthKey, isBillCandidate, isLinkedSaving } from "../../utils/billFulfillment";
import { isEntryActiveInMonth } from "../../utils/recurrence";
import { adjustAssetAccountBalances, getAssetAccounts } from "../../storage/assetAccountStorage";
import { getLinks } from "../../storage/externalAccountLinksStorage";
import { capBalanceDeltas, oneOffBalanceDeltas } from "../../utils/linkedBalance";
import { getSavingsGoals, updateSavingsGoal } from "../../storage/savingsGoalStorage";
import {
  deletePayment,
  getDebts,
  getPayments,
  recordPayment,
} from "../../storage/debtStorage";
import {
  findAlreadyLoggedPayment,
  findPromptPaymentToReplace,
  inboxPaymentId,
  nearbyManualPayments,
} from "../../utils/inboxDebtPayments";
import { roundToCents } from "../../utils/money";
import { getBusinesses } from "../../storage/businessStorage";
import { businessTenants, resolveTenantId } from "../../utils/tenants";
import {
  forgetLedgerDecision,
  getIngestLedger,
  getPendingTransactions,
  getSkippedTransactions,
  recordLedgerEntries,
  recordSkippedTransactions,
  removePendingTransaction,
  removePendingTransactions,
  removeSkippedTransaction,
  upsertPendingTransactions,
} from "../../storage/reviewInboxStorage";
import {
  deleteMerchantRule,
  getMerchantRules,
  touchRuleUsage,
  updateMerchantRule,
  upsertMerchantRule,
} from "../../storage/merchantRulesStorage";
import { generateUUID } from "../../utils/uuid";
import { sanitizeTextInput } from "../../utils/sanitize";
import { entryPersonIds, personAssignmentFields } from "../../utils/entryPeople";
import {
  pendingFingerprintFor,
  planInboxReconciliation,
  type EntryAmountCorrection,
} from "./ingest";
import {
  matchMerchantRule,
  renameForRule,
  displayMerchantName,
  replanInboxForRules,
  selectAutoApprovable,
  suggestedBusinessFor,
} from "./merchant";
import { normalizeLentTo } from "../../utils/loans";

const MAX_DESCRIPTION_LENGTH = 220;

export interface ApproveOptions {
  pendingId: string;
  category: CategoryName;
  /** Defaults to the item's sign-derived suggestedType. */
  type?: BudgetEntryType;
  /**
   * Defaults to the item's rule-suggested name (renameTo), then its raw
   * description - so bulk approval applies remembered renames.
   */
  description?: string;
  /**
   * Business to tag the entry with (expense or income). `null` = explicitly
   * personal; undefined = fall back to the item's rule-suggested business.
   */
  businessId?: string | null;
  /**
   * Tenant of that business this deposit is rent from (see
   * BudgetEntry.tenantId / utils/tenants). Deposits only, never a refund,
   * and only kept when the tenant really belongs to the business.
   * `null`/undefined = inherit the tenant of the recurring income the
   * deposit is filed against, if any. Remembered on the merchant rule
   * when `rememberRule` is set (MerchantRule.tenantId).
   */
  tenantId?: string | null;
  /**
   * Hands-free callers (rule auto-approval) set this: a deposit into a
   * business that has tenants is NOT filed unless a tenant resolved - the
   * row stays in the inbox for the user to pick who paid. Returns null.
   */
  holdForTenantPick?: boolean;
  /**
   * People to assign the entry to (expenses only) - one or many, see
   * utils/entryPeople. `null` (or `[]`) = explicitly nobody; undefined =
   * fall back to the item's rule/card-suggested people.
   */
  personIds?: readonly string[] | null;
  /**
   * Recurring bill this transaction is the actual charge for (expenses
   * only; see BudgetEntry.fulfillsRecurringId). `null` = explicitly none;
   * undefined = fall back to the item's rule-suggested bill. Always
   * re-validated against the live entries: a bill that is gone, no longer
   * recurring, or off-cycle in the transaction's month yields a plain entry.
   */
  fulfillsRecurringId?: string | null;
  /**
   * Who the money was lent to, when the transaction is a loan the user
   * expects back (expenses only; see BudgetEntry.lentTo). Free text,
   * normalized here. Never remembered on a merchant rule - a loan is a
   * one-off. `null`/undefined = not a loan.
   */
  lentTo?: string | null;
  /**
   * The deposit is money back on a purchase, not income (see
   * BudgetEntry.refund / utils/refunds): `category` is then the spending
   * category it offsets. Deposits only - ignored on an outflow. A refund
   * is never filed against an earner's income and never saves a merchant
   * rule (the rule's direction would be wrong for the merchant's charges).
   */
  refund?: boolean;
  /**
   * Savings only: the money is (true) or isn't (false) for the emergency
   * fund, see BudgetEntry.forEmergencyFund. undefined = not asked: a merchant
   * rule that remembers the mark sets it, then the repeating entry it is
   * filed against; otherwise the entry stays undecided.
   */
  forEmergencyFund?: boolean;
  /**
   * Save an auto-approve merchant rule: future fetches turn matching
   * transactions straight into entries with this category - plus the
   * entered name (when it differs from the bank's text), business, and
   * person. Callers should follow up with applyRulesToInbox() so items
   * already waiting get swept too.
   */
  rememberRule?: boolean;
}

const ledgerEntryFor = (
  item: PendingTransaction,
  status: "approved" | "dismissed",
  budgetEntryId?: string,
): IngestLedgerEntry => ({
  status,
  budgetEntryId,
  at: new Date().toISOString(),
  // Captured while the item is still pending so the planner can recognize
  // the posted twin if the provider reissues the transaction id.
  pendingFingerprint: item.pending
    ? pendingFingerprintFor(item.externalAccountId, item.amount, item.postedAt)
    : undefined,
});

/**
 * The recurring entry an approval may stand in for - a bill for an outflow,
 * an earner's recurring income for a deposit - or undefined when the
 * requested one can't be fulfilled in the transaction's month. Reads the
 * live entries so a stale rule (record deleted, made one-off, or pointing
 * across the income/expense line) never produces a dangling link that hides
 * nothing and confuses the badge. A saving linked to an account counts only
 * while that account exists: the transaction is linked to it as well.
 */
const resolveFulfillment = async (
  billId: string | undefined,
  postedAt: string,
  type: BudgetEntryType,
): Promise<BudgetEntry | undefined> => {
  if (!billId) return undefined;
  const entries = await getBudgetEntries();
  const bill = entries.find((entry) => entry.id === billId);
  if (!bill || bill.type !== type) return undefined;
  if (!isEntryActiveInMonth(bill, entryMonthKey(postedAt))) return undefined;
  if (isLinkedSaving(bill)) {
    const accounts = await getAssetAccounts();
    return accounts.some((account) => account.id === bill.linkedAccountId) ? bill : undefined;
  }
  return isBillCandidate(bill) ? bill : undefined;
};

/**
 * Moves linked accounts by what one entry change is worth. An account whose
 * balance the bank keeps up to date is left alone: it already holds the money.
 */
const settleLinkedBalances = async (
  before: readonly BudgetEntry[],
  after: readonly BudgetEntry[],
): Promise<void> => {
  const deltas = oneOffBalanceDeltas(before, after);
  if (deltas.length === 0) return;
  const [accounts, links] = await Promise.all([getAssetAccounts(), getLinks()]);
  const bankKept = new Set(
    links.filter((link) => link.updateBalance).map((link) => link.assetAccountId),
  );
  await adjustAssetAccountBalances(
    capBalanceDeltas(
      deltas.filter((delta) => !bankKept.has(delta.accountId)),
      accounts,
    ),
  );
};

/**
 * The emergency-fund mark the merchant's Savings rule remembers, so bulk and
 * hands-free approvals keep it. Only ever true: no rule means nobody decided.
 */
const rememberedFundMark = async (
  merchant: string,
): Promise<true | undefined> => {
  const rule = matchMerchantRule(merchant, await getMerchantRules());
  return rule?.category === "Savings" &&
    rule.type === "expense" &&
    rule.forEmergencyFund === true
    ? true
    : undefined;
};

/**
 * Turn one inbox item into a BudgetEntry. Returns the created entry, or null
 * when the item no longer exists (double-tap, synced away, etc.).
 */
export const approvePendingTransaction = async (
  opts: ApproveOptions,
): Promise<BudgetEntry | null> => {
  const inbox = await getPendingTransactions();
  const item = inbox.find((p) => p.id === opts.pendingId);
  if (!item) return null;

  const now = new Date().toISOString();
  const type = opts.type ?? item.suggestedType;
  const description = sanitizeTextInput(
    opts.description ??
      item.suggestedName ??
      displayMerchantName(item.description),
  )
    .slice(0, MAX_DESCRIPTION_LENGTH)
    .trim();
  // Either direction: a business pays expenses and receives payments.
  const businessId =
    opts.businessId === null
      ? undefined
      : opts.businessId ?? item.suggestedBusinessId;
  // The bill (outflow) or earner's recurring income (deposit) this stands in
  // for, re-validated against the live entries including the type match.
  const refund = type === "income" && opts.refund === true;
  const fulfilled = await resolveFulfillment(
    refund || opts.fulfillsRecurringId === null
      ? undefined
      : opts.fulfillsRecurringId ?? item.suggestedRecurringId,
    item.postedAt,
    type,
  );
  const fulfillsRecurringId = fulfilled?.id;
  // The money went where the repeating saving goes.
  const linkedAccountId =
    fulfilled && isLinkedSaving(fulfilled) ? fulfilled.linkedAccountId : undefined;
  // Expenses: who spent it. Income: the earner, inherited from the
  // recurring income the deposit is filed against (one person, never a
  // shared list - see BudgetEntry.personId).
  const people = personAssignmentFields(
    type === "expense"
      ? (opts.personIds === null
          ? []
          : opts.personIds ??
            entryPersonIds({
              personId: item.suggestedPersonId,
              personIds: item.suggestedPersonIds,
            }))
      : fulfilled?.personId
        ? [fulfilled.personId]
        : [],
  );
  const lentTo = type === "expense" ? normalizeLentTo(opts.lentTo) : undefined;
  // Rent from a tenant: the picked one, else the tenant of the recurring
  // rent this deposit stands in for - validated against the business.
  let tenantId: string | undefined;
  if (businessId && type === "income" && !refund) {
    const wanted =
      opts.tenantId ??
      (fulfilled?.businessId === businessId ? fulfilled.tenantId : undefined);
    if (wanted || opts.holdForTenantPick) {
      const business = (await getBusinesses()).find((b) => b.id === businessId);
      if (wanted) tenantId = resolveTenantId(wanted, business, { type });
      // Never decide silently whose rent this is (nothing is written yet).
      if (!tenantId && opts.holdForTenantPick && businessTenants(business).length > 0) {
        return null;
      }
    }
  }
  const forEmergencyFund =
    type === "expense" && opts.category === "Savings" && !linkedAccountId
      ? opts.forEmergencyFund ??
        (await rememberedFundMark(item.merchant)) ??
        // Filed against a repeating Savings entry: it takes that month's place.
        fulfilled?.forEmergencyFund
      : undefined;
  const entry: BudgetEntry = {
    id: generateUUID(),
    type,
    category: opts.category,
    // BudgetEntry.amount is positive dollars; `type` carries the direction.
    amount: Math.abs(item.amount),
    description: description || undefined,
    date: item.postedAt,
    createdAt: now,
    updatedAt: now,
    source: "bank",
    externalTxId: item.id,
    merchant: item.merchant || undefined,
    businessId,
    ...(tenantId ? { tenantId } : {}),
    ...people,
    fulfillsRecurringId,
    ...(linkedAccountId ? { linkedAccountId } : {}),
    lentTo,
    ...(refund ? { refund: true } : {}),
    ...(forEmergencyFund === undefined ? {} : { forEmergencyFund }),
  };

  const saved = await addBudgetEntry(entry);
  // Entry first, then balance: a crash in between can't credit it twice.
  if (linkedAccountId) {
    await settleLinkedBalances(saved.filter((other) => other.id !== entry.id), saved);
  }
  await recordLedgerEntries({
    [item.id]: ledgerEntryFor(item, "approved", entry.id),
  });
  await removePendingTransaction(item.id);

  if (opts.rememberRule && item.merchant && !refund) {
    // Only remember a rename when the saved name actually differs from the
    // bank's default text - an untouched name keeps future imports raw.
    // Compared in sanitized form on both sides (see renameForRule): the
    // saved name has been through sanitizeTextInput, the bank text hasn't,
    // so a stray control character used to pin a bogus rename.
    const renameTo = renameForRule(description, item.description);
    await upsertMerchantRule({
      id: generateUUID(),
      merchantKey: item.merchant,
      // Full auto-approve, not just a suggestion - "always do this" on
      // Approve means future imports skip the inbox entirely.
      action: "approve",
      category: opts.category,
      type,
      renameTo,
      businessId,
      // "Always" with a tenant picked: their next deposit is rent too.
      ...(tenantId ? { tenantId } : {}),
      ...(forEmergencyFund ? { forEmergencyFund: true } : {}),
      // Everyone picked, not just the first - see MerchantRule.personIds.
      ...people,
      // Remember the bill too, so next month's charge fulfils it hands-free.
      recurringEntryId: fulfillsRecurringId,
      useCount: 1,
      lastUsedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  }
  return entry;
};

/**
 * Approve a whole vendor group at once: every id becomes a BudgetEntry with
 * the SAME category (each keeps its own income/expense direction, via
 * approvePendingTransaction). When `rememberRule` is set, one auto-approve
 * merchant rule is saved - from the first item that produces one - so the
 * rest of the group and every future import from that vendor ride it; the
 * caller should follow with applyRulesToInbox() to sweep anything not in
 * the group. Returns how many entries were created. Skips ids that no
 * longer exist (already approved, synced away), and - like every other
 * hands-free path - leaves a deposit into a business that has tenants in
 * the inbox unless its tenant resolves (holdForTenantPick): one tap on a
 * vendor must never file rent that lowers nobody's balance.
 */
export const approvePendingGroup = async (
  pendingIds: readonly string[],
  category: CategoryName,
  opts?: { rememberRule?: boolean },
): Promise<number> => {
  let approved = 0;
  let remembered = false;
  for (const id of pendingIds) {
    const entry = await approvePendingTransaction({
      pendingId: id,
      category,
      rememberRule: !!opts?.rememberRule && !remembered,
      holdForTenantPick: true,
    });
    if (entry) {
      approved += 1;
      if (opts?.rememberRule) remembered = true;
    }
  }
  return approved;
};

/** Dismiss inbox items - they never become entries and never come back. */
/**
 * Skip rows: ledger first (the decision is durable and syncs), then the
 * "Recently skipped" record (so the row can be restored), inbox removal
 * last. `reason` is "user" for a Skip tap; dismissAndIgnoreMerchant passes
 * "rule" for the fan-out its new Always Skip rule causes.
 */
export const dismissPendingTransactions = async (
  pendingIds: string[],
  reason: SkippedReason = "user",
): Promise<void> => {
  if (pendingIds.length === 0) return;
  const inbox = await getPendingTransactions();
  const byId = new Map(inbox.map((item) => [item.id, item]));
  const ledgerUpdates: Record<string, IngestLedgerEntry> = {};
  const skipped: PendingTransaction[] = [];
  for (const id of pendingIds) {
    const item = byId.get(id);
    if (item) {
      ledgerUpdates[id] = ledgerEntryFor(item, "dismissed");
      skipped.push(item);
    }
  }
  await recordLedgerEntries(ledgerUpdates);
  await recordSkippedTransactions(skipped, reason);
  await removePendingTransactions(pendingIds);
};

/**
 * Put a "Recently skipped" row back in the inbox. Undoes the ledger
 * decision for its id (so a re-fetch updates the row instead of skipping
 * it) and, when the row was retired as the twin of an earlier decision,
 * strips that decision's fingerprint so it cannot claim the row again.
 * The row comes back stamped `restoredAt`, which exempts it from every
 * automatic retirement (see ingest.ts) - only Approve or Skip retire it.
 * Returns the restored row, or null when the record is gone.
 */
export const restoreSkippedTransaction = async (
  pendingId: string,
): Promise<PendingTransaction | null> => {
  const skipped = await getSkippedTransactions();
  const record = skipped.find((entry) => entry.item.id === pendingId);
  if (!record) return null;
  const now = new Date().toISOString();
  const restored: PendingTransaction = {
    ...record.item,
    missingSince: undefined,
    restoredAt: now,
    updatedAt: now,
  };
  // Order: the row is visible again BEFORE its record goes, so a crash in
  // between leaves a stale record (harmless: restoring it again is a no-op
  // upsert) rather than a row that is gone from both lists.
  await forgetLedgerDecision(pendingId);
  await upsertPendingTransactions([restored]);
  await removeSkippedTransaction(pendingId);
  return restored;
};

/**
 * Rewrite entries approved from a PENDING row whose posted twin settled
 * for a different amount (a tip, a hold replaced by the real charge). Each
 * correction applies only while the live entry still carries the pending
 * amount it was created with - an amount the user edited since (a split,
 * a fix) is theirs and stays. Idempotent, so callers run it BEFORE the
 * ledger write that would stop the planner from finding the twin again:
 * a crash in between just re-plans and re-applies next pass. Returns how
 * many entries changed. Best-effort: never throws.
 */
export const applyEntryAmountCorrections = async (
  corrections: readonly EntryAmountCorrection[],
): Promise<number> => {
  if (corrections.length === 0) return 0;
  let applied = 0;
  try {
    const entries = await getBudgetEntries();
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    for (const correction of corrections) {
      const entry = byId.get(correction.budgetEntryId);
      if (!entry || entry.amount !== correction.fromAmount) continue;
      if (!(correction.toAmount > 0)) continue;
      const saved = await updateBudgetEntry(entry.id, {
        amount: roundToCents(correction.toAmount),
      });
      if (entry.linkedAccountId) {
        await settleLinkedBalances(
          saved.map((other) => (other.id === entry.id ? entry : other)),
          saved,
        );
      }
      applied += 1;
    }
  } catch (error) {
    if (__DEV__) console.error("Entry amount correction failed:", error);
  }
  return applied;
};

/**
 * Retire inbox rows that were decided elsewhere after they were fetched -
 * a partner's approved entry or dismissed-transaction decision that arrived
 * over sync, or this device's own ledger after a crash between the ledger
 * write and the inbox removal. Runs before every bank-sync pass and after
 * every applied partner diff (see planInboxReconciliation for the rules).
 * Same crash-safe order as approval: ledger first, inbox removal last, so
 * an interrupted run leaves at worst a row the next run retires again.
 * Returns how many rows went, and the ones that went without becoming an
 * entry (now listed under "Recently skipped") so a sync pass can report
 * them instead of shrinking the inbox silently.
 */
export interface ReconcileResult {
  removed: number;
  skipped: PendingTransaction[];
}

export const reconcileInboxWithDecisions = async (): Promise<ReconcileResult> => {
  const inbox = await getPendingTransactions();
  if (inbox.length === 0) return { removed: 0, skipped: [] };
  const [ledger, entries] = await Promise.all([
    getIngestLedger(),
    getBudgetEntriesIncludingDeleted(),
  ]);
  const knownEntries = new Map<string, string>();
  for (const entry of entries) {
    if (entry.externalTxId) knownEntries.set(entry.externalTxId, entry.id);
  }
  const plan = planInboxReconciliation({
    inbox,
    ledger,
    knownEntries,
    now: new Date().toISOString(),
  });
  if (plan.removeIds.length === 0) return { removed: 0, skipped: [] };
  await applyEntryAmountCorrections(plan.amountCorrections);
  await recordLedgerEntries(plan.ledgerWrites);
  const byId = new Map(inbox.map((item) => [item.id, item]));
  const skipped: PendingTransaction[] = [];
  for (const reason of ["partner", "duplicate"] as const) {
    const items = plan.skipped
      .filter((entry) => entry.reason === reason)
      .map((entry) => byId.get(entry.id))
      .filter((item): item is PendingTransaction => item !== undefined);
    if (items.length === 0) continue;
    await recordSkippedTransactions(items, reason);
    skipped.push(...items);
  }
  await removePendingTransactions(plan.removeIds);
  return { removed: plan.removeIds.length, skipped };
};

export const dismissPendingTransaction = (pendingId: string): Promise<void> =>
  dismissPendingTransactions([pendingId]);

/**
 * File an outflow as a contribution to a purchase plan instead of an
 * expense: the amount lands on the plan's `currentAmount`, the row is
 * retired with a DISMISSED ledger entry (no BudgetEntry - a transfer into
 * savings isn't spending, and the decision still syncs so a partner's
 * inbox retires the same row), and the inbox row goes. Deliberately NOT
 * the approval order (entry, ledger, removal): approval's BudgetEntry
 * carries the externalTxId, so a crash after it still lets the reconcile
 * pass see the decision - but a credited goal carries nothing, so money
 * before ledger meant a crash left the row pending with the plan already
 * credited, and the retry double-credited. So: ledger first (the decision
 * is durable and syncs), money second, inbox removal last. A crash between
 * ledger and money leaves an un-credited row the reconcile pass retires -
 * never a double credit.
 * Returns the live goals, or null when the item or plan no longer exists.
 */
export const applyPendingTransferToPlan = async (
  pendingId: string,
  goalId: string,
): Promise<SavingsGoal[] | null> => {
  const inbox = await getPendingTransactions();
  const item = inbox.find((row) => row.id === pendingId);
  if (!item) return null;
  const amount = Math.abs(item.amount);
  if (!(amount > 0)) return null;
  const goals = await getSavingsGoals();
  const goal = goals.find((candidate) => candidate.id === goalId);
  if (!goal || goal.category === "emergency_fund") return null;

  await recordLedgerEntries({ [item.id]: ledgerEntryFor(item, "dismissed") });
  const updated = await updateSavingsGoal(goalId, {
    currentAmount: roundToCents(goal.currentAmount + amount),
  });
  await removePendingTransaction(item.id);
  return updated;
};

export interface PendingDebtPaymentResult {
  /** Live debts after the balance was reduced. */
  debts: Debt[];
  /** Live payments including the one just logged. */
  payments: Payment[];
  /** The debt, when this payment took its balance to zero. */
  paidOff: Debt | null;
  /**
   * Set when the row was matched to a payment already on the debt (the
   * due-day prompt's log, or one typed on the Debts tab) instead of being
   * logged again: the row is retired, the balance is untouched, and this
   * is the payment it was matched to. See findAlreadyLoggedPayment.
   */
  alreadyLogged: Payment | null;
  /**
   * Set when the row replaced the due-day prompt's payment for a
   * DIFFERENT amount: the prompt's estimate was reversed and the bank's
   * real amount logged in its place. This is the replaced (now deleted)
   * prompt payment, so the UI can say what changed. See
   * findPromptPaymentToReplace.
   */
  replacedEstimate: Payment | null;
}

export interface PendingDebtPaymentOptions {
  /**
   * Save an auto-approve merchant rule carrying the debt (see
   * MerchantRule.debtId): future outflows from this merchant are logged on
   * the debt without stopping in the inbox. Callers should follow up with
   * applyRulesToInbox() so rows already waiting get swept too.
   */
  rememberRule?: boolean;
}

/**
 * File an outflow as a payment on a debt instead of an expense: the amount
 * is logged through `recordPayment` (balance reduced, payment history row
 * added - exactly what "Log Payment" on the Debt tab does), the row is
 * retired with a DISMISSED ledger entry and no BudgetEntry. No entry on
 * purpose: the Budget tab's "Debt Payments" figure is derived from the
 * Payment collection plus each debt's minimum, so an entry in that category
 * on top of the payment would count the same money twice.
 *
 * Same write order as applyPendingTransferToPlan and for the same reason:
 * ledger first (the decision is durable and syncs), money second, inbox
 * removal last. The Payment id is deterministic (utils/inboxDebtPayments),
 * so a retry after a crash between ledger and money, or the partner's copy
 * of the same decision, collapses into one record instead of paying twice.
 *
 * The other double-count: the user confirmed the due-day prompt (a
 * `duemin:` Payment for the minimum) or logged the payment by hand, and
 * days later the bank's copy of that same transfer lands here. A live
 * non-bank payment on the debt with the same amount within a few days of
 * the posting date IS that payment - the row is retired (ledger + inbox)
 * with no second Payment and no balance change, and `alreadyLogged` names
 * the match so the UI can say so.
 *
 * The due-day prompt's payment is handled more strongly: it is only the
 * debt's configured minimum standing in for a payment the user said they
 * made, so the bank row - the real amount and date - REPLACES it whatever
 * the amounts (findPromptPaymentToReplace). The prompt row is reversed
 * through deletePayment (balance restored by exactly what it applied) and
 * the bank's payment logged in its place. Same amount → `alreadyLogged`,
 * as before, with a net-zero balance change; different amount →
 * `replacedEstimate`. Replacing even on an exact match matters: left in
 * place, a matched prompt row could be replaced again by a second bank
 * row that month, dropping the first payment. Returns null when the item
 * or debt no longer exists.
 */
export const applyPendingPaymentToDebt = async (
  pendingId: string,
  debtId: string,
  opts: PendingDebtPaymentOptions = {},
): Promise<PendingDebtPaymentResult | null> => {
  const inbox = await getPendingTransactions();
  const item = inbox.find((row) => row.id === pendingId);
  if (!item) return null;
  const amount = roundToCents(Math.abs(item.amount));
  if (!(amount > 0)) return null;
  const [debts, existingPayments] = await Promise.all([getDebts(), getPayments()]);
  const before = debts.find((candidate) => candidate.id === debtId);
  if (!before) return null;

  const now = new Date().toISOString();
  const promptEstimate = findPromptPaymentToReplace(
    existingPayments,
    debtId,
    item.postedAt,
  );
  const alreadyLogged = promptEstimate
    ? null
    : findAlreadyLoggedPayment(existingPayments, debtId, amount, item.postedAt);
  if (alreadyLogged) {
    await recordLedgerEntries({ [item.id]: ledgerEntryFor(item, "dismissed") });
    await removePendingTransaction(item.id);
    if (opts.rememberRule && item.merchant) {
      await rememberDebtRule(item.merchant, debtId, now);
    }
    return {
      debts,
      payments: existingPayments,
      paidOff: null,
      alreadyLogged,
      replacedEstimate: null,
    };
  }

  await recordLedgerEntries({ [item.id]: ledgerEntryFor(item, "dismissed") });
  // Reverse the prompt's estimate before logging the real payment. A crash
  // between the two leaves the row in the inbox with the estimate gone and
  // the balance restored, so a retry simply logs the bank payment.
  let balanceBefore = before.balance;
  if (promptEstimate) {
    const reverted = await deletePayment(promptEstimate.id);
    balanceBefore =
      reverted.debts.find((candidate) => candidate.id === debtId)?.balance ??
      balanceBefore;
  }
  const result = await recordPayment({
    id: inboxPaymentId(item.id),
    debtId,
    amount,
    // Dated when the bank posted it, not when it was reviewed, so it lands
    // in the same Budget month as the statement (paymentMonthKey buckets
    // by this) and the due-reminder sees the month as paid.
    date: item.postedAt,
    updatedAt: now,
  });
  await removePendingTransaction(item.id);

  if (opts.rememberRule && item.merchant) {
    await rememberDebtRule(item.merchant, debtId, now);
  }

  const after = result.debts.find((candidate) => candidate.id === debtId);
  const sameAmount =
    promptEstimate !== undefined &&
    Math.abs(promptEstimate.amount - amount) < 0.011;
  // A same-amount swap changes nothing on the balance - not a new payoff.
  const paidOff =
    !sameAmount && balanceBefore > 0 && after && after.balance <= 0 ? after : null;
  return {
    debts: result.debts,
    payments: result.payments,
    paidOff,
    // An exact match reads to the user as before: already logged.
    alreadyLogged: sameAmount ? promptEstimate : null,
    replacedEstimate: promptEstimate && !sameAmount ? promptEstimate : null,
  };
};

/**
 * Full auto-approve rule that logs this merchant's future outflows on the
 * debt hands-free. Category is the Budget's own Debt Payments bucket so
 * the rule reads sensibly in the rules list (an entry is never filed while
 * the debt exists - see MerchantRule.debtId).
 */
const rememberDebtRule = async (
  merchantKey: string,
  debtId: string,
  now: string,
): Promise<void> => {
  await upsertMerchantRule({
    id: generateUUID(),
    merchantKey,
    action: "approve",
    category: "Debt Payments",
    type: "expense",
    debtId,
    useCount: 1,
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
  });
};

/**
 * Skip one item AND remember an "ignore" rule for its merchant, so future
 * syncs auto-dismiss it (credit-card payments, debt payments, transfers).
 * Every other inbox item matching the new rule is dismissed in the same
 * pass. Returns how many items were dismissed. Items without a usable
 * merchant key fall back to a plain single dismiss.
 */
export const dismissAndIgnoreMerchant = async (
  pendingId: string,
): Promise<number> => {
  const inbox = await getPendingTransactions();
  const item = inbox.find((p) => p.id === pendingId);
  if (!item) return 0;
  if (!item.merchant) {
    await dismissPendingTransactions([pendingId]);
    return 1;
  }

  const now = new Date().toISOString();
  const rule: MerchantRule = {
    id: generateUUID(),
    merchantKey: item.merchant,
    action: "ignore",
    // Placeholders - never read while action is "ignore".
    category: "Other",
    type: item.suggestedType,
    useCount: 1,
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  await upsertMerchantRule(rule);

  const ids = inbox
    .filter(
      (p) =>
        p.id === pendingId ||
        (p.merchant ? matchMerchantRule(p.merchant, [rule]) !== undefined : false),
    )
    .map((p) => p.id);
  await dismissPendingTransactions(ids, "rule");
  return ids.length;
};

/**
 * Approve every inbox item covered by an "approve" rule, deriving the
 * entry's fields from the RULE (not the item's possibly-stale suggestions).
 * Pending, transfer-likely, and duplicate-likely items are never touched -
 * see selectAutoApprovable. Returns how many entries were created. Runs
 * after every connections sync pass and after any rule change.
 */
export const autoApproveInboxByRules = async (): Promise<number> => {
  const [inbox, rules] = await Promise.all([
    getPendingTransactions(),
    getMerchantRules(),
  ]);
  const targets = selectAutoApprovable(inbox, rules);
  // Non-bank payments never change during this sweep (it only ever adds
  // bank-logged rows), so one read serves every debt-rule target.
  const payments = targets.some(({ rule }) => rule.debtId)
    ? await getPayments()
    : [];
  let approved = 0;
  for (const { item, rule } of targets) {
    if (rule.debtId) {
      // A hand-logged or prompt-logged payment on this debt near the
      // posting date with a DIFFERENT amount is ambiguous - the user may
      // have paid more than the minimum the prompt logged, or made two
      // payments. Never decide that silently: leave the row in the inbox
      // (its debt is preselected) for the user. Same-amount matches are
      // handled inside applyPendingPaymentToDebt as "already logged".
      const nearby = nearbyManualPayments(payments, rule.debtId, item.postedAt);
      const sameAmount = findAlreadyLoggedPayment(
        payments,
        rule.debtId,
        roundToCents(Math.abs(item.amount)),
        item.postedAt,
      );
      if (nearby.length > 0 && !sameAmount) continue;
      // A debt rule logs a Payment, not an entry. Null means the item is
      // gone (nothing to do) or the debt was deleted - then fall through
      // and file a plain entry in the rule's category, the same "dangling
      // id yields a plain entry" behavior recurringEntryId has.
      const paid = await applyPendingPaymentToDebt(item.id, rule.debtId);
      if (paid) {
        await touchRuleUsage(rule.id);
        approved += 1;
        continue;
      }
    }
    const entry = await approvePendingTransaction({
      pendingId: item.id,
      category: rule.category,
      description: rule.renameTo ?? displayMerchantName(item.description),
      // null = explicitly what the rule says (or nothing), never a stale
      // per-item suggestion from an older rule version.
      // Direction-matched: an expense rule's business never lands on that
      // merchant's refund (see suggestedBusinessFor).
      businessId: suggestedBusinessFor(rule, item.suggestedType) ?? null,
      personIds: entryPersonIds(rule),
      fulfillsRecurringId: rule.recurringEntryId ?? null,
      // A deposit from a merchant the user SPENDS at is money coming back:
      // file it as a refund in the rule's spending category instead of as
      // income in it (utils/refunds).
      refund: rule.type === "expense" && item.suggestedType === "income",
      // The tenant the rule remembers (validated against the business in
      // approvePendingTransaction). A rule without one, or whose tenant is
      // gone, never files rent silently: the row waits for the user.
      tenantId: rule.tenantId ?? null,
      holdForTenantPick: true,
    });
    if (entry) {
      await touchRuleUsage(rule.id);
      approved += 1;
    }
  }
  return approved;
};

/**
 * Bring the inbox fully in line with the current rule set: refresh
 * suggestions, dismiss items covered by ignore rules, then auto-approve
 * items covered by approve rules. Call sites run this after saving an
 * "always do this" rule so the items still waiting get handled too.
 */
export const applyRulesToInbox = async (): Promise<{
  dismissedCount: number;
  recategorizedCount: number;
  autoApprovedCount: number;
}> => {
  const replan = await reapplyRulesToInbox();
  const autoApprovedCount = await autoApproveInboxByRules();
  return { ...replan, autoApprovedCount };
};

/* ─── Rule management (the "change your selection" surface) ─── */

/**
 * Re-match every inbox item against the current rule set and apply the
 * outcome: items newly covered by an "ignore" rule are dismissed (ledger
 * recorded, so they never resurface), and stale suggested categories are
 * rewritten. Rule changes can't resurrect transactions that were already
 * skipped - the ingest ledger remembers those decisions.
 */
const reapplyRulesToInbox = async (): Promise<{
  dismissedCount: number;
  recategorizedCount: number;
}> => {
  const [inbox, rules, links] = await Promise.all([
    getPendingTransactions(),
    getMerchantRules(),
    getLinks(),
  ]);
  const personIdByAccount = new Map<string, string>();
  for (const link of links) {
    if (link.personId) personIdByAccount.set(link.externalAccountId, link.personId);
  }
  const plan = replanInboxForRules(
    inbox,
    rules,
    new Date().toISOString(),
    personIdByAccount,
  );
  await dismissPendingTransactions(plan.dismissIds);
  if (plan.updatedItems.length > 0) {
    await upsertPendingTransactions(plan.updatedItems);
  }
  return {
    dismissedCount: plan.dismissIds.length,
    recategorizedCount: plan.updatedItems.length,
  };
};

export interface ChangeRuleOptions {
  ruleId: string;
  action: "categorize" | "ignore" | "approve";
  /** Required when action is "categorize"/"approve"; ignored otherwise. */
  category?: CategoryName;
  /**
   * Display name for future imports. Empty/whitespace clears the rename.
   * Omit to keep the rule's current value.
   */
  renameTo?: string;
  /**
   * Business to tag future approved expenses with. `null` clears it; omit
   * to keep the rule's current value.
   */
  businessId?: string | null;
  /**
   * People to assign future approved expenses to (one or many). `null` or
   * `[]` clears them; omit to keep the rule's current people.
   */
  personIds?: readonly string[] | null;
  /**
   * Recurring bill future approved expenses fulfil (see
   * MerchantRule.recurringEntryId). Same null/omit contract as businessId.
   */
  recurringEntryId?: string | null;
  /**
   * Debt future outflows are logged as payments on (see
   * MerchantRule.debtId). Same null/omit contract as businessId.
   */
  debtId?: string | null;
  /**
   * Tenant whose rent future deposits are (see MerchantRule.tenantId).
   * `null` clears it; omit to keep the rule's current tenant (dropped
   * anyway when the business changes). An id is kept only on an income
   * rule and only when it is a tenant of the rule's business.
   */
  tenantId?: string | null;
  /**
   * Savings from this merchant are emergency-fund money (see
   * MerchantRule.forEmergencyFund). Omit to keep the rule's current value;
   * dropped when the rule stops being a Savings expense rule.
   */
  forEmergencyFund?: boolean;
}

/**
 * Change what an existing rule does - switch between auto-approve, suggest
 * ("always categorize as X"), and "always skip", pick a different category,
 * or adjust the remembered rename/business/person - then bring the inbox in
 * line with the new behavior (including auto-approving newly covered items).
 */
export const changeMerchantRule = async (
  opts: ChangeRuleOptions,
): Promise<{
  dismissedCount: number;
  recategorizedCount: number;
  autoApprovedCount: number;
}> => {
  const rules = await getMerchantRules();
  const rule = rules.find((r) => r.id === opts.ruleId);
  if (!rule) {
    return { dismissedCount: 0, recategorizedCount: 0, autoApprovedCount: 0 };
  }
  const renameTo =
    opts.renameTo === undefined
      ? rule.renameTo
      : sanitizeTextInput(opts.renameTo).slice(0, MAX_DESCRIPTION_LENGTH).trim() ||
        undefined;
  const businessId =
    opts.businessId === undefined
      ? rule.businessId
      : opts.businessId ?? undefined;
  const people =
    opts.personIds === undefined
      ? { personId: rule.personId, personIds: rule.personIds }
      : personAssignmentFields(opts.personIds ?? []);
  const recurringEntryId =
    opts.recurringEntryId === undefined
      ? rule.recurringEntryId
      : opts.recurringEntryId ?? undefined;
  const debtId =
    opts.debtId === undefined ? rule.debtId : opts.debtId ?? undefined;
  // A tenant belongs to one business: moving the rule drops it. A newly
  // picked one is checked against that business (fail closed: an id that
  // is not its tenant is not remembered).
  let tenantId: string | undefined;
  if (opts.tenantId === undefined) {
    tenantId = businessId === rule.businessId ? rule.tenantId : undefined;
  } else if (opts.tenantId && businessId) {
    const business = (await getBusinesses()).find((b) => b.id === businessId);
    tenantId = resolveTenantId(opts.tenantId, business, { type: rule.type });
  }
  const category =
    opts.action !== "ignore" && opts.category ? opts.category : rule.category;
  const forEmergencyFund =
    category === "Savings" &&
    rule.type === "expense" &&
    (opts.forEmergencyFund ?? rule.forEmergencyFund)
      ? true
      : undefined;
  await updateMerchantRule(opts.ruleId, {
    tenantId,
    forEmergencyFund,
    action: opts.action,
    category,
    type: rule.type,
    renameTo,
    businessId,
    ...people,
    recurringEntryId,
    debtId,
  });
  return applyRulesToInbox();
};

/** Delete a rule and clear/re-derive the suggestions it produced. */
export const removeMerchantRule = async (
  ruleId: string,
): Promise<{
  dismissedCount: number;
  recategorizedCount: number;
  autoApprovedCount: number;
}> => {
  await deleteMerchantRule(ruleId);
  // The full sweep, not just the replan: deleting one rule can hand items
  // to another prefix-matching rule that auto-approves.
  return applyRulesToInbox();
};
