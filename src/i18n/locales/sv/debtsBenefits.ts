/**
 * BudgetArk - Svenska texter: fliken Skulder (kortförmåner)
 * File: src/i18n/locales/sv/debtsBenefits.ts
 *
 * Swedish counterpart of en/debtsBenefits.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Card and benefit names
 * arrive as English product names from data/cardBenefitsCatalog.ts.
 */

import type { Localized } from "../types";
import type { debtsBenefits as en } from "../en/debtsBenefits";

export const debtsBenefits: Localized<typeof en> = {
  tile: {
    eyebrow: "KORTFÖRMÅNER",
    emptyTitle: "Betalar dina kort för sig själva?",
    emptyBody: "Se krediterna som ingår i dina premiumkort och vilka du inte har använt än.",
    leftNow: "{{amount}} i krediter att använda",
    allUsed: "Alla aktuella krediter är använda",
    tracked: "Kort som följs: {{count}}",
    openA11y: "Öppna kortförmåner",
  },
  title: "Kortförmåner",
  subtitle: "Villkor kontrollerade {{date}}",
  insights: {
    title: "Vad du bör göra nu",
    none: "Inget behöver din uppmärksamhet just nu.",
    missedSpend: "Du köpte något som {{benefit}} på {{card}} täcker, men ingen kredit bokfördes. Betala med det kortet för att få tillbaka {{amount}}.",
    missedSpendEnroll: "Du köpte något som {{benefit}} på {{card}} täcker, men ingen kredit bokfördes. Kontrollera att förmånen är aktiverad i kortets app och betala sedan med det kortet för att få tillbaka {{amount}}.",
    expiring: "{{amount}} av {{benefit}} på {{card}} försvinner om {{days}} dagar.",
    expiringToday: "{{amount}} av {{benefit}} på {{card}} försvinner i dag.",
    streak: "{{benefit}} på {{card}} har stått oanvänd {{count}} gånger i rad. Det är {{amount}} som du inte har hämtat ut.",
    renewal: "Avgiften på {{fee}} för {{card}} förfaller om ungefär {{days}} dagar. I år har kortet gett tillbaka {{captured}}.",
    covered: "{{card}} har betalat för sig självt: {{captured}} tillbaka mot en avgift på {{fee}}.",
  },
  card: {
    earned: "{{captured}} tillbaka av en avgift på {{fee}}",
    earnedNoFee: "{{captured}} tillbaka i år",
    offer: "{{available}} tillgängligt i år",
    missed: "{{amount}} missat",
    linked: "Krediter upptäcks från banksynkroniseringen.",
    unlinked: "Inte kopplat till ett bankkonto. Tryck på en förmån när du använder den.",
    renewsIn: "Årsavgiften bokförs i {{month}} · om {{days}} dagar",
    renewalUnknown: "Välj månaden då årsavgiften bokförs",
    renewalHint: "Vilken månad bokförs din årsavgift?",
    remove: "Sluta följa det här kortet",
    removeTitle: "Sluta följa {{card}}?",
    removeBody: "Historiken för dess förmåner på den här enheten rensas.",
    removeConfirm: "Sluta följa",
  },
  benefit: {
    left: "{{amount}} kvar · {{days}} dagar",
    leftToday: "{{amount}} kvar · slutar i dag",
    used: "Använd",
    usedOf: "{{used}} av {{amount}}",
    manualHint: "Syns inte på kontoutdraget. Tryck när du använder den.",
    enroll: "Måste aktiveras i kortets app.",
    cadence: {
      monthly: "Månadsvis",
      quarterly: "Kvartalsvis",
      semiannual: "Två gånger om året",
      annual: "Årligen",
    },
    markA11y: "Markera {{benefit}} som använd",
    unmarkA11y: "Ångra markeringen av {{benefit}} som använd",
  },
  addHint: "Om du vill följa ett korts förmåner redigerar du kortet på fliken Skulder och väljer korttyp.",
  customCard: "Ditt eget kort",
  form: {
    label: "KORTTYP",
    hint: "Välj ditt kort för att följa krediterna och förmånerna som ingår.",
    useSuggestion: "Använd {{card}}",
    choose: "Välj ditt kort",
    chooseOther: "Välj ett annat kort",
    change: "Byt kort",
    remove: "Följ inte förmåner",
    searchPlaceholder: "Sök kort",
    noMatches: "Inga kort matchar.",
    notListed: "Mitt kort finns inte i listan",
    notListedHint: "Ange avgift och förmåner själv.",
    feeLine: "{{issuer}} · {{fee}} per år",
    benefitCount: "Förmåner: {{count}}",
    detected: "krediter på kontoutdraget upptäcks vid banksynkningen",
    byHand: "tryck på en förmån när du använder den",
    customHint: "Ange årsavgiften och varje förmån. Du markerar dem som använda i översikten Kortförmåner.",
    customFee: "ÅRSAVGIFT",
    customBenefits: "FÖRMÅNER",
    benefitName: "Förmån, t.ex. restaurangkredit",
    benefitAmount: "Belopp",
    addBenefit: "Lägg till en förmån",
    removeBenefit: "Ta bort förmån",
    pickFromList: "Välj från listan i stället",
  },
  footer: "Villkoren kontrollerades senast i {{date}}, och utgivarna ändrar dem ofta, så bekräfta detaljerna på kortets egen sida. Bara krediter som syns på kontoutdraget kan upptäckas. Krediter i appar och andra förmåner markerar du för hand.",
};
