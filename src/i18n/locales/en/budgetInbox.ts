/**
 * BudgetArk - English strings: Budget tab (inbox)
 * File: src/i18n/locales/en/budgetInbox.ts
 *
 * Covers: ReviewInboxModal.tsx (bank-import review inbox). Section titles
 * ("Likely transfers", day labels) come from utils/reviewInboxSections and
 * the unusual-charge line from utils/unusualCharges - not in this tree yet.
 */

export const budgetInbox = {
  title: "Review Inbox",
  subtitle: {
    waiting_one: "{{count}} imported transaction waiting for approval",
    waiting_other: "{{count}} imported transactions waiting for approval",
    empty: "Nothing to review",
  },
  header: {
    rules: "Rules",
    sync: "Sync",
  },
  groupBy: {
    label: "Group by",
    date: "Date",
    vendor: "Vendor",
  },
  bulk: {
    approving: "Approving...",
    approveSuggested: "Approve {{count}} with suggested categories",
    skipAll: "Skip all",
    categorizeAll: "Categorize all",
    close: "Close",
    alwaysFileVendor: "Always file this vendor here",
    working: "Working...",
    approveGroupAs: "Approve {{count}} as {{category}}",
    tenantHeld:
      "Deposits into a rental with tenants stay in the inbox - open each one to pick who paid.",
    confirmApproveTitle: "Approve {{count}} with suggested categories?",
    confirmApproveMessage:
      "Each one is added to your budget under its suggested category. You can still edit or delete any of them in the Budget tab.",
    confirmApprove: "Approve",
    confirmSkipTitle: "Skip all {{count}}?",
    confirmSkipMessage:
      "They move to Recently skipped, where each one can be restored to the inbox.",
  },
  empty: "Inbox zero. New transactions land here after a sync.",
  row: {
    noDescription: "(no description)",
    pending: "pending",
    suggested: "suggested: {{category}}",
    deletedBusiness: "(deleted business)",
    deletedPerson: "(deleted person)",
    deletedDebt: "(deleted debt)",
  },
  form: {
    nameLabel: "NAME",
    namePlaceholder: "Name this transaction",
    categoryLabel: "CATEGORY",
    appliesToBill: "APPLIES TO BILL",
    notABill: "Not a bill",
    appliesToIncome: "WHOSE PAYCHECK?",
    notAPaycheck: "Not a paycheck",
    incomeOption: "{{name}} · est. {{amount}}/mo",
    incomeHint:
      "One of this month's paychecks for someone in your household. Their monthly estimate shrinks by this paycheck's share so income isn't counted twice - and once every expected paycheck has landed, the month shows what was really deposited.",
    billOption: "{{name}} · est. {{amount}}",
    debtOption: "{{name}} · min {{amount}}",
    debtHint:
      "Logged as a payment on this debt - its balance and payment history update on the Debts tab, and the Budget counts it under Debt Payments. No separate expense is created, and the category above is not used. Tick \"Always do this\" below and future payments to this merchant are logged on the debt without stopping here.",
    businessLabel: "BUSINESS",
    tenantLabel: "RENT FROM TENANT",
    tenantNone: "Not rent",
    personal: "Personal",
    peopleLabel: "PEOPLE",
    unassigned: "Unassigned",
    refundLabel: "This is a refund, not income",
    refundHint: "Pick the spending category it came from. It lowers that category's spending this month and stays out of your income.",
    lentToLabel: "LENT TO SOMEONE?",
    lentToHint:
      "Money you expect back? Name who has it and track what they pay back under Profile → People → Owed to You.",
    lentToPlaceholder: "Leave blank if this isn't a loan",
    lentToChip: "Lent to {{name}}",
    planLabel: "ADD TO A PURCHASE PLAN",
    planHint:
      "Moved this money into savings for one of your plans? Tap the plan and the amount lands on its balance instead of being filed as an expense.",
    planChipA11y: "Add {{amount}} to {{plan}}",
    planToGo: " · {{amount}} to go",
    planFunded: " · funded",
    rememberRule:
      "Always do this for \"{{merchant}}\" - on Approve, matching transactions here and in future imports are approved automatically with these choices; on Skip, it never imports again",
  },
  billSuggest: {
    title: "🧾 Looks like a monthly bill",
    body_one:
      "{{label}} has posted once a month for {{count}} month, averaging {{amount}}. Make it a recurring bill and this charge - and future ones - file against it instead of stacking on the estimate.",
    body_other:
      "{{label}} has posted once a month for {{count}} months, averaging {{amount}}. Make it a recurring bill and this charge - and future ones - file against it instead of stacking on the estimate.",
    creating: "Creating...",
    create: "Make it a recurring bill · {{amount}}/mo",
  },
  ruleNudge: {
    title: "🔁 You've done this before",
    body_one:
      "You've approved \"{{merchant}}\" as {{category}} {{count}} time. Make it a rule and future imports from this merchant approve themselves with the same category.",
    body_other:
      "You've approved \"{{merchant}}\" as {{category}} {{count}} times. Make it a rule and future imports from this merchant approve themselves with the same category.",
    saving: "Saving...",
    alwaysApproveAs: "Always approve as {{category}}",
  },
  actions: {
    skip: "Skip",
    alwaysSkip: "Always Skip",
    saving: "Saving...",
    logPayment: "Log Payment",
    alwaysLogPayment: "Always Log Payment",
    approve: "Approve",
    alwaysApprove: "Always Approve",
  },
  /** "Recently skipped": rows that left the inbox without an entry, restorable. */
  skipped: {
    toggle: "Recently skipped · {{count}}",
    title: "Recently skipped",
    subtitle:
      "Transactions that left the inbox without being approved in the last {{days}} days - skipped by you, by a rule, by your partner's phone, or by a sync match. Restore one and it returns to the inbox; a restored transaction is never skipped automatically again.",
    back: "Back to inbox",
    restore: "Restore",
    restoring: "Restoring...",
    empty: "Nothing skipped recently.",
    when: "Skipped {{date}}",
    reason: {
      user: "You skipped it",
      rule: "Skipped by an Always Skip rule",
      partner: "Skipped on your partner's phone",
      duplicate: "Matched a transaction already reviewed",
      stale: "The bank stopped reporting this pending charge",
    },
  },
  /** "Recently approved": bank entries approved lately, editable in place. */
  approved: {
    toggle: "Recently approved · {{count}}",
    title: "Recently approved",
    subtitle:
      "Transactions approved in the last {{days}} days - by you, by a rule, or on your partner's phone. Tap one to change its name, category, people or business; the entry in your budget updates right away. Transactions logged as a debt payment or added to a purchase plan aren't listed here.",
    empty: "Nothing approved recently.",
    when: "Approved {{date}}",
    save: "Save changes",
    saving: "Saving...",
  },
  notices: {
    syncSkipped_one:
      "{{count}} transaction was skipped during this sync - see Recently skipped below.",
    syncSkipped_other:
      "{{count}} transactions were skipped during this sync - see Recently skipped below.",
    syncAutoApproved_one: "{{count}} transaction was auto-approved by your rules.",
    syncAutoApproved_other: "{{count}} transactions were auto-approved by your rules.",
    alreadyLogged:
      "Already on the Debts tab - matched to the {{amount}} payment logged {{date}}. Nothing was counted twice.",
    replacedEstimate:
      "Replaced the {{estimate}} minimum you confirmed {{date}} with the {{amount}} your bank shows. The payment is counted once.",
  },
  errors: {
    restore: "Couldn't restore this transaction.",
    change: "Couldn't save this change.",
    load: "Couldn't load the inbox.",
    approve: "Couldn't approve this transaction.",
    skip: "Couldn't skip this transaction.",
    addToPlan: "Couldn't add this to the plan.",
    logDebtPayment: "Couldn't log this debt payment.",
    skipMany: "Couldn't skip those transactions.",
    createBill: "Couldn't create the recurring bill.",
    categorizeVendor: "Couldn't categorize this vendor's transactions.",
    bulkApprove: "Couldn't approve all of the suggested transactions.",
    sync: "Couldn't sync your accounts.",
  },
} as const;
