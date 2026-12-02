/**
 * BudgetArk - Svenska texter: gemensamt ordförråd
 * File: src/i18n/locales/sv/common.ts
 *
 * Swedish counterpart of en/common.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. "common" is for strings
 * whose translation must stay identical everywhere - keep them short.
 */

import type { Localized } from "../types";
import type { common as en } from "../en/common";

export const common: Localized<typeof en> = {
  done: "Klar",
  cancel: "Avbryt",
  save: "Spara",
  delete: "Ta bort",
  ok: "OK",
  close: "Stäng",
  on: "På",
  off: "Av",
  yes: "Ja",
  no: "Nej",
  back: "Tillbaka",
  next: "Nästa",
  skip: "Hoppa över",
  edit: "Redigera",
  add: "Lägg till",
  remove: "Ta bort",
  continue: "Fortsätt",
  confirm: "Bekräfta",
  learnMore: "Läs mer",
  gotIt: "Uppfattat",
  opens: "Öppnar",
  unknown: "Okänd",
  undo: "ÅNGRA",
  undoLastAction: "Ångra senaste åtgärden",
  /** Undo toast's ✕ (UndoProvider), read out by screen readers. */
  dismiss: "Stäng",
  /** App.tsx - the saved user record couldn't be read at launch. */
  startupError: {
    title: "Det gick inte att läsa in dina data",
    body:
      "BudgetArk kunde inte läsa sina sparade data på den här enheten. Det kan hända när telefonen har väldigt lite ledigt utrymme. Dina data har inte ändrats - att frigöra utrymme brukar lösa det.",
    retry: "Försök igen",
  },
  crashScreen: {
    title: "Något gick fel",
    body:
      "BudgetArk stötte på ett fel och stoppade den här skärmen. Dina data är säkra - inget har ändrats eller raderats. Försök igen för att läsa in skärmen på nytt.",
    loopBody:
      "Det här händer om och om igen. Att starta om appen brukar lösa det. Dina data är säkra.",
    retry: "Försök igen",
    restart: "Starta om appen",
  },
  /** components/LoadErrorBanner - a tab whose storage read failed. */
  loadError: {
    message:
      "Det gick inte att läsa dina data från den här telefonen. Ingenting har tagits bort, men det som visas här kan vara ofullständigt eller inaktuellt.",
    retry: "Försök igen",
  },
  weekdays: {
    sun: "Sön",
    mon: "Mån",
    tue: "Tis",
    wed: "Ons",
    thu: "Tor",
    fri: "Fre",
    sat: "Lör",
  },
};
