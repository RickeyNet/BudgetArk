/**
 * BudgetArk - Deutsche Texte: Schulden-Tab (Kartenvorteile)
 * File: src/i18n/locales/de/debtsBenefits.ts
 *
 * German counterpart of en/debtsBenefits.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Card and benefit names
 * arrive as English product names from data/cardBenefitsCatalog.ts.
 */

import type { Localized } from "../types";
import type { debtsBenefits as en } from "../en/debtsBenefits";

export const debtsBenefits: Localized<typeof en> = {
  tile: {
    eyebrow: "KARTENVORTEILE",
    emptyTitle: "Lohnen sich deine Karten?",
    emptyBody: "Sieh dir die Guthaben deiner Premium-Karten an und welche du noch nicht genutzt hast.",
    leftNow: "{{amount}} Guthaben noch offen",
    allUsed: "Alle aktuellen Guthaben sind genutzt",
    tracked: "Erfasste Karten: {{count}}",
    openA11y: "Kartenvorteile öffnen",
  },
  title: "Kartenvorteile",
  subtitle: "Bedingungen geprüft: {{date}}",
  insights: {
    title: "Was du jetzt tun kannst",
    none: "Im Moment gibt es nichts zu tun.",
    missedSpend: "Du hast etwas gekauft, das das Guthaben „{{benefit}}“ deiner {{card}} abdeckt, aber es wurde nichts gutgeschrieben. Zahle mit dieser Karte, um {{amount}} zurückzubekommen.",
    missedSpendEnroll: "Du hast etwas gekauft, das das Guthaben „{{benefit}}“ deiner {{card}} abdeckt, aber es wurde nichts gutgeschrieben. Prüfe, ob der Vorteil in der App deiner Karte aktiviert ist, und zahle dann mit dieser Karte, um {{amount}} zurückzubekommen.",
    expiring: "{{amount}} aus „{{benefit}}“ deiner {{card}} verfallen in {{days}} Tagen.",
    expiringToday: "{{amount}} aus „{{benefit}}“ deiner {{card}} verfallen heute.",
    streak: "„{{benefit}}“ deiner {{card}} blieb {{count}}-mal in Folge ungenutzt. Das sind {{amount}}, die du nicht abgerufen hast.",
    renewal: "Die Gebühr von {{fee}} für deine {{card}} wird in etwa {{days}} Tagen fällig. In diesem Jahr hat dir die Karte {{captured}} zurückgegeben.",
    covered: "Deine {{card}} hat sich bezahlt gemacht: {{captured}} zurück bei {{fee}} Gebühr.",
  },
  card: {
    earned: "{{captured}} zurück bei {{fee}} Gebühr",
    earnedNoFee: "{{captured}} zurück in diesem Jahr",
    offer: "{{available}} in diesem Jahr möglich",
    missed: "{{amount}} verpasst",
    linked: "Gutschriften werden bei der Banksynchronisierung erkannt.",
    unlinked: "Mit keinem Bankkonto verbunden. Tippe auf einen Vorteil, wenn du ihn nutzt.",
    renewsIn: "Jahresgebühr im {{month}} · in {{days}} Tagen",
    renewalUnknown: "Monat der Jahresgebühr festlegen",
    renewalHint: "In welchem Monat wird deine Jahresgebühr gebucht?",
    remove: "Diese Karte nicht mehr erfassen",
    removeTitle: "{{card}} nicht mehr erfassen?",
    removeBody: "Der Verlauf ihrer Vorteile auf diesem Gerät wird gelöscht.",
    removeConfirm: "Nicht mehr erfassen",
  },
  benefit: {
    left: "{{amount}} übrig · {{days}} Tage",
    leftToday: "{{amount}} übrig · endet heute",
    used: "Genutzt",
    usedOf: "{{used}} von {{amount}}",
    manualHint: "Erscheint nicht auf deiner Abrechnung. Tippe, wenn du es nutzt.",
    enroll: "Muss in der App deiner Karte aktiviert werden.",
    cadence: {
      monthly: "Monatlich",
      quarterly: "Vierteljährlich",
      semiannual: "Zweimal im Jahr",
      annual: "Jährlich",
    },
    markA11y: "{{benefit}} als genutzt markieren",
    unmarkA11y: "Markierung „genutzt“ für {{benefit}} zurücknehmen",
  },
  addHint: "Um die Vorteile einer Karte zu verfolgen, bearbeite die Karte im Tab Schulden und wähle ihren Kartentyp.",
  customCard: "Eigene Karte",
  form: {
    label: "KARTENTYP",
    hint: "Wähle deine Karte, um ihre Guthaben und Vorteile zu verfolgen.",
    useSuggestion: "{{card}} verwenden",
    choose: "Karte auswählen",
    chooseOther: "Andere Karte auswählen",
    change: "Karte ändern",
    remove: "Vorteile nicht verfolgen",
    searchPlaceholder: "Karten suchen",
    noMatches: "Keine passende Karte.",
    notListed: "Meine Karte ist nicht dabei",
    notListedHint: "Gib Gebühr und Vorteile selbst ein.",
    feeLine: "{{issuer}} · {{fee}} pro Jahr",
    benefitCount: "Vorteile: {{count}}",
    detected: "Gutschriften auf der Abrechnung werden beim Bankabgleich erkannt",
    byHand: "tippe auf einen Vorteil, wenn du ihn nutzt",
    customHint: "Gib die Jahresgebühr und jeden Vorteil ein. Als genutzt markierst du sie in der Übersicht Kartenvorteile.",
    customFee: "JAHRESGEBÜHR",
    customBenefits: "VORTEILE",
    benefitName: "Vorteil, z. B. Restaurantguthaben",
    benefitAmount: "Betrag",
    addBenefit: "Vorteil hinzufügen",
    removeBenefit: "Vorteil entfernen",
    pickFromList: "Stattdessen aus der Liste wählen",
  },
  footer: "Die Bedingungen wurden zuletzt im {{date}} geprüft, und Kartenanbieter ändern sie oft. Prüfe die Details daher auf der Seite deiner Karte. Erkannt werden nur Gutschriften, die auf deiner Abrechnung erscheinen. Guthaben in Apps und sonstige Vorteile markierst du von Hand.",
};
