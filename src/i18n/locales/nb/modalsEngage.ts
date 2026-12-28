/**
 * BudgetArk - Norske tekster: felles modaler (engage)
 * File: src/i18n/locales/nb/modalsEngage.ts
 *
 * Norwegian (Bokmål) counterpart of en/modalsEngage.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { modalsEngage as en } from "../en/modalsEngage";

export const modalsEngage: Localized<typeof en> = {
  tipJar: {
    title: "Spander en kaffe",
    intro:
      "Hvis BudgetArk har hjulpet deg, kan du legge igjen et lite engangstips. Det er helt frivillig og låser ikke opp noe - alle funksjoner forblir gratis for alle.",
    tiers: {
      small: "Lite tips",
      medium: "Middels tips",
      large: "Stort tips",
    },
    store: {
      ios: "App Store",
      android: "Google Play",
    },
    contacting: "Kontakter {{store}}...",
    unavailable:
      "Tips er ikke tilgjengelig akkurat nå. Prøv igjen senere.",
    pendingApproval:
      "Tipset ditt venter på godkjenning fra {{store}}. Takk!",
    purchaseFailed: "Kjøpet kunne ikke fullføres.",
    privacy:
      "Tips behandles i sin helhet av {{store}}. BudgetArk ser, samler inn eller lagrer aldri noen betalingsopplysninger.",
    /** Desktop sheet (TipJarModal.web.tsx): outside payment pages, no store. */
    desktop: {
      openService: "Åpne {{service}} i nettleseren",
      openFailed: "Kunne ikke åpne nettleseren. Prøv igjen.",
      privacy:
        "Åpnes i nettleseren din. BudgetArk ser, samler inn eller lagrer aldri betalingsopplysninger.",
    },
    thanks: {
      title: "Tusen takk!",
      body: "Tipset ditt hjelper BudgetArk å holde kursen. Ingenting ble endret i appen - den var allerede helt din.",
      logged:
        "🎁 Lagt til i budsjettet ditt under Gaver. Du kan redigere eller fjerne det der som enhver annen post.",
      logPrompt:
        "Vil du telle dette tipset i budsjettet? Det legges til som en utgift på {{price}} i dag under kategorien Gaver.",
      logButton: "Legg til i budsjett · Gaver 🎁",
      logFailed:
        "Kunne ikke lagre posten. Du kan prøve igjen, eller legge den til senere fra Budsjett-fanen.",
      noThanks: "Nei takk",
    },
  },
  reminders: {
    title: "Loggpåminnelser",
    intro:
      "Milde dult som holder budsjettet ærlig - en avstemming når du har vært stille en stund, en påminnelse ved ny måned om å planlegge fremover, og om du vil et varsel før en regning eller betaling forfaller.",
    enable: {
      label: "Slå på påminnelser",
      on: "Planlagt på denne enheten ut fra din egen aktivitet",
      off: "Ingen påminnelser planlagt",
    },
    permission: {
      title: "Varsler er av",
      body: "BudgetArk trenger tillatelse til varsler for å sende avstemmingspåminnelser. Du kan slå det på i telefonens innstillinger.",
      notNow: "Ikke nå",
      openSettings: "Åpne innstillinger",
    },
    sections: {
      remindAbout: "MINN MEG PÅ",
      afterQuietFor: "ETTER IKKE Å HA LOGGET I",
      timeOfDay: "TID PÅ DAGEN",
      payments: "BETALINGER SOM FORFALLER",
      paymentLead: "MINN MEG",
    },
    checkIns: {
      label: "Logge utgifter",
      description:
        "Når du ikke har logget en stund - å logge en post nullstiller tidtakeren",
    },
    monthStart: {
      label: "Planlegging ved månedsstart",
      description:
        "Den 1. i måneden: sett månedens mål og gå gjennom forrige måned",
    },
    cadence: {
      "1": "Daglig",
      "3": "Hver 3. dag",
      "7": "Ukentlig",
    },
    hour: {
      "9": "Morgen",
      "13": "Ettermiddag",
      "19": "Kveld",
    },
    /** Payment reminders: one switch per kind, all off until chosen. */
    billsDue: {
      label: "Regninger",
      description: "Gjentakende regninger som ikke er betalt ennå",
    },
    cardPayments: {
      label: "Kredittkortbetalinger",
      description:
        "Kort med saldo og valgt forfallsdag, til du logger betalingen",
    },
    loanPayments: {
      label: "Lånebetalinger",
      description:
        "Forbruks-, bil- og boliglån med valgt forfallsdag, til du logger betalingen",
    },
    cardFees: {
      label: "Årsavgift på kort",
      description:
        "45 og 14 dager før et kort i Kortinnsikt fornyes, så du kan bestemme om du vil beholde det",
    },
    /** Keyed by PaymentLeadDays. */
    paymentLead: {
      "0": "Samme dag",
      "1": "1 dag før",
      "3": "3 dager før",
    },
    privacy:
      "Påminnelsene planlegges helt på denne enheten og viser aldri beløp, navn eller kontoopplysninger. Ingenting sendes noe sted - BudgetArk har ingen server.",
  },
  spotlight: {
    newIn: "NYTT I {{version}}",
    fullReleaseNotes: "Full versjonsinformasjon",
    fullReleaseNotesA11y: "Åpne full versjonsinformasjon",
    skipA11y: "Hopp over oppdateringsnyhetene",
    nextA11y: "Neste funksjon",
    browseGuide: "Bla gjennom alle funksjoner i guiden",
    browseGuideA11y: "Åpne funksjonsguiden",
    feedbackPrompt: "Husk: Finner du en feil eller har en idé til en funksjon, bruk Send tilbakemelding i Profil.",
  },
  /** Funksjonsguide-panelet (FeatureGuideModal): den søkbare katalogen over alle funksjoner. */
  featureGuide: {
    title: "Funksjonsguide",
    /** Link row above the search: replays this version's debut carousel. */
    replaySpotlight: "Oppdateringsnyheter",
    replaySpotlightHint: "Se hva som er nytt i denne versjonen av BudgetArk igjen",
    replaySpotlightA11y: "Spill av oppdateringsnyhetene igjen",
    /** Group title for the coachmark tour steps listed under the features. */
    toursTitle: "Omvisning per fane",
    /** Footer button: rerun the first-launch flow. */
    redoOnboarding: "Ta introduksjonen på nytt",
    intro:
      "Alt BudgetArk kan gjøre, per fane. Trykk på en funksjon for å se hvor den ligger og hvordan du bruker den.",
    searchPlaceholder: "Søk - prøv «kvittering» eller «lønning»",
    clearSearchA11y: "Tøm søket",
    noMatches: {
      title: "Ingen treff",
      body: "Prøv et annet ord - f.eks. «bank», «regning», «mål» eller navnet på en fane.",
    },
    howTo: "Slik bruker du den",
    newIn: "Nytt i {{version}}",
    expandA11y: "Vis hvordan du bruker {{title}}",
    collapseA11y: "Skjul stegene for {{title}}",
    areas: {
      debts: "Gjeld",
      budget: "Budsjett",
      bridge: "Broen",
      charts: "Sjøkart",
      profile: "Profil",
    },
  },
  unlock: {
    kicker: "MERKE LÅST OPP",
    moreToCelebrate_one: "+{{count}} til å feire",
    moreToCelebrate_other: "+{{count}} til å feire",
    nextBadge: "Neste merke",
    keepGoing: "Fortsett",
  },
  newBadge: "NYTT",
  updateReady: {
    title: "Oppdatering klar",
    defaultMessage: "En ny oppdatering er klar til å installeres.",
    moreInReleaseNotes: "+{{n}} til i versjonsinformasjonen",
    seeFullNotes: "Les all versjonsinformasjon",
    onWebsite: "Nettsted",
    onGitHub: "GitHub",
    seeFullNotesHint: "Åpnes i nettleseren. Finnes også under Profil → Versjonsinformasjon etter installasjonen.",
    published: "Publisert {{when}}",
    later: "Senere",
    installNow: "Installer nå",
  },
  whatsNew: {
    title: "Nytt i v{{version}}",
    more: "+{{n}} til",
    seeWhatsNew: "Se hva som er nytt",
    maybeLater: "Kanskje senere",
  },
};
