/**
 * BudgetArk - Norske tekster: Broen-fanen (screen)
 * File: src/i18n/locales/nb/bridgeScreen.ts
 *
 * Norwegian (Bokmål) counterpart of en/bridgeScreen.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Asset-category labels are
 * keyed by the `AssetAccountCategory` id and change-period chips by their
 * `AccountChangePeriodKey`; tickers and example symbols (AAPL, BTC/USD, VOO,
 * Fidelity, Spartan 500 Index Pool) stay English.
 */

import type { Localized } from "../types";
import type { bridgeScreen as en } from "../en/bridgeScreen";

export const bridgeScreen: Localized<typeof en> = {
  header: {
    title: "Broen",
    subtitle: "Nettoformue, kontoer og fremgang.",
  },
  accounts: {
    title: "Kontoer",
    add: "+ Legg til",
    empty: "Følg saldoene på brukskonto, sparekonto, pensjonskonto, HSA og andre kontoer her.",
    total: "Totalt",
    across_one: "på {{count}} konto",
    across_other: "på {{count}} kontoer",
    plusEmergencyFund: " + buffer",
    changeLabel: "Endring",
    changeChipA11y: "Vis endring {{period}}",
    periods: {
      "1D": "1d",
      "7D": "7d",
      "30D": "30d",
      "90D": "90d",
    },
    trackingHint: "Sporingen starter i dag - opp/ned vises etter neste besøk.",
    emergencyFund: "Buffer",
    efFromAccounts_one: "Fra {{count}} sparekonto",
    efFromAccounts_other: "Fra {{count}} sparekontoer",
    savingsGoal: "Sparemål",
    categories: {
      checking: "Brukskonto",
      savings: "Sparekonto",
      retirement: "Pensjon",
      hsa: "HSA",
      investment: "Investeringer",
      other: "Annet",
    },
    edit: "Rediger",
    editA11y: "Rediger {{name}}",
    cash: "Kontanter",
    noHoldings: "Ingen beholdning enda - trykk på Rediger for å legge til tickere.",
    fund: "Fond",
    shares_one: "{{count}} andel",
    shares_other: "{{count}} andeler",
    units_one: "{{count}} enhet",
    units_other: "{{count}} enheter",
    tracks: "Følger {{symbol}}",
    manualValue: "Manuell verdi",
    addHsaAccount: "+ Legg til HSA-konto",
    addBroker: "+ Legg til megler",
  },
  holdingsNudge: {
    a11y: "Slå på Beholdning i sanntid for å se delt beholdning",
    title: "📈 Beholdning delt med deg",
    body_one:
      "{{count}} posisjon synket fra partneren din. Slå på Beholdning i sanntid for å se dem og regne verdien inn i nettoformuen din.",
    body_other:
      "{{count}} posisjoner synket fra partneren din. Slå på Beholdning i sanntid for å se dem og regne verdien inn i nettoformuen din.",
    cta: "Slå på Beholdning i sanntid ›",
  },
  prices: {
    asOf: "Kurser per {{date}}",
    notFetched: "Kurser ikke hentet enda",
    updateA11y: "Oppdater kurser nå",
    updating: "Oppdaterer...",
    update: "Oppdater kurser",
    updateNew: "Hent kurs for nye tickere",
    notices: {
      unavailable:
        "Kunne ikke oppdatere kursene akkurat nå. Sjekk tilkoblingen og prøv igjen om noen minutter.",
      rateLimited: "Kursene er allerede oppdatert i dag.",
      newLater: "Nye tickere kan ikke få kurs ennå. De blir med i neste daglige oppdatering.",
      unpriced:
        "Fant ingen kurs for {{symbols}}. Sjekk tickeren, og om den skal være Aksje/ETF eller Krypto.",
      partial_one:
        "De fleste kursene er oppdatert - henter fortsatt {{count}} ticker. Trykk igjen om noen minutter for å fullføre.",
      partial_other:
        "De fleste kursene er oppdatert - henter fortsatt {{count}} tickere. Trykk igjen om noen minutter for å fullføre.",
      partialUnknown: "De fleste kursene er oppdatert - trykk igjen om noen minutter for å fullføre.",
    },
  },
  plans: {
    title: "Kjøpsplaner",
    planA11y: "Planlegg et nytt kjøp på Sjøkart-fanen",
    add: "+ Planlegg",
    hint: "Trykk på en plan for å legge til pengene du har satt av.",
    empty:
      "Sparer du til noe? Trykk på + Planlegg for å lage en målsparing på Sjøkart-fanen - den følges her og telles med i nettoformuen din.",
  },
  shipsLog: {
    a11y: "Åpne Loggbok med prestasjoner",
    title: "Loggbok",
    earned: "{{count}}/{{total}} oppnådd",
  },
  assetModal: {
    editTitle: "Rediger konto",
    addTitle: "Legg til konto",
    subHsa: "Følg kontantsaldoen på HSA-kontoen og eventuelle aksjer eller ETF-er den har.",
    subHoldings: "Legg til megleren og aksjene eller ETF-ene den har. Verdien kommer fra beholdningen.",
    subBalance: "Følg en saldo som mater nettoformuehistorikken din.",
    namePlaceholderBroker: "Meglernavn (f.eks. Fidelity)",
    namePlaceholderHsa: "HSA-leverandør (f.eks. Fidelity)",
    namePlaceholder: "Kontonavn",
    balancePlaceholderHsa: "Kontantsaldo",
    balancePlaceholder: "Saldo",
    apyPlaceholder: "Årsrente % (valgfritt) - f.eks. 4,5",
    apyA11y: "Effektiv årsrente",
    efToggleA11y: "Denne kontoen er bufferen min",
    efToggleLabel: "🛡️ Buffer",
    efToggleHint:
      "Regn denne saldoen som bufferen din. Med utpekte kontoer følger bufferen den samlede saldoen deres (banksynk holder den oppdatert) i stedet for manuelle innskudd.",
    tickerHint:
      "Legg til aksjer/ETF-er med ticker (AAPL). For en kryptovaluta som XRP velger du Krypto først, så den får riktig kurs. For et pensjonsfond uten ticker (f.eks. Spartan 500 Index Pool), bruk Legg til pensjonsfond. Symboler sendes til kurstjenesten først når du trykker på Oppdater kurser - legg til alle først, og hent kursene én gang.",
    fundNamePlaceholder: "Fondsnavn (f.eks. Spartan 500 Index Pool)",
    removeFund: "Fjern fond",
    proxyPlaceholder: "Følg indeks (valgfritt, f.eks. VOO)",
    valuePlaceholder: "Nåværende verdi",
    fundHintProxy: "Følger {{symbol}} mellom oppdateringer - skriv inn verdien fra hver kontoutskrift på nytt for å forankre igjen.",
    fundHintManual: "Ingen indeks - beholder verdien du skriver inn til du endrer den.",
    typeStock: "Aksje/ETF",
    typeCrypto: "Krypto",
    tickerPlaceholder: "f.eks. AAPL",
    cryptoPlaceholder: "f.eks. XRP",
    cryptoHint: "Kurs fra {{symbol}}, vist i din valuta.",
    sharesPlaceholder: "Andeler",
    unitsPlaceholder: "Enheter",
    costPlaceholder: "Kostpris",
    removeTicker: "Fjern ticker",
    addTicker: "+ Legg til ticker",
    addFund: "+ Legg til pensjonsfond",
    deleteLink: "Slett denne kontoen",
    /** Shown when Save is refused or fails - one message per field that is wrong. */
    errors: {
      summary: "Rett problemene som er nevnt over, og lagre deretter. Bruk ✕ for å fjerne en beholdning.",
      saveFailed: "Kunne ikke lagre denne kontoen. Sjekk den og prøv igjen.",
      name: "Gi kontoen et navn.",
      balance: "Angi en saldo på 0 eller mer.",
      apy: "Angi renten i prosent, eller la feltet stå tomt.",
      symbol: "Angi en ticker som AAPL.",
      cryptoSymbol: "Angi en kryptovaluta som XRP, eller et par i USD, EUR, GBP, CAD, JPY eller SEK, som ETH/EUR.",
      shares: "Angi antall andeler (mer enn 0).",
      units: "Angi antall enheter (mer enn 0).",
      costBasis: "Kostpris må være et tall, eller stå tomt.",
      fundName: "Gi fondet et navn.",
      fundValue: "Angi fondets nåværende verdi.",
      proxy: "Indeksen må være en ticker som VOO, eller stå tom.",
    },
    /** Confirm shown before an account delete - it also drops holdings and syncs. */
    deleteConfirm: {
      title: "Slette kontoen?",
      message: "«{{name}}» fjernes fra nettoformuen din.",
      holdingsNote_one: "Den {{count}} beholdningen i kontoen slettes også.",
      holdingsNote_other: "De {{count}} beholdningene i kontoen slettes også.",
      syncNote: "Hvis du synkroniserer med en partner, fjernes den også på partnerens enhet.",
    },
    /** Undo snackbar shown after an account delete. */
    undoDeleted: "Slettet «{{name}}»",
    deleteFailed: {
      title: "Kunne ikke slette kontoen",
      message: "Noe gikk galt under lagring. Prøv igjen.",
    },
    restoreFailed: {
      title: "Kunne ikke gjenopprette kontoen",
      message: "Noe gikk galt under lagring. Prøv igjen, eller legg til kontoen på nytt.",
    },
  },
  ark: {
    setUp: "Sett opp",
    open: "Åpne",
    intro: "Planen din for et trygt økonomisk grunnlag, ett trinn om gangen. Den starter med en liten buffer.",
  },
  customize: {
    open: "Tilpass",
    title: "Tilpass Broen",
    subtitle: "Velg hvilke kort som vises. Ingenting slettes når du skjuler et kort.",
    /** Keyed by BridgeCardId (storage/bridgeLayoutStorage). */
    cards: {
      thisMonth: {
        label: "Denne måneden",
        hint: "Forbruket så langt og de siste postene dine.",
      },
    },
  },
  efNotice: {
    title: "Bufferen din kan se lavere ut",
    body: "Spareposter telles nå bare med hvis du velger det. Du har {{amount}} i tidligere spareposter som ikke telles med. Tell dem med hvis pengene er til nødstilfeller. Du kan også gjøre det senere: trykk på Buffer nedenfor.",
  },
  efModal: {
    title: "Buffer",
    currentBalance: "Nåværende saldo: {{amount}}",
    amountPlaceholder: "Beløp å legge til (negativt for uttak)",
    hint: "Skriv inn et positivt tall for å sette inn, eller negativt for å ta ut.",
    invalidAmount: "Skriv inn et annet beløp enn null, for eksempel 50 eller -50.",
    editTarget: "Rediger målet i «Bygg arken din»",
    countPast: "Tell med {{amount}} fra tidligere spareposter",
    countPastTitle: "Telle med tidligere sparing?",
    countPastMessage: "{{amount}} fra spareposter du har lagt til tidligere, vil telle med i bufferen. Du kan endre hver post senere i budsjettet.",
    countPastConfirm: "Tell med",
    entryWithdrawn: "Tatt ut av bufferen",
  },
  disclosure: {
    notNow: "Ikke nå",
    enable: "Slå på",
  },
};
