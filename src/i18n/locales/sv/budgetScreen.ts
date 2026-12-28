/**
 * BudgetArk - Svenska texter: Budget-fliken (screen)
 * File: src/i18n/locales/sv/budgetScreen.ts
 *
 * Swedish counterpart of en/budgetScreen.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { budgetScreen as en } from "../en/budgetScreen";

export const budgetScreen: Localized<typeof en> = {
  header: {
    title: "Budget",
    subtitle: "Följ inkomster, utgifter och kategorigränser.",
    billCalendarA11y: "Räkningskalender",
    searchA11y: "Sök skulder, betalningar och budgetposter",
    inboxA11y: "Granskningsinkorg, {{count}} väntar",
  },
  monthNav: {
    previousA11y: "Föregående månad",
    nextA11y: "Nästa månad",
  },
  insights: {
    title: "Insikter",
    hint: "Trender, förändringar, sviter och ditt år i sammandrag",
  },
  summary: {
    income: "Inkomst",
    spent: "Spenderat",
    net: "Netto",
    plannedMinimums: "Inkluderar {{amount}} planerade minimibetalningar från fliken Skulder",
    retirement: "Plus {{amount}} till din 401(k) den här månaden (räknas inte som inkomst)",
    taxSetAside: "Sätt undan {{amount}} av månadens 1099-inkomst till skatt",
    paychecksIn: "{{received}} av {{expected}} löner inne · uppskattning för resten",
    paychecksAllIn_one: "{{count}} lön inne",
    paychecksAllIn_other: "{{count}} löner inne",
    monthlyEstimate: "Månatlig uppskattning · tryck för att ändra",
    businessProfit: "vinst",
    businessLoss: "{{amount}} i förlust · räknas inte",
    businessAddIncome: "+ Inkomst",
    businessAddExpense: "+ Utgift",
    businessRentOwed: "Hyresgäster är skyldiga {{amount}}",
    deletedPerson: "(borttagen person)",
  },
  selection: {
    cancelA11y: "Avbryt markering",
    selected_one: "{{count}} markerad",
    selected_other: "{{count}} markerade",
    recategorize: "Byt kategori",
    recategorizeA11y: "Byt kategori på markerade poster",
    deleteA11y: "Ta bort markerade poster",
    moveTitle_one: "Flytta {{count}} post till…",
    moveTitle_other: "Flytta {{count}} poster till…",
  },
  bucket: {
    title: "Byt hink",
    currently: " - just nu {{bucket}}",
    useDefault: "Använd standard ({{bucket}})",
  },
  limit: {
    title: "Sätt månadsgräns",
    placeholder: "0,00",
    hint: "Lämna tomt för att ta bort gränsen.",
  },
  /** Linking a repeating entry that has already saved for some months. */
  linkPast: {
    title: "Ingår det redan i saldot?",
    body: "Den här posten har sparat {{amount}} hittills. Ingår pengarna redan i saldot för {{account}}?",
    included: "Ja, de ingår",
    add: "Nej, lägg till",
  },
  /** Changing or deleting a repeating Savings entry with past months. */
  keepSavings: {
    title: "Behålla tidigare sparande?",
    editBody:
      "Den här posten upprepas och har sparat {{amount}} under tidigare månader. Vill du behålla det och använda ändringen från och med nu, eller ändra alla månader?",
    deleteBody:
      "Du har sparat {{amount}} med återkommande poster. Vill du behålla pengarna och bara stoppa upprepningen, eller ta bort alla månader?",
    linkedEditBody:
      "Den här posten har satt in {{amount}} på {{account}}. Vill du behålla det i saldot och använda ändringen från och med nu, eller ändra alla månader och ta ut pengarna?",
    linkedDeleteBody:
      "Du har sparat {{amount}} med återkommande poster som går till ett länkat konto. Vill du behålla pengarna i saldot och bara stoppa upprepningen, eller ta bort alla månader och ta ut pengarna?",
    keep: "Behåll sparandet",
    editAll: "Ändra alla månader",
    deleteAll: "Ta bort alla månader",
  },
  undo: {
    edited: "Redigerade ”{{label}}”",
    deleted: "Tog bort ”{{label}}”",
    deletedEntry: "Tog bort post",
    deletedCount_one: "Tog bort {{count}} post",
    deletedCount_other: "Tog bort {{count}} poster",
    moved_one: "Flyttade {{count}} post till {{category}}",
    moved_other: "Flyttade {{count}} poster till {{category}}",
  },
};
