/**
 * BudgetArk - English strings: Debts tab (card benefits)
 * File: src/i18n/locales/en/debtsBenefits.ts
 *
 * Covers: CardBenefitsCard (the Debts-tab tile) and CardBenefitsModal.
 * Card and benefit NAMES are not here: they are US product names kept in
 * data/cardBenefitsCatalog.ts and shown as written.
 */

export const debtsBenefits = {
  tile: {
    eyebrow: "CARD BENEFITS",
    emptyTitle: "Are your cards paying for themselves?",
    emptyBody: "See the credits that come with your premium cards and which ones you have not used yet.",
    leftNow: "{{amount}} in credits to use",
    allUsed: "Every current credit is used",
    tracked: "Cards tracked: {{count}}",
    openA11y: "Open card benefits",
  },
  title: "Card benefits",
  subtitle: "Terms checked {{date}}",
  insights: {
    title: "What to do next",
    none: "Nothing needs your attention right now.",
    missedSpend: "You bought something the {{card}} {{benefit}} covers, but no credit posted. Pay with that card to get {{amount}} back.",
    missedSpendEnroll: "You bought something the {{card}} {{benefit}} covers, but no credit posted. Check the benefit is switched on in your card's app, then pay with that card to get {{amount}} back.",
    expiring: "{{amount}} of your {{card}} {{benefit}} goes away in {{days}} days.",
    expiringToday: "{{amount}} of your {{card}} {{benefit}} goes away today.",
    streak: "Your {{card}} {{benefit}} has gone unused {{count}} times in a row. That is {{amount}} left unclaimed.",
    renewal: "Your {{card}} fee of {{fee}} is due in about {{days}} days. This year the card has given back {{captured}}.",
    covered: "Your {{card}} has paid for itself: {{captured}} back against a {{fee}} fee.",
  },
  card: {
    earned: "{{captured}} back of a {{fee}} fee",
    earnedNoFee: "{{captured}} back this year",
    offer: "{{available}} on offer this year",
    missed: "{{amount}} missed",
    linked: "Credits are detected from your bank sync.",
    unlinked: "Not linked to a bank account. Tap a benefit when you use it.",
    renewsIn: "Annual fee posts in {{month}} · {{days}} days away",
    renewalUnknown: "Set the month your annual fee posts",
    renewalHint: "Which month does your annual fee post?",
    remove: "Stop tracking this card",
    removeTitle: "Stop tracking {{card}}?",
    removeBody: "Its benefit history on this device is cleared.",
    removeConfirm: "Stop tracking",
  },
  benefit: {
    left: "{{amount}} left · {{days}} days",
    leftToday: "{{amount}} left · ends today",
    used: "Used",
    usedOf: "{{used}} of {{amount}}",
    manualHint: "Not shown on your statement. Tap when you use it.",
    enroll: "Needs switching on in your card's app.",
    cadence: {
      monthly: "Monthly",
      quarterly: "Quarterly",
      semiannual: "Twice a year",
      annual: "Yearly",
    },
    markA11y: "Mark {{benefit}} as used",
    unmarkA11y: "Undo marking {{benefit}} as used",
  },
  add: {
    title: "Add a card",
    hint: "A card on a linked bank account is added by itself when its name is recognised. Add any other card here.",
    fee: "{{fee}} a year",
    whichAccount: "Which account is your {{card}}?",
    noAccount: "None of these",
  },
  footer: "Benefit terms were last checked in {{date}}, and issuers change them often, so confirm the details on your card's own page. Only credits that appear on your statement can be detected. In-app credits and perks are marked by hand.",
};
