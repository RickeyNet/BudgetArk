/**
 * BudgetArk - Svenska texter: Bryggan-fliken (reports)
 * File: src/i18n/locales/sv/bridgeReports.ts
 *
 * Swedish counterpart of en/bridgeReports.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { bridgeReports as en } from "../en/bridgeReports";

export const bridgeReports: Localized<typeof en> = {
  annual: {
    title: "Årsrapport",
    empty: {
      title: "Inget loggat för {{year}}",
      body: "Lägg till budgetposter, logga skuldbetalningar eller följ konton så fylls din rapport för {{year}} i automatiskt.",
    },
    tiles: {
      debtPaid: "Skuld avbetalad",
      payments_one: "{{count}} betalning",
      payments_other: "{{count}} betalningar",
      setAside: "Undansatt",
      setAsideHint: "Sparande · Pension · Investering",
      netWorthChange: "Nettoförmögenhet",
      notEnoughHistory: "För lite historik",
      startVsEnd: "Årets början vs. slut",
      savingsRate: "Sparkvot",
      savingsRateHint: "Inkomst som behölls, inte spenderades",
    },
    cashFlow: {
      title: "Kassaflöde",
      income: "Inkomster",
      expenses: "Utgifter",
      netSaved: "Netto sparat",
    },
    underBudget: {
      title: "Månader under budget",
      hint: "Månader där varje kategori med gräns höll sig under den. Ett helt år av gränser sparas, så innevarande år täcks helt; äldre år kan ha gränser som gallrats bort.",
    },
    topCategories: "Största utgiftskategorier",
    trend: "Utgifter per månad",
    categories: {
      showAll: "Visa alla kategorier ({{count}})",
      showTop: "Visa bara topp 5",
      rowMeta: "{{share}} % av utgifterna · {{average}}/mån",
      hint: "Tryck på en kategori för att se vad den innehåller.",
      openA11y: "Visa vad som finns i {{category}}",
    },
    detail: {
      recurring: "Återkommande",
      oneOff: "Enstaka",
      groupsTitle: "Vart pengarna gick",
      groupsHint: "Poster grupperas efter namn. Tryck på en grupp för att se alla poster i den.",
      noDescription: "Ingen beskrivning",
      groupMeta: "{{count}}× · {{share}} %",
      openGroupA11y: "Visa poster för {{name}}, {{amount}}",
      entriesHint: "Tryck på en post för att redigera den på fliken Budget.",
      refund: "Återbetalning",
      openEntryA11y: "Redigera {{name}}, {{amount}}",
      empty: "Inget har räknats i den här kategorin för {{year}}.",
      vsMore: "{{amount}} mer än {{year}}",
      vsLess: "{{amount}} mindre än {{year}}",
      vsSame: "Samma som {{year}}",
      vsNew: "Inget här under {{year}}",
      vsSameMonths: "Jämfört med samma månader {{year}}.",
      monthHint: "Tryck på en månad för att titta närmare på den.",
      monthFocused: "Visar bara {{month}}. Tryck på den igen för hela året.",
      monthA11y: "{{month}}, {{amount}}",
      emptyMonth: "Inget spenderat här i {{month}}.",
    },
    share: {
      button: "Dela sammanfattning",
      a11y: "Dela årssammanfattning",
      note: "Delar bara summor och procent - inga namn eller detaljer.",
    },
  },
  history: {
    title: "Nettoförmögenhet",
    subtext: "Tillgångar {{assets}} · Skulder {{debt}}",
    ranges: {
      "7D": "7d",
      "30D": "30d",
      ALL: "Alla",
    },
    change: "Förändring",
    sinceStart: "Sedan start",
    rangeChange: "Förändring {{range}}",
    empty: "Spårningen börjar när första ögonblicksbilden sparas.",
    footer: "Dagliga ögonblicksbilder. Historiken börjar nu. Dra längs linjen för att se en dags värde.",
    chartA11y: "Diagram över nettoförmögenhet. Dra längs det för att läsa av en dags nettoförmögenhet.",
    moved: {
      title: "Vad som flyttade den",
      market: "Kursrörelse",
      debtDown: "Skuld avbetald",
      debtUp: "Ny skuld",
      added: "Sparat eller insatt",
      withdrawn: "Spenderat eller uttaget",
      marketNote: "Kursrörelse är prisförändringen på innehav som följs med ticker. Allt annat som ändrade dina konton räknas som sparat eller uttaget.",
      marketSince: "Kurser registrerades först {{date}}, så kursrörelsen räknas därifrån. Tidigare prisförändringar ligger i raden för sparat eller uttaget.",
      marketPending: "Kursrörelsen får en egen rad när kurser har registrerats två olika dagar.",
    },
  },
  cashFlowChart: {
    title: "Månatligt kassaflöde",
    subtitle: "Inkomster vs utgifter",
    legendIn: "In",
    legendOut: "Ut",
    scrub: "{{label}} · In {{income}} · Ut {{expense}} · Netto {{net}}",
    chartA11y: "Kassaflödesdiagram. Dra längs det för att läsa av en månads inkomster, utgifter och netto.",
    empty: "Lägg till några månaders inkomster och utgifter för att se kassaflödet.",
  },
  trackingStrip: {
    eyebrow: "DEN HÄR MÅNADEN",
    budgetLink: "Budget ›",
    openBudgetA11y: "Öppna fliken Budget",
    spentOfLimits: "Spenderat {{spent}} av {{limits}} i gränser",
    spentThisMonth: "Spenderat {{spent}} den här månaden",
    empty: "Inget loggat än. Lägg till ditt första köp eller din första lön så visas det här.",
    openEntryA11y: "Öppna {{label}}, {{amount}}",
    addEntry: "+ Ny post",
    addEntryA11y: "Lägg till en budgetpost",
  },
};
