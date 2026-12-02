/**
 * BudgetArk - Deutsche Texte: gemeinsames Vokabular
 * File: src/i18n/locales/de/common.ts
 *
 * German counterpart of en/common.ts. Tone: informal "du" throughout the
 * German locale (the norm for consumer finance apps in DACH); keep that
 * consistent - never mix in "Sie".
 */

import type { Localized } from "../types";
import type { common as en } from "../en/common";

export const common: Localized<typeof en> = {
  done: "Fertig",
  cancel: "Abbrechen",
  save: "Speichern",
  delete: "Löschen",
  ok: "OK",
  close: "Schließen",
  on: "Ein",
  off: "Aus",
  yes: "Ja",
  no: "Nein",
  back: "Zurück",
  next: "Weiter",
  skip: "Überspringen",
  edit: "Bearbeiten",
  add: "Hinzufügen",
  remove: "Entfernen",
  continue: "Fortfahren",
  confirm: "Bestätigen",
  learnMore: "Mehr erfahren",
  gotIt: "Verstanden",
  opens: "Öffnet",
  unknown: "Unbekannt",
  undo: "RÜCKGÄNGIG",
  undoLastAction: "Letzte Aktion rückgängig machen",
  /** Undo toast's ✕ (UndoProvider), read out by screen readers. */
  dismiss: "Ausblenden",
  /** App.tsx - the saved user record couldn't be read at launch. */
  startupError: {
    title: "Deine Daten konnten nicht geladen werden",
    body:
      "BudgetArk konnte seine gespeicherten Daten auf diesem Gerät nicht lesen. Das kann passieren, wenn kaum noch freier Speicher da ist. Deine Daten wurden nicht verändert - meist hilft es, etwas Platz zu schaffen.",
    retry: "Erneut versuchen",
  },
  crashScreen: {
    title: "Etwas ist schiefgelaufen",
    body:
      "BudgetArk hat einen Fehler festgestellt und diesen Bildschirm angehalten. Deine Daten sind sicher - nichts wurde geändert oder gelöscht. Versuche es erneut, um den Bildschirm neu zu laden.",
    loopBody:
      "Das passiert wiederholt. Ein Neustart der App behebt es meistens. Deine Daten sind sicher.",
    retry: "Erneut versuchen",
    restart: "App neu starten",
  },
  /** components/LoadErrorBanner - a tab whose storage read failed. */
  loadError: {
    message:
      "Deine Daten konnten auf diesem Gerät nicht gelesen werden. Es wurde nichts gelöscht, aber die Anzeige hier kann unvollständig oder veraltet sein.",
    retry: "Erneut versuchen",
  },
  weekdays: {
    sun: "So",
    mon: "Mo",
    tue: "Di",
    wed: "Mi",
    thu: "Do",
    fri: "Fr",
    sat: "Sa",
  },
};
