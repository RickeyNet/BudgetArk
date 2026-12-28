/**
 * BudgetArk - English strings: shared modals (engage)
 * File: src/i18n/locales/en/modalsEngage.ts
 *
 * Covers: TipJarModal, TrackingRemindersModal, FeatureSpotlightModal,
 * OnboardingGuideModal, AchievementUnlockModal, NewFeatureBadge, and the
 * App.tsx update-ready / what's-new dialogs.
 * Spotlight copy (FEATURE_SPOTLIGHTS), coachmark content and badge
 * names/descriptions come from src/data and are keyed separately when
 * that data pass happens; only the chrome around them lives here.
 */

export const modalsEngage = {
  tipJar: {
    title: "Buy Me a Coffee",
    intro:
      "If BudgetArk has helped you, you can leave a small one-time tip. It's completely optional and unlocks nothing - every feature stays free for everyone.",
    /** Tier labels keyed by the tail of the consumable SKU. */
    tiers: {
      small: "Small tip",
      medium: "Medium tip",
      large: "Large tip",
    },
    /** Store names keyed by Platform.OS. */
    store: {
      ios: "the App Store",
      android: "Google Play",
    },
    contacting: "Contacting {{store}}...",
    unavailable: "Tips aren't available right now. Please try again later.",
    pendingApproval: "Your tip is pending approval from {{store}}. Thank you!",
    purchaseFailed: "The purchase could not be completed.",
    privacy:
      "Tips are processed entirely by {{store}}. BudgetArk never sees, collects, or stores any payment details.",
    /** Desktop sheet (TipJarModal.web.tsx): outside payment pages, no store. */
    desktop: {
      openService: "Open {{service}} in your browser",
      openFailed: "Couldn't open your browser. Please try again.",
      privacy:
        "Opens in your browser. BudgetArk never sees, collects, or stores any payment details.",
    },
    thanks: {
      title: "Thank you!",
      body: "Your tip helps keep BudgetArk sailing. Nothing changed in the app - it was already all yours.",
      logged:
        "🎁 Added to your budget under Giving. You can edit or remove it there like any other entry.",
      logPrompt:
        "Want to count this tip in your budget? It'll be added as a {{price}} expense today under the Giving category.",
      logButton: "Add to Budget · Giving 🎁",
      logFailed:
        "Couldn't save the entry. You can try again, or add it later from the Budget tab.",
      noThanks: "No Thanks",
    },
  },
  reminders: {
    title: "Tracking Reminders",
    intro:
      "Gentle nudges that keep your budget honest - a check-in when you've gone quiet, a fresh-month reminder to plan ahead, and an optional heads-up before a bill or payment is due.",
    enable: {
      label: "Enable reminders",
      on: "Scheduled on this device from your own activity",
      off: "No reminders scheduled",
    },
    permission: {
      title: "Notifications are off",
      body: "BudgetArk needs notification permission to send check-in reminders. You can turn it on in your phone's Settings.",
      notNow: "Not now",
      openSettings: "Open Settings",
    },
    sections: {
      remindAbout: "REMIND ME ABOUT",
      afterQuietFor: "AFTER NOT TRACKING FOR",
      timeOfDay: "TIME OF DAY",
      payments: "PAYMENTS COMING DUE",
      paymentLead: "REMIND ME",
    },
    checkIns: {
      label: "Logging expenses",
      description:
        "When you haven't tracked for a while - logging an entry resets the timer",
    },
    monthStart: {
      label: "Month-start planning",
      description: "On the 1st: set this month's goals & review last month",
    },
    /** Keyed by ReminderCadenceDays. */
    cadence: {
      "1": "Daily",
      "3": "Every 3 days",
      "7": "Weekly",
    },
    /** Keyed by ReminderHour. */
    hour: {
      "9": "Morning",
      "13": "Afternoon",
      "19": "Evening",
    },
    /** Payment reminders: one switch per kind, all off until chosen. */
    billsDue: {
      label: "Bills",
      description: "Recurring bills that haven't been paid yet",
    },
    cardPayments: {
      label: "Credit card payments",
      description:
        "Cards with a balance and a due day set, until you log the payment",
    },
    loanPayments: {
      label: "Loan payments",
      description:
        "Personal, car and home loans with a due day set, until you log the payment",
    },
    cardFees: {
      label: "Card annual fees",
      description:
        "45 and 14 days before a card in Card insights renews, to decide whether to keep it",
    },
    /** Keyed by PaymentLeadDays. */
    paymentLead: {
      "0": "On the day",
      "1": "1 day before",
      "3": "3 days before",
    },
    privacy:
      "Reminders are scheduled entirely on this device and never show amounts, names or account details. Nothing is sent anywhere - BudgetArk has no server.",
  },
  spotlight: {
    newIn: "NEW IN {{version}}",
    fullReleaseNotes: "Full release notes",
    fullReleaseNotesA11y: "Open full release notes",
    skipA11y: "Skip the update spotlight",
    nextA11y: "Next feature",
    browseGuide: "Browse every feature in the guide",
    browseGuideA11y: "Open the feature guide",
    feedbackPrompt: "Remember, if you find a bug or have an idea for a feature, tell me with Send Feedback in Profile.",
  },
  /** Feature guide sheet (FeatureGuideModal): the browsable, searchable directory of every feature. */
  featureGuide: {
    title: "Feature guide",
    /** Link row above the search: replays this version's debut carousel. */
    replaySpotlight: "Update spotlight",
    replaySpotlightHint: "Rewatch what's new in this version of BudgetArk",
    replaySpotlightA11y: "Replay the update spotlight",
    /** Group title for the coachmark tour steps listed under the features. */
    toursTitle: "Tab-by-tab tour",
    /** Footer button: rerun the first-launch flow. */
    redoOnboarding: "Redo onboarding",
    intro:
      "Everything BudgetArk can do, by tab. Tap a feature for where it lives and how to use it.",
    searchPlaceholder: 'Search - try "receipt" or "payday"',
    clearSearchA11y: "Clear search",
    noMatches: {
      title: "No matches",
      body: 'Try a different word - like "bank", "bill", "goal", or the name of a tab.',
    },
    howTo: "How to use it",
    newIn: "New in {{version}}",
    expandA11y: "Show how to use {{title}}",
    collapseA11y: "Hide the steps for {{title}}",
    areas: {
      debts: "Debts",
      budget: "Budget",
      bridge: "Bridge",
      charts: "Charts",
      profile: "Profile",
    },
  },
  unlock: {
    kicker: "BADGE UNLOCKED",
    moreToCelebrate_one: "+{{count}} more to celebrate",
    moreToCelebrate_other: "+{{count}} more to celebrate",
    nextBadge: "Next badge",
    keepGoing: "Keep Going",
  },
  newBadge: "NEW",
  /** App-root OTA "update ready" dialog (App.tsx). */
  updateReady: {
    title: "Update Ready",
    defaultMessage: "A new update is ready to install.",
    moreInReleaseNotes: "+{{n}} more in Release Notes",
    seeFullNotes: "Read the full release notes",
    onWebsite: "Website",
    onGitHub: "GitHub",
    seeFullNotesHint: "Opens in your browser. Also in Profile → Release Notes after you install.",
    published: "Published {{when}}",
    later: "Later",
    installNow: "Install Now",
  },
  /** App-root "what's new in this version" prompt (App.tsx). */
  whatsNew: {
    title: "New in v{{version}}",
    more: "+{{n}} more",
    seeWhatsNew: "See what's new",
    maybeLater: "Maybe later",
  },
} as const;
