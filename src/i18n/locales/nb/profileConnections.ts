/**
 * BudgetArk - Norske tekster: Profil (connections)
 * File: src/i18n/locales/nb/profileConnections.ts
 *
 * Norwegian (Bokmål) counterpart of en/profileConnections.ts. Informal "du"
 * throughout; see src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { profileConnections as en } from "../en/profileConnections";

export const profileConnections: Localized<typeof en> = {
  banks: {
    sectionTitle: "TILKOBLINGER",
    bankConnections: "Banktilkoblinger",
    needsAttention: "Trenger oppfølging",
    importPrompt: "Importer transaksjoner fra banken din",
    connectedCount_one: "{{count}} tilkoblet",
    connectedCount_other: "{{count}} tilkoblet",
    waiting_one: "{{count}} transaksjon venter",
    waiting_other: "{{count}} transaksjoner venter",
    disclosure: {
      notNow: "Ikke nå",
      continue: "Fortsett",
    },
  },
  /** Bridge/Budget banner when a bank connection needs the user. */
  banner: {
    title: "En banktilkobling trenger oppfølging",
    body: "En bank trenger ny innlogging, eller siste synk mislyktes. Åpne Banktilkoblinger for å fikse det.",
    open: "Åpne",
    later: "Senere",
  },
  partnerSync: {
    sectionTitle: "PARTNERSYNK",
    pair: "Koble sammen med partner",
    pairSubtext: "Synk budsjetter over wifi - ingen konto nødvendig",
    autoSyncStatus: "Autosynk {{state}} · «{{ssid}}»",
    /** Sync Now row subtext: partner name + the sync status / last-synced line. */
    statusWithPartner: "{{partner}} · {{status}}",
    /** Overflow (⋯) button + its sheet: home Wi-Fi and unpair. */
    options: "Synkvalg",
    homeWifi: "Hjemme-wifi",
    homeWifiUnset: "Ikke valgt · trykk for å bruke nettverket du er på",
    whatSyncs: "Hva som synkroniseres",
    whatSyncsHint: "Denne telefonen sender og tar bare imot det som er haket av. Noe synkroniseres når begge telefonene har haket det av.",
    saveFailed: "Kunne ikke lagre valget. Prøv igjen.",
    cardInsightsNeedsDebts: "Krever at Gjeld er haket av.",
    groups: {
      debts: "Gjeld",
      debtsSub: "Gjeld, betalinger, nedbetalingsplan",
      budget: "Budsjett",
      budgetSub: "Poster, grenser, kategorier, virksomheter, personer",
      savings: "Sparemål",
      savingsSub: "Mål og fremdrift",
      netWorth: "Kontoer og nettoformue",
      netWorthSub: "Kontoer, beholdninger, nettoformuens historikk",
      cardInsights: "Kortinnsikt",
      cardInsightsSub: "Korttyper, fordelshistorikk, renter, tilbud. Bankkoblinger blir på hver telefon.",
    },
    /** Auto-sync pill on the Sync Now row (shown once a home Wi-Fi is set). */
    autoOn: "Auto på",
    autoOff: "Auto av",
    autoA11y: "Autosynk på hjemme-wifi",
    syncNow: "Synk nå",
    discovering: "Ser etter partner...",
    connecting: "Kobler til...",
    syncing: "Synker data...",
    lastSynced: "Sist synket {{when}}",
    neverSynced: "Aldri synket",
    recentActivity: "Siste aktivitet",
    activityRow: "{{when}} · {{received}} fra {{partner}}",
    activitySent: " · sendte {{count}}",
    unpair: "Koble fra",
    unpairConfirm: {
      title: "Koble fra enhet",
      message:
        "Dette kobler fra partnersynken. Dataene dine blir på denne enheten, men du må koble sammen igjen for å synke.",
    },
  },
  people: {
    manageA11y: "Administrer personer",
    people: "Personer 👤",
    peopleSubtext: "Husholdningens medlemmer, hvem som brukte hva og penger du har til gode",
  },
};
