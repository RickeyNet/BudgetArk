/**
 * BudgetArk - Deutsche Texte: Budget-Tab (screen)
 * File: src/i18n/locales/de/budgetScreen.ts
 *
 * German counterpart of en/budgetScreen.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { budgetScreen as en } from "../en/budgetScreen";

export const budgetScreen: Localized<typeof en> = {
  header: {
    title: "Budget",
    subtitle: "Einnahmen, Ausgaben und Kategorie-Limits im Blick.",
    billCalendarA11y: "Rechnungskalender",
    searchA11y: "Schulden, Zahlungen und Buchungen durchsuchen",
    inboxA11y: "Prüfposteingang, {{count}} wartend",
  },
  monthNav: {
    previousA11y: "Vorheriger Monat",
    nextA11y: "Nächster Monat",
  },
  insights: {
    title: "Einblicke",
    hint: "Trends, Veränderungen, Serien und dein Jahresrückblick",
  },
  summary: {
    income: "Einnahmen",
    spent: "Ausgegeben",
    net: "Netto",
    plannedMinimums: "Enthält {{amount}} geplante Mindestraten aus dem Schulden-Tab",
    retirement: "Plus {{amount}} in deine Altersvorsorge (401(k)) diesen Monat (zählt nicht als Einnahme)",
    taxSetAside: "Lege {{amount}} der 1099-Einnahmen dieses Monats für Steuern zurück",
    paychecksIn: "{{received}} von {{expected}} Gehältern da · Schätzung für den Rest",
    paychecksAllIn_one: "{{count}} Gehalt da",
    paychecksAllIn_other: "{{count}} Gehälter da",
    monthlyEstimate: "Monatliche Schätzung · zum Bearbeiten tippen",
    businessProfit: "Gewinn",
    businessLoss: "{{amount}} Verlust · nicht gezählt",
    businessAddIncome: "+ Einnahme",
    businessAddExpense: "+ Ausgabe",
    businessRentOwed: "Mieter schulden {{amount}}",
    deletedPerson: "(gelöschte Person)",
  },
  selection: {
    cancelA11y: "Auswahl abbrechen",
    selected_one: "{{count}} ausgewählt",
    selected_other: "{{count}} ausgewählt",
    recategorize: "Umkategorisieren",
    recategorizeA11y: "Ausgewählte Buchungen umkategorisieren",
    deleteA11y: "Ausgewählte Buchungen löschen",
    moveTitle_one: "{{count}} Buchung verschieben nach…",
    moveTitle_other: "{{count}} Buchungen verschieben nach…",
  },
  bucket: {
    title: "Topf neu zuweisen",
    currently: " - aktuell {{bucket}}",
    useDefault: "Standard verwenden ({{bucket}})",
  },
  limit: {
    title: "Monatslimit festlegen",
    placeholder: "0,00",
    hint: "Leer lassen, um das Limit zu entfernen.",
  },
  /** Linking a repeating entry that has already saved for some months. */
  linkPast: {
    title: "Schon im Kontostand enthalten?",
    body: "Diese Buchung hat bisher {{amount}} angespart. Ist dieses Geld im Kontostand von {{account}} schon enthalten?",
    included: "Ja, ist enthalten",
    add: "Nein, hinzufügen",
  },
  /** Changing or deleting a repeating Savings entry with past months. */
  keepSavings: {
    title: "Bisherige Ersparnisse behalten?",
    editBody:
      "Diese Buchung wiederholt sich und hat in den vergangenen Monaten {{amount}} angespart. Soll das so bleiben und deine Änderung erst ab jetzt gelten, oder möchtest du alle Monate ändern?",
    deleteBody:
      "Du hast mit wiederkehrenden Buchungen {{amount}} angespart. Möchtest du das Geld behalten und nur die Wiederholung beenden, oder alle Monate löschen?",
    linkedEditBody:
      "Diese Buchung hat {{amount}} auf {{account}} eingezahlt. Soll das im Kontostand bleiben und deine Änderung erst ab jetzt gelten, oder möchtest du alle Monate ändern und das Geld herausnehmen?",
    linkedDeleteBody:
      "Du hast mit wiederkehrenden Buchungen, die auf ein verknüpftes Konto gehen, {{amount}} angespart. Möchtest du das Geld im Kontostand behalten und nur die Wiederholung beenden, oder alle Monate löschen und das Geld herausnehmen?",
    keep: "Ersparnisse behalten",
    editAll: "Alle Monate ändern",
    deleteAll: "Alle Monate löschen",
  },
  undo: {
    edited: "„{{label}}“ bearbeitet",
    deleted: "„{{label}}“ gelöscht",
    deletedEntry: "Buchung gelöscht",
    deletedCount_one: "{{count}} Buchung gelöscht",
    deletedCount_other: "{{count}} Buchungen gelöscht",
    moved_one: "{{count}} Buchung nach {{category}} verschoben",
    moved_other: "{{count}} Buchungen nach {{category}} verschoben",
  },
};
