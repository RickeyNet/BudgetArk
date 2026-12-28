/**
 * BudgetArk - Deutsche Texte: gemeinsame Modals (engage)
 * File: src/i18n/locales/de/modalsEngage.ts
 *
 * German counterpart of en/modalsEngage.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { modalsEngage as en } from "../en/modalsEngage";

export const modalsEngage: Localized<typeof en> = {
  tipJar: {
    title: "Spendier mir einen Kaffee",
    intro:
      "Wenn dir BudgetArk geholfen hat, kannst du ein kleines einmaliges Trinkgeld dalassen. Das ist völlig freiwillig und schaltet nichts frei - alle Funktionen bleiben für alle kostenlos.",
    tiers: {
      small: "Kleines Trinkgeld",
      medium: "Mittleres Trinkgeld",
      large: "Großes Trinkgeld",
    },
    store: {
      ios: "den App Store",
      android: "Google Play",
    },
    contacting: "Verbinde mit {{store}}...",
    unavailable:
      "Trinkgelder sind gerade nicht verfügbar. Bitte versuch es später noch einmal.",
    pendingApproval:
      "Dein Trinkgeld wartet auf die Freigabe durch {{store}}. Danke!",
    purchaseFailed: "Der Kauf konnte nicht abgeschlossen werden.",
    privacy:
      "Trinkgelder werden vollständig über {{store}} abgewickelt. BudgetArk sieht, sammelt oder speichert keine Zahlungsdaten.",
    /** Desktop sheet (TipJarModal.web.tsx): outside payment pages, no store. */
    desktop: {
      openService: "{{service}} im Browser öffnen",
      openFailed: "Der Browser konnte nicht geöffnet werden. Bitte versuch es noch einmal.",
      privacy:
        "Öffnet sich in deinem Browser. BudgetArk sieht, sammelt oder speichert niemals Zahlungsdaten.",
    },
    thanks: {
      title: "Danke!",
      body: "Dein Trinkgeld hält BudgetArk auf Kurs. In der App hat sich nichts geändert - sie gehörte dir schon vorher ganz.",
      logged:
        "🎁 Als Buchung unter Spenden in deinem Budget hinzugefügt. Dort kannst du sie wie jede andere Buchung bearbeiten oder löschen.",
      logPrompt:
        "Möchtest du dieses Trinkgeld in deinem Budget mitzählen? Es wird heute als Ausgabe über {{price}} in der Kategorie Spenden eingetragen.",
      logButton: "Zum Budget · Spenden 🎁",
      logFailed:
        "Die Buchung konnte nicht gespeichert werden. Versuch es noch einmal oder trag sie später im Budget-Tab ein.",
      noThanks: "Nein danke",
    },
  },
  reminders: {
    title: "Erinnerungen",
    intro:
      "Sanfte Anstöße, die dein Budget ehrlich halten - ein Check-in, wenn du länger nichts erfasst hast, eine Erinnerung zum Monatsstart, um vorauszuplanen, und auf Wunsch ein Hinweis, bevor eine Rechnung oder Zahlung fällig wird.",
    enable: {
      label: "Erinnerungen aktivieren",
      on: "Auf diesem Gerät anhand deiner eigenen Aktivität geplant",
      off: "Keine Erinnerungen geplant",
    },
    permission: {
      title: "Benachrichtigungen sind aus",
      body: "BudgetArk braucht die Berechtigung für Benachrichtigungen, um Check-in-Erinnerungen zu senden. Du kannst sie in den Einstellungen deines Telefons aktivieren.",
      notNow: "Jetzt nicht",
      openSettings: "Einstellungen öffnen",
    },
    sections: {
      remindAbout: "ERINNERE MICH AN",
      afterQuietFor: "WENN NICHTS ERFASST SEIT",
      timeOfDay: "TAGESZEIT",
      payments: "FÄLLIGE ZAHLUNGEN",
      paymentLead: "ERINNERE MICH",
    },
    checkIns: {
      label: "Ausgaben erfassen",
      description:
        "Wenn du eine Weile nichts erfasst hast - jede neue Buchung setzt den Zähler zurück",
    },
    monthStart: {
      label: "Planung zum Monatsstart",
      description:
        "Am 1.: Ziele für diesen Monat setzen und den letzten Monat prüfen",
    },
    cadence: {
      "1": "Täglich",
      "3": "Alle 3 Tage",
      "7": "Wöchentlich",
    },
    hour: {
      "9": "Morgens",
      "13": "Nachmittags",
      "19": "Abends",
    },
    /** Payment reminders: one switch per kind, all off until chosen. */
    billsDue: {
      label: "Rechnungen",
      description: "Wiederkehrende Rechnungen, die noch nicht bezahlt sind",
    },
    cardPayments: {
      label: "Kreditkartenzahlungen",
      description:
        "Karten mit Saldo und festgelegtem Fälligkeitstag, bis du die Zahlung erfasst",
    },
    loanPayments: {
      label: "Kreditraten",
      description:
        "Privat-, Auto- und Immobilienkredite mit festgelegtem Fälligkeitstag, bis du die Zahlung erfasst",
    },
    cardFees: {
      label: "Jahresgebühren von Karten",
      description:
        "45 und 14 Tage, bevor eine Karte in den Karteneinblicken verlängert wird - damit du entscheiden kannst, ob du sie behältst",
    },
    /** Keyed by PaymentLeadDays. */
    paymentLead: {
      "0": "Am Tag selbst",
      "1": "1 Tag vorher",
      "3": "3 Tage vorher",
    },
    privacy:
      "Erinnerungen werden vollständig auf diesem Gerät geplant und zeigen nie Beträge, Namen oder Kontodaten. Nichts wird irgendwohin gesendet - BudgetArk hat keinen Server.",
  },
  spotlight: {
    newIn: "NEU IN {{version}}",
    fullReleaseNotes: "Alle Versionshinweise",
    fullReleaseNotesA11y: "Alle Versionshinweise öffnen",
    skipA11y: "Update-Spotlight überspringen",
    nextA11y: "Nächste Funktion",
    browseGuide: "Alle Funktionen in der Übersicht ansehen",
    browseGuideA11y: "Funktionsübersicht öffnen",
    feedbackPrompt: "Denk daran: Wenn du einen Fehler findest oder eine Idee für eine Funktion hast, nutze „Feedback senden“ im Profil.",
  },
  /** Feature guide sheet (FeatureGuideModal): the browsable, searchable directory of every feature. */
  featureGuide: {
    title: "Funktionsübersicht",
    /** Link row above the search: replays this version's debut carousel. */
    replaySpotlight: "Update-Spotlight",
    replaySpotlightHint: "Die Neuigkeiten dieser BudgetArk-Version noch einmal ansehen",
    replaySpotlightA11y: "Update-Spotlight erneut abspielen",
    /** Group title for the coachmark tour steps listed under the features. */
    toursTitle: "Rundgang pro Tab",
    /** Footer button: rerun the first-launch flow. */
    redoOnboarding: "Einführung wiederholen",
    intro:
      "Alles, was BudgetArk kann, nach Tab. Tipp auf eine Funktion, um zu sehen, wo sie liegt und wie du sie nutzt.",
    searchPlaceholder: 'Suchen - z. B. "Beleg" oder "Zahltag"',
    clearSearchA11y: "Suche löschen",
    noMatches: {
      title: "Keine Treffer",
      body: 'Versuch ein anderes Wort - z. B. "Bank", "Rechnung", "Ziel" oder den Namen eines Tabs.',
    },
    howTo: "So nutzt du es",
    newIn: "Neu in {{version}}",
    expandA11y: "Anleitung zu {{title}} anzeigen",
    collapseA11y: "Schritte zu {{title}} ausblenden",
    areas: {
      debts: "Schulden",
      budget: "Budget",
      bridge: "Brücke",
      charts: "Karten",
      profile: "Profil",
    },
  },
  unlock: {
    kicker: "ABZEICHEN FREIGESCHALTET",
    moreToCelebrate_one: "+{{count}} weiteres zum Feiern",
    moreToCelebrate_other: "+{{count}} weitere zum Feiern",
    nextBadge: "Nächstes Abzeichen",
    keepGoing: "Weiter so",
  },
  newBadge: "NEU",
  updateReady: {
    title: "Update bereit",
    defaultMessage: "Ein neues Update ist bereit zur Installation.",
    moreInReleaseNotes: "+{{n}} weitere in den Versionshinweisen",
    seeFullNotes: "Alle Versionshinweise lesen",
    onWebsite: "Website",
    onGitHub: "GitHub",
    seeFullNotesHint: "Öffnet sich im Browser. Nach der Installation auch unter Profil → Versionshinweise.",
    published: "Veröffentlicht {{when}}",
    later: "Später",
    installNow: "Jetzt installieren",
  },
  whatsNew: {
    title: "Neu in v{{version}}",
    more: "+{{n}} weitere",
    seeWhatsNew: "Neuigkeiten ansehen",
    maybeLater: "Vielleicht später",
  },
};
