/**
 * BudgetArk - English strings: Bridge tab (reports)
 * File: src/i18n/locales/en/bridgeReports.ts
 *
 * Covers: AnnualReportView + AnnualCategoryDetail (the Year tab of the Budget
 * tab's Insights sheet; the keys stay under bridge.reports.annual), NetWorthHistoryCard, CashFlowChart, TrackingStripCard, Medal.
 * The annual report's SHARE text is built by utils/annualReport and is not
 * in this tree yet.
 */

export const bridgeReports = {
  annual: {
    title: "Annual Report",
    empty: {
      title: "Nothing logged for {{year}}",
      body: "Add budget entries, record debt payments, or track accounts and your {{year}} report will fill in automatically.",
    },
    tiles: {
      debtPaid: "Debt paid",
      payments_one: "{{count}} payment",
      payments_other: "{{count}} payments",
      setAside: "Set aside",
      setAsideHint: "Savings · Retire · Invest",
      netWorthChange: "Net worth change",
      notEnoughHistory: "Not enough history",
      startVsEnd: "Start vs. end of year",
      savingsRate: "Savings rate",
      savingsRateHint: "Income kept, not spent",
    },
    cashFlow: {
      title: "Cash Flow",
      income: "Income",
      expenses: "Expenses",
      netSaved: "Net saved",
    },
    underBudget: {
      title: "Months Under Budget",
      hint: "Months where every category with a limit stayed under it. A full year of limits is kept, so the current year is fully covered; older years may have aged-out limits.",
    },
    topCategories: "Top Spending Categories",
    trend: "Spending by Month",
    categories: {
      showAll: "Show all categories ({{count}})",
      showTop: "Show top 5 only",
      rowMeta: "{{share}}% of spending · {{average}}/mo",
      hint: "Tap a category to see what's in it.",
      openA11y: "Show what's in {{category}}",
    },
    detail: {
      recurring: "Recurring",
      oneOff: "One-time",
      groupsTitle: "Where it went",
      groupsHint: "Entries are grouped by their name. Tap a group to see every entry in it.",
      noDescription: "No description",
      groupMeta: "{{count}}× · {{share}}%",
      openGroupA11y: "Show entries for {{name}}, {{amount}}",
      entriesHint: "Tap an entry to edit it in the Budget tab.",
      refund: "Refund",
      openEntryA11y: "Edit {{name}}, {{amount}}",
      empty: "Nothing counted in this category for {{year}}.",
      vsMore: "{{amount}} more than {{year}}",
      vsLess: "{{amount}} less than {{year}}",
      vsSame: "Same as {{year}}",
      vsNew: "Nothing here in {{year}}",
      vsSameMonths: "Compared with the same months of {{year}}.",
      monthHint: "Tap a month to focus on it.",
      monthFocused: "Showing {{month}} only. Tap it again for the whole year.",
      monthA11y: "{{month}}, {{amount}}",
      emptyMonth: "Nothing spent here in {{month}}.",
    },
    share: {
      button: "Share summary",
      a11y: "Share annual summary",
      note: "Shares totals and percentages only - no names or details.",
    },
  },
  history: {
    title: "Net Worth",
    subtext: "Assets {{assets}} · Debt {{debt}}",
    ranges: {
      "7D": "7D",
      "30D": "30D",
      ALL: "All",
    },
    change: "Change",
    sinceStart: "Since start",
    rangeChange: "{{range}} change",
    empty: "Tracking starts when first snapshot saves.",
    footer: "Daily snapshots. History starts now. Drag along the line to see a day's value.",
    chartA11y: "Net worth chart. Drag along it to read a day's net worth.",
    moved: {
      title: "What moved it",
      market: "Market movement",
      debtDown: "Debt paid down",
      debtUp: "Debt added",
      added: "Saved or added",
      withdrawn: "Spent or withdrawn",
      marketNote: "Market movement is the price change on holdings tracked by ticker. Everything else that changed your accounts counts as saved or withdrawn.",
      marketSince: "Prices were first recorded on {{date}}, so market movement is counted from then. Earlier price changes are inside the saved or withdrawn line.",
      marketPending: "Market movement gets its own line once prices have been recorded on two different days.",
    },
  },
  cashFlowChart: {
    title: "Monthly Cash Flow",
    subtitle: "Income vs Expenses",
    legendIn: "In",
    legendOut: "Out",
    scrub: "{{label}} · In {{income}} · Out {{expense}} · Net {{net}}",
    chartA11y: "Cash flow chart. Drag along it to read a month's income, expenses and net.",
    empty: "Add a few months of income and expenses to see cash flow.",
  },
  trackingStrip: {
    eyebrow: "THIS MONTH",
    budgetLink: "Budget ›",
    openBudgetA11y: "Open the Budget tab",
    spentOfLimits: "Spent {{spent}} of {{limits}} limits",
    spentThisMonth: "Spent {{spent}} this month",
    empty: "Nothing logged yet. Add your first purchase or paycheck and it shows up here.",
    openEntryA11y: "Open {{label}}, {{amount}}",
    addEntry: "+ Add entry",
    addEntryA11y: "Add a budget entry",
  },
} as const;
