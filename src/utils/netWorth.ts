/**
 * BudgetArk - Net Worth Totals
 * File: src/utils/netWorth.ts
 *
 * Pure net-worth calculation: total assets (asset accounts, savings goals,
 * savings-category budget entries not already credited to an account, and
 * holdings at live quotes) minus total debt.
 */

import type {
  AssetAccount,
  BudgetEntry,
  CachedQuote,
  Debt,
  Holding,
  SavingsGoal,
} from "../types";
import { holdingsTotalValue } from "./holdingsMath";
import { entryMonthKey, fulfilledMonthsByBill } from "./billFulfillment";
import { getEmergencyFundSource } from "./emergencyFund";
import { localYearMonth } from "./entryDate";
import { addsUpMonthly, RESERVE_CATEGORIES, savedAmount } from "./savingsEntries";

export type NetWorthTotals = {
  totalAssets: number;
  totalDebt: number;
  netWorth: number;
};

type NetWorthInput = {
  entries: BudgetEntry[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
  assetAccounts: AssetAccount[];
  /**
   * Stock/ETF positions. Optional so callers that predate the holdings
   * feature (or have it opted out) keep working unchanged - they simply
   * contribute nothing.
   */
  holdings?: Holding[];
  /**
   * Latest cached prices keyed by symbol. A holding with no cached price
   * contributes 0 (see `holdingMarketValue`), so a stale/empty cache can
   * never corrupt the net-worth total.
   */
  quotes?: Record<string, CachedQuote>;
  /**
   * The user's display currency code (e.g. "USD", "SEK"). Quote prices arrive
   * in the symbol's own currency (USD for US listings, the pair's quote side
   * for crypto), so holdings are converted into this before being summed with
   * the already-localized stored balances. Omit it (or leave USD) to keep
   * holdings in their raw quote currency - a 1:1 no-op for USD portfolios.
   */
  displayCurrency?: string;
  /** units-per-USD rate table used for the conversion above (static fallback if omitted). */
  rates?: Record<string, number>;
  /** Decides which months of a repeating entry have come due. */
  now?: Date;
};

export const calculateNetWorthTotals = ({
  entries,
  debts,
  savingsGoals,
  assetAccounts,
  holdings = [],
  quotes = {},
  displayCurrency,
  rates,
  now,
}: NetWorthInput): NetWorthTotals => {
  // When the emergency fund is linked to designated savings accounts, its
  // money already lives in those accounts' balances (summed below) - counting
  // the emergency_fund goal's stored amount too would double-count the fund.
  const efLinked = getEmergencyFundSource(assetAccounts).linked;
  const goalSavings = savingsGoals.reduce(
    (sum, goal) =>
      efLinked && goal.category === "emergency_fund"
        ? sum
        : sum + goal.currentAmount,
    0,
  );
  // Reserve-category expense entries flow money INTO savings. Entries that
  // are linkedAccountId-tagged have already credited an asset account (see
  // applyMissedRecurringLinkedAccountContributions + the Add/Edit handlers in
  // BudgetScreen) - counting them again here would double-count that
  // contribution against the asset balance below.
  // A repeating entry counts once per month that has come due. Retirement and
  // Investing deliberately count one month while such an account is tracked:
  // its value already holds that money (see addsUpMonthly). One that starts in
  // a later month counts nothing yet.
  const fulfilled = fulfilledMonthsByBill(entries);
  const currentMonth = localYearMonth(now ?? new Date());
  const startsLater = (entry: BudgetEntry): boolean =>
    !!entry.recurring && entryMonthKey(entry.date) > currentMonth;
  const entrySavings = entries
    .filter(
      (entry) =>
        entry.type === "expense" &&
        RESERVE_CATEGORIES.has(entry.category) &&
        !entry.linkedAccountId,
    )
    .reduce(
      (sum, entry) =>
        sum + (addsUpMonthly(entry, assetAccounts) || startsLater(entry)
          ? savedAmount(entry, fulfilled, now)
          : entry.amount),
      0,
    );
  const totalAssetBalance = assetAccounts.reduce((sum, account) => sum + account.balance, 0);
  // Market value of stock/ETF positions (shares × latest cached price).
  // Unpriced positions contribute 0, so this can only ever add real money.
  const holdingsValue = holdingsTotalValue(holdings, quotes, { displayCurrency, rates });
  const totalAssets = goalSavings + entrySavings + totalAssetBalance + holdingsValue;
  const totalDebt = debts.reduce((sum, debt) => sum + debt.balance, 0);

  return {
    totalAssets,
    totalDebt,
    netWorth: totalAssets - totalDebt,
  };
};
