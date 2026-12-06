/**
 * BudgetArk - Norske tekster: Gjeld-fanen (kortfordeler)
 * File: src/i18n/locales/nb/debtsBenefits.ts
 *
 * Norwegian Bokmål counterpart of en/debtsBenefits.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Card and benefit names
 * arrive as English product names from data/cardBenefitsCatalog.ts.
 */

import type { Localized } from "../types";
import type { debtsBenefits as en } from "../en/debtsBenefits";

export const debtsBenefits: Localized<typeof en> = {
  tile: {
    eyebrow: "KORTFORDELER",
    emptyTitle: "Betaler kortene dine for seg selv?",
    emptyBody: "Se kredittene som følger med premiumkortene dine, og hvilke du ikke har brukt ennå.",
    leftNow: "{{amount}} i kreditter å bruke",
    allUsed: "Alle gjeldende kreditter er brukt",
    tracked: "Kort som følges: {{count}}",
    openA11y: "Åpne kortfordeler",
  },
  title: "Kortfordeler",
  subtitle: "Vilkår sjekket {{date}}",
  insights: {
    title: "Hva du bør gjøre nå",
    none: "Ingenting trenger oppmerksomheten din akkurat nå.",
    missedSpend: "Du kjøpte noe som {{benefit}} på {{card}} dekker, men ingen kreditt ble bokført. Betal med det kortet for å få {{amount}} tilbake.",
    missedSpendEnroll: "Du kjøpte noe som {{benefit}} på {{card}} dekker, men ingen kreditt ble bokført. Sjekk at fordelen er slått på i kortets app, og betal så med det kortet for å få {{amount}} tilbake.",
    expiring: "{{amount}} av {{benefit}} på {{card}} forsvinner om {{days}} dager.",
    expiringToday: "{{amount}} av {{benefit}} på {{card}} forsvinner i dag.",
    streak: "{{benefit}} på {{card}} har stått ubrukt {{count}} ganger på rad. Det er {{amount}} du ikke har hentet ut.",
    renewal: "Avgiften på {{fee}} for {{card}} forfaller om omtrent {{days}} dager. I år har kortet gitt deg {{captured}} tilbake.",
    covered: "{{card}} har betalt for seg selv: {{captured}} tilbake mot en avgift på {{fee}}.",
  },
  card: {
    earned: "{{captured}} tilbake av en avgift på {{fee}}",
    earnedNoFee: "{{captured}} tilbake i år",
    offer: "{{available}} tilgjengelig i år",
    missed: "{{amount}} gått tapt",
    linked: "Kreditter oppdages fra banksynkroniseringen.",
    unlinked: "Ikke koblet til en bankkonto. Trykk på en fordel når du bruker den.",
    renewsIn: "Årsavgiften bokføres i {{month}} · om {{days}} dager",
    renewalUnknown: "Velg måneden årsavgiften bokføres",
    renewalHint: "Hvilken måned bokføres årsavgiften din?",
    remove: "Slutt å følge dette kortet",
    removeTitle: "Slutte å følge {{card}}?",
    removeBody: "Historikken for fordelene på denne enheten slettes.",
    removeConfirm: "Slutt å følge",
  },
  benefit: {
    left: "{{amount}} igjen · {{days}} dager",
    leftToday: "{{amount}} igjen · slutter i dag",
    used: "Brukt",
    usedOf: "{{used}} av {{amount}}",
    manualHint: "Vises ikke på kontoutskriften. Trykk når du bruker den.",
    enroll: "Må slås på i kortets app.",
    cadence: {
      monthly: "Månedlig",
      quarterly: "Kvartalsvis",
      semiannual: "To ganger i året",
      annual: "Årlig",
    },
    markA11y: "Merk {{benefit}} som brukt",
    unmarkA11y: "Angre merkingen av {{benefit}} som brukt",
  },
  add: {
    title: "Legg til et kort",
    hint: "Et kort på en tilkoblet bankkonto legges til av seg selv når navnet gjenkjennes. Andre kort legger du til her.",
    fee: "{{fee}} i året",
    whichAccount: "Hvilken konto er {{card}}?",
    noAccount: "Ingen av disse",
  },
  footer: "Vilkårene ble sist sjekket i {{date}}, og utstederne endrer dem ofte, så bekreft detaljene på kortets egen side. Bare kreditter som vises på kontoutskriften kan oppdages. Kreditter i apper og andre fordeler merker du for hånd.",
};
