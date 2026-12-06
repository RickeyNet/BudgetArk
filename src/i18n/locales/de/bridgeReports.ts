/**
 * BudgetArk - Deutsche Texte: Bruecke-Tab (reports)
 * File: src/i18n/locales/de/bridgeReports.ts
 *
 * German counterpart of en/bridgeReports.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { bridgeReports as en } from "../en/bridgeReports";

export const bridgeReports: Localized<typeof en> = {
  annual: {
    title: "Jahresbericht",
    empty: {
      title: "Nichts erfasst für {{year}}",
      body: "Erfasse Buchungen, Schuldenzahlungen oder Konten, und dein Bericht für {{year}} füllt sich automatisch.",
    },
    tiles: {
      debtPaid: "Schulden getilgt",
      payments_one: "{{count}} Zahlung",
      payments_other: "{{count}} Zahlungen",
      setAside: "Zurückgelegt",
      setAsideHint: "Sparen · Vorsorge · Investieren",
      netWorthChange: "Nettovermögen",
      notEnoughHistory: "Zu wenig Verlauf",
      startVsEnd: "Jahresanfang vs. -ende",
      savingsRate: "Sparquote",
      savingsRateHint: "Behaltener Anteil vom Einkommen",
    },
    cashFlow: {
      title: "Cashflow",
      income: "Einnahmen",
      expenses: "Ausgaben",
      netSaved: "Netto gespart",
    },
    underBudget: {
      title: "Monate unter Budget",
      hint: "Monate, in denen jede Kategorie mit Limit darunter blieb. Limits werden ein volles Jahr aufbewahrt, das laufende Jahr ist also komplett abgedeckt; bei älteren Jahren können Limits fehlen.",
    },
    topCategories: "Top-Ausgabenkategorien",
    trend: "Ausgaben nach Monat",
    categories: {
      showAll: "Alle Kategorien anzeigen ({{count}})",
      showTop: "Nur Top 5 anzeigen",
      rowMeta: "{{share}} % der Ausgaben · {{average}}/Monat",
      hint: "Tippe auf eine Kategorie, um zu sehen, was darin steckt.",
      openA11y: "Anzeigen, was in {{category}} steckt",
    },
    detail: {
      recurring: "Wiederkehrend",
      oneOff: "Einmalig",
      groupsTitle: "Wohin es ging",
      groupsHint: "Einträge werden nach ihrem Namen gruppiert. Tippe auf eine Gruppe, um alle Einträge darin zu sehen.",
      noDescription: "Keine Beschreibung",
      groupMeta: "{{count}}× · {{share}} %",
      openGroupA11y: "Einträge für {{name}} anzeigen, {{amount}}",
      entriesHint: "Tippe auf einen Eintrag, um ihn im Budget-Tab zu bearbeiten.",
      refund: "Erstattung",
      openEntryA11y: "{{name}} bearbeiten, {{amount}}",
      empty: "Für {{year}} wurde in dieser Kategorie nichts gezählt.",
      vsMore: "{{amount}} mehr als {{year}}",
      vsLess: "{{amount}} weniger als {{year}}",
      vsSame: "Wie {{year}}",
      vsNew: "{{year}} gab es hier nichts",
      vsSameMonths: "Verglichen mit denselben Monaten {{year}}.",
      monthHint: "Tippe auf einen Monat, um ihn genauer anzusehen.",
      monthFocused: "Nur {{month}} wird angezeigt. Tippe erneut darauf für das ganze Jahr.",
      monthA11y: "{{month}}, {{amount}}",
      emptyMonth: "Im {{month}} wurde hier nichts ausgegeben.",
    },
    share: {
      button: "Zusammenfassung teilen",
      a11y: "Jahreszusammenfassung teilen",
      note: "Teilt nur Summen und Prozentwerte - keine Namen oder Details.",
    },
  },
  history: {
    title: "Nettovermögen",
    subtext: "Vermögen {{assets}} · Schulden {{debt}}",
    ranges: {
      "7D": "7T",
      "30D": "30T",
      ALL: "Alle",
    },
    change: "Veränderung",
    sinceStart: "Seit Beginn",
    rangeChange: "Veränderung {{range}}",
    empty: "Die Aufzeichnung beginnt mit der ersten Momentaufnahme.",
    footer: "Tägliche Momentaufnahmen. Der Verlauf beginnt jetzt. Fahr mit dem Finger über die Linie, um den Wert eines Tages zu sehen.",
    chartA11y: "Nettovermögen-Diagramm. Fahr darüber, um das Nettovermögen eines Tages zu lesen.",
    moved: {
      title: "Was es bewegt hat",
      market: "Kursbewegung",
      debtDown: "Schulden getilgt",
      debtUp: "Neue Schulden",
      added: "Gespart oder eingezahlt",
      withdrawn: "Ausgegeben oder entnommen",
      marketNote: "Kursbewegung ist die Preisänderung bei Positionen, die per Ticker verfolgt werden. Alles andere, was deine Konten verändert hat, zählt als gespart oder entnommen.",
      marketSince: "Kurse wurden erstmals am {{date}} erfasst, daher zählt die Kursbewegung ab dann. Frühere Preisänderungen stecken in der Zeile gespart oder entnommen.",
      marketPending: "Die Kursbewegung bekommt eine eigene Zeile, sobald an zwei verschiedenen Tagen Kurse erfasst wurden.",
    },
  },
  cashFlowChart: {
    title: "Monatlicher Cashflow",
    subtitle: "Einnahmen vs. Ausgaben",
    legendIn: "Ein",
    legendOut: "Aus",
    scrub: "{{label}} · Ein {{income}} · Aus {{expense}} · Netto {{net}}",
    chartA11y: "Cashflow-Diagramm. Fahr darüber, um Einnahmen, Ausgaben und Netto eines Monats zu lesen.",
    empty: "Erfasse ein paar Monate Einnahmen und Ausgaben, um den Cashflow zu sehen.",
  },
  trackingStrip: {
    eyebrow: "DIESER MONAT",
    budgetLink: "Budget ›",
    openBudgetA11y: "Budget-Tab öffnen",
    spentOfLimits: "{{spent}} von {{limits}} Limit ausgegeben",
    spentThisMonth: "{{spent}} diesen Monat ausgegeben",
    empty: "Noch nichts erfasst. Trag deinen ersten Einkauf oder dein Gehalt ein, und es erscheint hier.",
    openEntryA11y: "{{label}} öffnen, {{amount}}",
    addEntry: "+ Buchung",
    addEntryA11y: "Buchung hinzufügen",
  },
};
