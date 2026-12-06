/**
 * BudgetArk - Norske tekster: Broen-fanen (reports)
 * File: src/i18n/locales/nb/bridgeReports.ts
 *
 * Norwegian (Bokmål) counterpart of en/bridgeReports.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { bridgeReports as en } from "../en/bridgeReports";

export const bridgeReports: Localized<typeof en> = {
  annual: {
    title: "Årsrapport",
    empty: {
      title: "Ingenting logget for {{year}}",
      body: "Legg til budsjettposter, logg gjeldsbetalinger eller følg kontoer, så fylles rapporten din for {{year}} inn automatisk.",
    },
    tiles: {
      debtPaid: "Gjeld nedbetalt",
      payments_one: "{{count}} betaling",
      payments_other: "{{count}} betalinger",
      setAside: "Satt av",
      setAsideHint: "Sparing · Pensjon · Investering",
      netWorthChange: "Endring i nettoformue",
      notEnoughHistory: "For lite historikk",
      startVsEnd: "Årets start vs. slutt",
      savingsRate: "Sparerate",
      savingsRateHint: "Inntekt beholdt, ikke brukt",
    },
    cashFlow: {
      title: "Kontantstrøm",
      income: "Inntekter",
      expenses: "Utgifter",
      netSaved: "Netto spart",
    },
    underBudget: {
      title: "Måneder under budsjett",
      hint: "Måneder der hver kategori med grense holdt seg under den. Et helt år med grenser beholdes, så inneværende år dekkes fullt; eldre år kan ha grenser som er utløpt.",
    },
    topCategories: "Største utgiftskategorier",
    trend: "Utgifter per måned",
    categories: {
      showAll: "Vis alle kategorier ({{count}})",
      showTop: "Vis bare topp 5",
      rowMeta: "{{share}} % av utgiftene · {{average}}/md.",
      hint: "Trykk på en kategori for å se hva den inneholder.",
      openA11y: "Vis hva som er i {{category}}",
    },
    detail: {
      recurring: "Fast",
      oneOff: "Enkeltstående",
      groupsTitle: "Hvor pengene gikk",
      groupsHint: "Posteringer grupperes etter navn. Trykk på en gruppe for å se alle posteringene i den.",
      noDescription: "Ingen beskrivelse",
      groupMeta: "{{count}}× · {{share}} %",
      openGroupA11y: "Vis posteringer for {{name}}, {{amount}}",
      entriesHint: "Trykk på en postering for å redigere den i Budsjett-fanen.",
      refund: "Refusjon",
      openEntryA11y: "Rediger {{name}}, {{amount}}",
      empty: "Ingenting er talt i denne kategorien for {{year}}.",
      vsMore: "{{amount}} mer enn {{year}}",
      vsLess: "{{amount}} mindre enn {{year}}",
      vsSame: "Samme som {{year}}",
      vsNew: "Ingenting her i {{year}}",
      vsSameMonths: "Sammenlignet med de samme månedene i {{year}}.",
      monthHint: "Trykk på en måned for å se nærmere på den.",
      monthFocused: "Viser bare {{month}}. Trykk på den igjen for hele året.",
      monthA11y: "{{month}}, {{amount}}",
      emptyMonth: "Ingenting brukt her i {{month}}.",
    },
    share: {
      button: "Del sammendrag",
      a11y: "Del årssammendrag",
      note: "Deler bare summer og prosenter - ingen navn eller detaljer.",
    },
  },
  history: {
    title: "Nettoformue",
    subtext: "Eiendeler {{assets}} · Gjeld {{debt}}",
    ranges: {
      "7D": "7d",
      "30D": "30d",
      ALL: "Alle",
    },
    change: "Endring",
    sinceStart: "Siden start",
    rangeChange: "Endring {{range}}",
    empty: "Sporingen starter når det første øyeblikksbildet lagres.",
    footer: "Daglige øyeblikksbilder. Historikken starter nå. Dra langs linjen for å se verdien en gitt dag.",
    chartA11y: "Diagram over nettoformue. Dra langs det for å lese av en dags nettoformue.",
    moved: {
      title: "Hva som flyttet den",
      market: "Kursbevegelse",
      debtDown: "Gjeld nedbetalt",
      debtUp: "Ny gjeld",
      added: "Spart eller satt inn",
      withdrawn: "Brukt eller tatt ut",
      marketNote: "Kursbevegelse er prisendringen på beholdninger som følges med ticker. Alt annet som endret kontoene dine, teller som spart eller tatt ut.",
      marketSince: "Kurser ble først registrert {{date}}, så kursbevegelsen regnes fra da. Tidligere prisendringer ligger i linjen for spart eller tatt ut.",
      marketPending: "Kursbevegelsen får sin egen linje når kurser er registrert på to forskjellige dager.",
    },
  },
  cashFlowChart: {
    title: "Månedlig kontantstrøm",
    subtitle: "Inntekter vs utgifter",
    legendIn: "Inn",
    legendOut: "Ut",
    scrub: "{{label}} · Inn {{income}} · Ut {{expense}} · Netto {{net}}",
    chartA11y: "Kontantstrømdiagram. Dra langs det for å lese av en måneds inntekter, utgifter og netto.",
    empty: "Legg til noen måneder med inntekter og utgifter for å se kontantstrømmen.",
  },
  trackingStrip: {
    eyebrow: "DENNE MÅNEDEN",
    budgetLink: "Budsjett ›",
    openBudgetA11y: "Åpne Budsjett-fanen",
    spentOfLimits: "Brukt {{spent}} av {{limits}} i grenser",
    spentThisMonth: "Brukt {{spent}} denne måneden",
    empty: "Ingenting logget enda. Legg til det første kjøpet eller den første lønnen din, så vises det her.",
    openEntryA11y: "Åpne {{label}}, {{amount}}",
    addEntry: "+ Ny post",
    addEntryA11y: "Legg til en budsjettpost",
  },
};
