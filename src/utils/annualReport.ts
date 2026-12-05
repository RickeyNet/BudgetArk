/**
 * BudgetArk - Annual Financial Report aggregator
 * File: src/utils/annualReport.ts
 *
 * Pure, on-device aggregation of a single calendar year's financial picture:
 * debt paid, money set aside, net-worth change, top spending category, and
 * months that stayed under budget. Every figure is derived from data the app
 * already stores - no new write paths, nothing leaves the device.
 *
 * The share text intentionally contains only aggregates and percentages
 * (no debt names, descriptions, or account labels) so a screenshot/text
 * share carries no PII, matching the TODO requirement.
 */

import {
  BUDGET_CATEGORIES,
  BudgetCategory,
  BudgetEntry,
  CategoryBudgetLimit,
  NetWorthSnapshot,
  Payment,
} from "../types";
import { incomeTrackedBusinessIds, personalMonth } from "./businessProfit";
import { t } from "../i18n/translate";
import { isEarnedIncome, spendingAmount } from "./refunds";
import { normalizeMerchant } from "../services/connections/merchant";

/**
 * Categories that represent money moved *into* savings rather than spending.
 * Mirrors `RESERVE_CATEGORIES` in `utils/netWorth.ts` so "contributed" here
 * lines up with what the net-worth math counts as an asset inflow.
 */
export const RESERVE_CATEGORIES: ReadonlySet<BudgetCategory> = new Set<BudgetCategory>([
  "Savings",
  "Retirement",
  "Investing",
]);

export interface AnnualCategorySpend {
  category: BudgetCategory;
  amount: number;
  /** Percent (0-100) of the year's listed category spending. */
  share: number;
  /** amount / months counted so far in the year (12 for a past year). */
  monthlyAverage: number;
}

/** One counted occurrence of an entry inside a category (see the breakdown). */
export interface AnnualSpendLine {
  entryId: string;
  /** YYYY-MM the amount was counted in. */
  monthKey: string;
  /**
   * ISO date of a one-off entry; null for a recurring entry's monthly
   * occurrence, which has no date of its own beyond `monthKey`.
   */
  date: string | null;
  description: string;
  /** Negative for a refund (utils/refunds). */
  amount: number;
  /** A recurring entry's occurrence, or the actual charge logged for one. */
  recurring: boolean;
}

/** Entries of one category that share a name (merchant / description). */
export interface AnnualSpendGroup {
  /** Stable grouping key; "" collects entries with no description. */
  key: string;
  /** Most-used description in the group; "" when there is none. */
  label: string;
  amount: number;
  count: number;
  /** Part of `amount` that came from recurring lines. */
  recurringAmount: number;
  /** Newest first. */
  lines: AnnualSpendLine[];
}

export interface AnnualCategoryBreakdown {
  category: string;
  year: number;
  amount: number;
  recurringAmount: number;
  oneOffAmount: number;
  /** Highest amount first. */
  groups: AnnualSpendGroup[];
}

export interface AnnualNetWorth {
  start: number | null;
  end: number | null;
  change: number | null;
  /** YYYY-MM-DD of the baseline snapshot, or null when unavailable. */
  startDayKey: string | null;
  /** YYYY-MM-DD of the latest in-year snapshot, or null. */
  endDayKey: string | null;
}

export interface AnnualReportData {
  year: number;
  hasData: boolean;
  totalIncome: number;
  totalExpenses: number;
  /** income − expenses for the year. */
  netSaved: number;
  /** Sum of reserve-category expense entries (Savings/Retirement/Investing). */
  totalContributed: number;
  /** Sum of all debt payments dated in the year. */
  debtPaid: number;
  paymentCount: number;
  netWorth: AnnualNetWorth;
  /** Top spending categories (excludes reserve categories), highest first. */
  topCategories: AnnualCategorySpend[];
  /** Every spending category with a positive total, highest first. */
  categories: AnnualCategorySpend[];
  biggestCategory: AnnualCategorySpend | null;
  monthsUnderBudget: number;
  /** Months in the year that had any saved category limits to check against. */
  monthsWithLimits: number;
  /** 12 entries, Jan→Dec, for a sparkline. */
  monthlySpending: { label: string; value: number }[];
  /** netSaved / totalIncome × 100, or null when there was no income. */
  savingsRate: number | null;
}

/* ─── Month-key helpers ─── */

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** YYYY-MM for a given year + 0-based month index. */
const monthKeyFor = (year: number, monthIndex: number): string =>
  `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

const yearOfDate = (iso: string): number => new Date(iso).getFullYear();

/**
 * Last 0-based month index that counts as "actuals" for `year`: the current
 * month for the current year, 11 for a past year, -1 for a future one.
 * Recurring entries "apply" to every future month too, so counting all 12
 * reported money not yet earned/spent/saved as actuals - while debtPaid
 * (real payment rows only) stayed honest, mixing projections and actuals in
 * one card.
 */
const lastCountedMonthIndex = (year: number): number => {
  const now = new Date();
  return year === now.getFullYear()
    ? now.getMonth()
    : year > now.getFullYear()
      ? -1
      : 11;
};

/* ─── Per-month aggregation (year-scoped, recurring-aware) ─── */

interface MonthAgg {
  income: number;
  expenses: number;
  byCategory: Record<string, number>;
}

const buildMonthAggregates = (
  entries: BudgetEntry[],
  year: number
): Record<string, MonthAgg> => {
  const aggs: Record<string, MonthAgg> = {};
  for (let m = 0; m < 12; m++) {
    aggs[monthKeyFor(year, m)] = { income: 0, expenses: 0, byCategory: {} };
  }

  // For the current year, stop at the current month (see
  // lastCountedMonthIndex).
  const lastMonthIndex = lastCountedMonthIndex(year);

  // Recurring entries repeat at their configured interval from the start
  // month onward; one-offs count only in their own month; a bill's actual
  // charge replaces its estimate for that month (utils/billFulfillment).
  // Evaluated per explicit month key so any past calendar year works.
  // An income-tracking business counts as its monthly profit only
  // (utils/businessProfit) - same as the Budget tab.
  const tracked = incomeTrackedBusinessIds(entries);
  for (let m = 0; m <= lastMonthIndex; m++) {
    const key = monthKeyFor(year, m);
    const month = personalMonth(entries, key, tracked);
    aggs[key].income += month.businessProfit;
    for (const entry of month.entries) {
      if (!Number.isFinite(entry.amount) || entry.amount <= 0) continue;
      const agg = aggs[key];
      if (isEarnedIncome(entry)) {
        agg.income += entry.amount;
      } else {
        // A refund lands here as negative spending (utils/refunds).
        const spent = spendingAmount(entry);
        agg.expenses += spent;
        agg.byCategory[entry.category] =
          (agg.byCategory[entry.category] ?? 0) + spent;
      }
    }
  }

  return aggs;
};

/* ─── Net worth change over the year ─── */

const buildNetWorthForYear = (
  snapshots: NetWorthSnapshot[],
  year: number
): AnnualNetWorth => {
  const empty: AnnualNetWorth = {
    start: null,
    end: null,
    change: null,
    startDayKey: null,
    endDayKey: null,
  };
  if (snapshots.length === 0) return empty;

  // Storage already returns these sorted by dayKey ascending.
  const yearPrefix = `${year}-`;
  const inYear = snapshots.filter((s) => s.dayKey.startsWith(yearPrefix));
  if (inYear.length === 0) return empty;

  // Prefer the last snapshot from before the year as the baseline so the
  // change reflects the full year's movement, not just the gap between the
  // first and last in-year captures.
  const priorBaseline = [...snapshots]
    .filter((s) => s.dayKey < `${year}-01-01`)
    .pop();

  const startSnap = priorBaseline ?? inYear[0];
  const endSnap = inYear[inYear.length - 1];

  return {
    start: startSnap.netWorth,
    end: endSnap.netWorth,
    change: endSnap.netWorth - startSnap.netWorth,
    startDayKey: startSnap.dayKey,
    endDayKey: endSnap.dayKey,
  };
};

/* ─── Public API ─── */

export interface AnnualReportInputs {
  entries: BudgetEntry[];
  payments: Payment[];
  snapshots: NetWorthSnapshot[];
  limitsByMonth: Record<string, CategoryBudgetLimit[]>;
}

/**
 * Calendar years that have *any* data (budget entries, payments, or net-worth
 * snapshots), most recent first. The current year is always included so the
 * picker is never empty on a fresh install.
 */
export const listReportYears = (inputs: {
  entries: BudgetEntry[];
  payments: Payment[];
  snapshots: NetWorthSnapshot[];
}): number[] => {
  const years = new Set<number>();
  years.add(new Date().getFullYear());

  for (const e of inputs.entries) {
    const y = yearOfDate(e.date);
    if (Number.isFinite(y)) years.add(y);
  }
  for (const p of inputs.payments) {
    const y = yearOfDate(p.date);
    if (Number.isFinite(y)) years.add(y);
  }
  for (const s of inputs.snapshots) {
    const y = parseInt(s.dayKey.slice(0, 4), 10);
    if (Number.isFinite(y)) years.add(y);
  }

  return [...years].sort((a, b) => b - a);
};

export const buildAnnualReport = (
  year: number,
  { entries, payments, snapshots, limitsByMonth }: AnnualReportInputs
): AnnualReportData => {
  const monthAggs = buildMonthAggregates(entries, year);

  let totalIncome = 0;
  let totalExpenses = 0;
  let totalContributed = 0;
  const categoryTotals: Partial<Record<BudgetCategory, number>> = {};
  const monthlySpending: { label: string; value: number }[] = [];

  for (let m = 0; m < 12; m++) {
    const agg = monthAggs[monthKeyFor(year, m)];
    totalIncome += agg.income;
    totalExpenses += agg.expenses;
    monthlySpending.push({ label: MONTH_LABELS[m], value: agg.expenses });

    for (const [cat, amount] of Object.entries(agg.byCategory) as [
      BudgetCategory,
      number,
    ][]) {
      if (RESERVE_CATEGORIES.has(cat)) {
        totalContributed += amount;
      } else {
        categoryTotals[cat] = (categoryTotals[cat] ?? 0) + amount;
      }
    }
  }

  const positiveTotals = (
    Object.entries(categoryTotals) as [BudgetCategory, number][]
  ).filter(([, amount]) => amount > 0);
  const listedSpending = positiveTotals.reduce((sum, [, amount]) => sum + amount, 0);
  const monthsCounted = Math.max(1, lastCountedMonthIndex(year) + 1);
  const topCategories: AnnualCategorySpend[] = positiveTotals
    .map(([category, amount]) => ({
      category,
      amount,
      share: (amount / listedSpending) * 100,
      monthlyAverage: amount / monthsCounted,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Debt paid: payments dated within the calendar year.
  let debtPaid = 0;
  let paymentCount = 0;
  for (const p of payments) {
    if (!Number.isFinite(p.amount) || p.amount <= 0) continue;
    if (yearOfDate(p.date) !== year) continue;
    debtPaid += p.amount;
    paymentCount += 1;
  }

  // Months under budget: only months that actually have saved limits count
  // toward the denominator. Limit history retains a full trailing year (13
  // months), so the current calendar year is fully checkable; years older
  // than that have aged-out limits - we report "X / Y" against the months
  // we can still verify.
  let monthsUnderBudget = 0;
  let monthsWithLimits = 0;
  for (let m = 0; m < 12; m++) {
    const key = monthKeyFor(year, m);
    const limits = limitsByMonth[key];
    if (!limits || limits.length === 0) continue;
    monthsWithLimits += 1;
    const byCategory = monthAggs[key].byCategory;
    const allUnder = limits.every(
      (lim) => (byCategory[lim.category] ?? 0) <= lim.monthlyLimit
    );
    if (allUnder) monthsUnderBudget += 1;
  }

  const netWorth = buildNetWorthForYear(snapshots, year);
  const netSaved = totalIncome - totalExpenses;
  const savingsRate =
    totalIncome > 0 ? (netSaved / totalIncome) * 100 : null;

  const hasData =
    totalIncome > 0 ||
    totalExpenses > 0 ||
    totalContributed > 0 ||
    debtPaid > 0 ||
    netWorth.change != null;

  return {
    year,
    hasData,
    totalIncome,
    totalExpenses,
    netSaved,
    totalContributed,
    debtPaid,
    paymentCount,
    netWorth,
    topCategories: topCategories.slice(0, 5),
    categories: topCategories,
    biggestCategory: topCategories[0] ?? null,
    monthsUnderBudget,
    monthsWithLimits,
    monthlySpending,
    savingsRate,
  };
};

/* ─── Category breakdown (what is inside one category) ─── */

/**
 * Grouping key for a line: the normalized name on the entry, so "COSTCO
 * WHSE #1234" and "Costco Whse #0456" land together and a bank import
 * renamed "Claude" joins a hand-typed "claude". Falls back to the raw
 * text when normalization strips everything (a description that is only
 * digits), then to the stored merchant key, then "" (no description).
 */
const spendGroupKey = (entry: BudgetEntry): string => {
  const description = entry.description?.trim() ?? "";
  return (
    normalizeMerchant(description) ||
    description.toUpperCase() ||
    entry.merchant?.trim() ||
    ""
  );
};

/**
 * Everything counted toward `category` in `year`, grouped by name, with a
 * recurring vs one-time split. Walks the same months through the same
 * `personalMonth` rule as `buildAnnualReport`, so the breakdown's total
 * always equals the category's amount in the report.
 *
 * Unlike the share text this DOES carry entry descriptions - it is for the
 * on-screen detail view only and must never be fed to
 * `formatAnnualReportShareText`.
 */
export const buildAnnualCategoryBreakdown = (
  year: number,
  entries: BudgetEntry[],
  category: string
): AnnualCategoryBreakdown => {
  interface GroupAcc extends AnnualSpendGroup {
    labelCounts: Map<string, number>;
  }
  const groups = new Map<string, GroupAcc>();
  let amount = 0;
  let recurringAmount = 0;

  const tracked = incomeTrackedBusinessIds(entries);
  const lastMonthIndex = lastCountedMonthIndex(year);
  for (let m = 0; m <= lastMonthIndex; m++) {
    const monthKey = monthKeyFor(year, m);
    for (const entry of personalMonth(entries, monthKey, tracked).entries) {
      if (entry.category !== category) continue;
      if (!Number.isFinite(entry.amount) || entry.amount <= 0) continue;
      if (isEarnedIncome(entry)) continue;
      const spent = spendingAmount(entry);
      const recurring = !!entry.recurring || !!entry.fulfillsRecurringId;
      const description = entry.description?.trim() ?? "";

      const key = spendGroupKey(entry);
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          label: "",
          amount: 0,
          count: 0,
          recurringAmount: 0,
          lines: [],
          labelCounts: new Map(),
        };
        groups.set(key, group);
      }
      group.amount += spent;
      group.count += 1;
      if (recurring) group.recurringAmount += spent;
      const labelText = description || (key ? entry.merchant?.trim() ?? "" : "");
      if (labelText) {
        group.labelCounts.set(labelText, (group.labelCounts.get(labelText) ?? 0) + 1);
      }
      group.lines.push({
        entryId: entry.id,
        monthKey,
        date: entry.recurring ? null : entry.date,
        description,
        amount: spent,
        recurring,
      });

      amount += spent;
      if (recurring) recurringAmount += spent;
    }
  }

  const sortKey = (line: AnnualSpendLine): string =>
    `${line.monthKey}|${line.date ?? ""}`;
  const result: AnnualSpendGroup[] = [...groups.values()]
    .map(({ labelCounts, ...group }) => {
      // Most-used spelling wins; Map order makes ties go to the first seen.
      let label = "";
      let best = 0;
      for (const [text, count] of labelCounts) {
        if (count > best) {
          best = count;
          label = text;
        }
      }
      return {
        ...group,
        label,
        lines: [...group.lines].sort((a, b) => sortKey(b).localeCompare(sortKey(a))),
      };
    })
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));

  return {
    category,
    year,
    amount,
    recurringAmount,
    oneOffAmount: amount - recurringAmount,
    groups: result,
  };
};

/**
 * Builds the shareable summary. Aggregates and percentages only - no debt
 * names, entry descriptions, or account labels - so sharing leaks no PII.
 */
export const formatAnnualReportShareText = (
  data: AnnualReportData,
  formatCurrency: (n: number) => string
): string => {
  const lines: string[] = [];
  lines.push(t("helpers.planning.annualReport.title", { year: data.year }));
  lines.push("");
  lines.push(
    t("helpers.planning.annualReport.debtPaid", { amount: formatCurrency(data.debtPaid) })
  );
  lines.push(
    t("helpers.planning.annualReport.setAside", {
      amount: formatCurrency(data.totalContributed),
    })
  );

  if (data.netWorth.change != null) {
    const change = data.netWorth.change;
    const sign = change > 0 ? "+" : change < 0 ? "−" : "";
    lines.push(
      t("helpers.planning.annualReport.netWorth", {
        amount: `${sign}${formatCurrency(Math.abs(change))}`,
      })
    );
  }

  if (data.savingsRate != null) {
    lines.push(
      t("helpers.planning.annualReport.savingsRate", { rate: Math.round(data.savingsRate) })
    );
  }

  if (data.monthsWithLimits > 0) {
    lines.push(
      t("helpers.planning.annualReport.monthsUnderBudget", {
        under: data.monthsUnderBudget,
        total: data.monthsWithLimits,
      })
    );
  }

  if (data.biggestCategory) {
    // Built-in category names are persisted keys; show the display name.
    const category = data.biggestCategory.category;
    const isBuiltIn = (BUDGET_CATEGORIES as readonly string[]).includes(category);
    lines.push(
      t("helpers.planning.annualReport.topCategory", {
        category: isBuiltIn ? t(`categories.${category as BudgetCategory}`) : category,
      })
    );
  }

  lines.push("");
  lines.push(t("helpers.planning.annualReport.footer"));
  return lines.join("\n");
};
