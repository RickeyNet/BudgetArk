/**
 * BudgetArk - English strings: Budget tab (screen)
 * File: src/i18n/locales/en/budgetScreen.ts
 *
 * Covers: BudgetScreen.tsx (the tab shell: header, month nav, sections, alerts).
 * Bucket labels are keyed by the BudgetBucket id ("needs" | "wants" |
 * "savings") so the screen can translate a bucket it only knows by id;
 * the English `BUDGET_BUCKET_LABELS` table in src/data stays the storage/
 * report vocabulary.
 */

export const budgetScreen = {
  header: {
    title: "Budget",
    subtitle: "Track income, expenses, and category limits.",
    billCalendarA11y: "Bill calendar",
    searchA11y: "Search debts, payments, and budget entries",
    inboxA11y: "Review inbox, {{count}} waiting",
  },
  monthNav: {
    previousA11y: "Previous month",
    nextA11y: "Next month",
  },
  insights: {
    title: "Insights",
    hint: "Trends, changes, streaks, and your year in review",
  },
  summary: {
    income: "Income",
    spent: "Spent",
    net: "Net",
    plannedMinimums: "Includes {{amount}} planned debt minimums from the Debts tab",
    retirement: "Plus {{amount}} into your 401(k) this month (not counted as income)",
    taxSetAside: "Set aside {{amount}} of this month's 1099 income for taxes",
    paychecksIn: "{{received}} of {{expected}} paychecks in · est. for the rest",
    paychecksAllIn_one: "{{count}} paycheck in",
    paychecksAllIn_other: "{{count}} paychecks in",
    monthlyEstimate: "Monthly estimate · tap to edit",
    /** Income-list line for a business the user tracks income for: its profit counts, a loss does not. */
    businessProfit: "profit",
    businessLoss: "{{amount}} loss · not counted",
    businessAddIncome: "+ Income",
    businessAddExpense: "+ Expense",
    businessRentOwed: "Tenants owe {{amount}}",
    deletedPerson: "(deleted person)",
  },
  selection: {
    cancelA11y: "Cancel selection",
    selected_one: "{{count}} selected",
    selected_other: "{{count}} selected",
    recategorize: "Recategorize",
    recategorizeA11y: "Recategorize selected entries",
    deleteA11y: "Delete selected entries",
    moveTitle_one: "Move {{count}} entry to…",
    moveTitle_other: "Move {{count}} entries to…",
  },
  bucket: {
    title: "Reassign Bucket",
    currently: " - currently {{bucket}}",
    useDefault: "Use default ({{bucket}})",
  },
  limit: {
    title: "Set Monthly Limit",
    placeholder: "0.00",
    hint: "Leave empty to remove limit.",
  },
  /** Linking a repeating entry that has already saved for some months. */
  linkPast: {
    title: "Already in this balance?",
    body: "This entry has saved {{amount}} so far. Does the balance of {{account}} already include that money?",
    included: "Yes, it's included",
    add: "No, add it",
  },
  /** Changing or deleting a repeating Savings entry with past months. */
  keepSavings: {
    title: "Keep past savings?",
    editBody:
      "This entry repeats and has saved {{amount}} in past months. Keep that as it is and use your change from now on, or change every month?",
    deleteBody:
      "You have saved {{amount}} with repeating entries. Keep that money and only stop repeating, or delete every month?",
    linkedEditBody:
      "This entry has put {{amount}} into {{account}}. Keep that in the balance and use your change from now on, or change every month and take it out?",
    linkedDeleteBody:
      "You have saved {{amount}} with repeating entries that go into a linked account. Keep that money in the balance and only stop repeating, or delete every month and take the money out?",
    keep: "Keep past savings",
    editAll: "Change every month",
    deleteAll: "Delete every month",
  },
  undo: {
    edited: "Edited \"{{label}}\"",
    deleted: "Deleted \"{{label}}\"",
    deletedEntry: "Deleted entry",
    deletedCount_one: "Deleted {{count}} entry",
    deletedCount_other: "Deleted {{count}} entries",
    moved_one: "Moved {{count}} entry to {{category}}",
    moved_other: "Moved {{count}} entries to {{category}}",
  },
} as const;
