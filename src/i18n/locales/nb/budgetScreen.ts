/**
 * BudgetArk - Norske tekster: Budsjett-fanen (screen)
 * File: src/i18n/locales/nb/budgetScreen.ts
 *
 * Norwegian (Bokmål) counterpart of en/budgetScreen.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { budgetScreen as en } from "../en/budgetScreen";

export const budgetScreen: Localized<typeof en> = {
  header: {
    title: "Budsjett",
    subtitle: "Følg inntekter, utgifter og kategorigrenser.",
    billCalendarA11y: "Regningskalender",
    searchA11y: "Søk i gjeld, betalinger og budsjettposter",
    inboxA11y: "Gjennomgangsinnboks, {{count}} venter",
  },
  monthNav: {
    previousA11y: "Forrige måned",
    nextA11y: "Neste måned",
  },
  insights: {
    title: "Innsikt",
    hint: "Trender, endringer, rekker og året ditt i sammendrag",
  },
  summary: {
    income: "Inntekt",
    spent: "Brukt",
    net: "Netto",
    plannedMinimums: "Inkluderer {{amount}} planlagte minstebetalinger fra Gjeld-fanen",
    retirement: "Pluss {{amount}} til 401(k) denne måneden (telles ikke som inntekt)",
    taxSetAside: "Sett av {{amount}} av månedens 1099-inntekt til skatt",
    paychecksIn: "{{received}} av {{expected}} lønninger inne · anslag for resten",
    paychecksAllIn_one: "{{count}} lønning inne",
    paychecksAllIn_other: "{{count}} lønninger inne",
    monthlyEstimate: "Månedlig anslag · trykk for å endre",
    businessProfit: "overskudd",
    businessLoss: "{{amount}} i tap · telles ikke",
    businessAddIncome: "+ Inntekt",
    businessAddExpense: "+ Utgift",
    businessRentOwed: "Leietakere skylder {{amount}}",
    deletedPerson: "(slettet person)",
  },
  selection: {
    cancelA11y: "Avbryt markering",
    selected_one: "{{count}} valgt",
    selected_other: "{{count}} valgt",
    recategorize: "Bytt kategori",
    recategorizeA11y: "Bytt kategori på valgte poster",
    deleteA11y: "Slett valgte poster",
    moveTitle_one: "Flytt {{count}} post til…",
    moveTitle_other: "Flytt {{count}} poster til…",
  },
  bucket: {
    title: "Bytt bøtte",
    currently: " - nå {{bucket}}",
    useDefault: "Bruk standard ({{bucket}})",
  },
  limit: {
    title: "Sett månedsgrense",
    placeholder: "0,00",
    hint: "La stå tomt for å fjerne grensen.",
  },
  /** Linking a repeating entry that has already saved for some months. */
  linkPast: {
    title: "Allerede med i saldoen?",
    body: "Denne posten har spart {{amount}} så langt. Er pengene allerede med i saldoen til {{account}}?",
    included: "Ja, de er med",
    add: "Nei, legg til",
  },
  /** Changing or deleting a repeating Savings entry with past months. */
  keepSavings: {
    title: "Beholde tidligere sparing?",
    editBody:
      "Denne posten gjentas og har spart {{amount}} i tidligere måneder. Vil du beholde det og bruke endringen fra nå av, eller endre alle måneder?",
    deleteBody:
      "Du har spart {{amount}} med gjentakende poster. Vil du beholde pengene og bare stoppe gjentakelsen, eller slette alle måneder?",
    linkedEditBody:
      "Denne posten har satt inn {{amount}} på {{account}}. Vil du beholde det i saldoen og bruke endringen fra nå av, eller endre alle måneder og ta pengene ut?",
    linkedDeleteBody:
      "Du har spart {{amount}} med gjentakende poster som går inn på en tilknyttet konto. Vil du beholde pengene i saldoen og bare stoppe gjentakelsen, eller slette alle måneder og ta pengene ut?",
    keep: "Behold sparingen",
    editAll: "Endre alle måneder",
    deleteAll: "Slett alle måneder",
  },
  undo: {
    edited: "Redigerte «{{label}}»",
    deleted: "Slettet «{{label}}»",
    deletedEntry: "Slettet post",
    deletedCount_one: "Slettet {{count}} post",
    deletedCount_other: "Slettet {{count}} poster",
    moved_one: "Flyttet {{count}} post til {{category}}",
    moved_other: "Flyttet {{count}} poster til {{category}}",
  },
};
