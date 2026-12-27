/**
 * BudgetArk - Deutsche Texte: Brücke-Tab (screen)
 * File: src/i18n/locales/de/bridgeScreen.ts
 *
 * German counterpart of en/bridgeScreen.ts. Informal "du" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { Localized } from "../types";
import type { bridgeScreen as en } from "../en/bridgeScreen";

export const bridgeScreen: Localized<typeof en> = {
  header: {
    title: "Die Brücke",
    subtitle: "Nettovermögen, Konten und Fortschritt.",
  },
  accounts: {
    title: "Konten",
    add: "+ Neu",
    empty: "Erfasse hier die Kontostände von Girokonto, Sparkonto, Altersvorsorge, HSA und anderen Konten.",
    total: "Gesamt",
    across_one: "auf {{count}} Konto",
    across_other: "auf {{count}} Konten",
    plusEmergencyFund: " + Notgroschen",
    changeLabel: "Änderung",
    changeChipA11y: "Änderung über {{period}} anzeigen",
    periods: {
      "1D": "1 T",
      "7D": "7 T",
      "30D": "30 T",
      "90D": "90 T",
    },
    trackingHint: "Die Aufzeichnung beginnt heute - Anstieg/Rückgang erscheint ab dem nächsten Besuch.",
    emergencyFund: "Notgroschen",
    efFromAccounts_one: "Aus {{count}} Sparkonto",
    efFromAccounts_other: "Aus {{count}} Sparkonten",
    savingsGoal: "Sparziel",
    categories: {
      checking: "Girokonto",
      savings: "Sparkonto",
      retirement: "Altersvorsorge",
      hsa: "HSA",
      investment: "Depot",
      other: "Sonstiges",
    },
    edit: "Bearbeiten",
    editA11y: "{{name}} bearbeiten",
    cash: "Bargeld",
    noHoldings: "Noch keine Wertpapiere - tippe auf Bearbeiten, um Ticker hinzuzufügen.",
    fund: "Fonds",
    shares_one: "{{count}} Anteil",
    shares_other: "{{count}} Anteile",
    units_one: "{{count}} Einheit",
    units_other: "{{count}} Einheiten",
    tracks: "Folgt {{symbol}}",
    manualValue: "Manueller Wert",
    addHsaAccount: "+ HSA-Konto hinzufügen",
    addBroker: "+ Depot hinzufügen",
  },
  holdingsNudge: {
    a11y: "Live-Wertpapiere einschalten, um geteilte Positionen zu sehen",
    title: "📈 Mit dir geteilte Wertpapiere",
    body_one:
      "{{count}} Position von deinem Partner synchronisiert. Schalte Live-Wertpapiere ein, um sie zu sehen und ihren Wert in dein Nettovermögen einzurechnen.",
    body_other:
      "{{count}} Positionen von deinem Partner synchronisiert. Schalte Live-Wertpapiere ein, um sie zu sehen und ihren Wert in dein Nettovermögen einzurechnen.",
    cta: "Live-Wertpapiere einschalten ›",
  },
  prices: {
    asOf: "Kurse vom {{date}}",
    notFetched: "Kurse noch nicht abgerufen",
    updateA11y: "Kurse jetzt aktualisieren",
    updating: "Wird aktualisiert...",
    update: "Kurse aktualisieren",
    updateNew: "Neue Ticker abrufen",
    notices: {
      unavailable:
        "Kurse konnten gerade nicht aktualisiert werden. Prüfe deine Verbindung und versuch es in ein paar Minuten erneut.",
      rateLimited: "Die Kurse wurden heute bereits aktualisiert.",
      newLater: "Neue Ticker können noch nicht abgerufen werden. Sie sind bei der nächsten täglichen Aktualisierung dabei.",
      unpriced:
        "Kein Kurs für {{symbols}} gefunden. Prüfe den Ticker und ob er Aktie/ETF oder Krypto sein sollte.",
      partial_one:
        "Die meisten Kurse sind aktualisiert - {{count}} Ticker wird noch geladen. Tippe in ein paar Minuten erneut, um abzuschließen.",
      partial_other:
        "Die meisten Kurse sind aktualisiert - {{count}} Ticker werden noch geladen. Tippe in ein paar Minuten erneut, um abzuschließen.",
      partialUnknown: "Die meisten Kurse sind aktualisiert - tippe in ein paar Minuten erneut, um abzuschließen.",
    },
  },
  plans: {
    title: "Anschaffungspläne",
    planA11y: "Neue Anschaffung im Karten-Tab planen",
    add: "+ Planen",
    hint: "Tippe auf einen Plan, um zurückgelegtes Geld hinzuzufügen.",
    empty:
      "Sparst du auf etwas? Tippe auf + Planen, um im Karten-Tab einen Ansparposten anzulegen - er wird hier verfolgt und zählt zu deinem Nettovermögen.",
  },
  shipsLog: {
    a11y: "Logbuch mit Erfolgen öffnen",
    title: "Logbuch",
    earned: "{{count}}/{{total}} erreicht",
  },
  assetModal: {
    editTitle: "Konto bearbeiten",
    addTitle: "Konto hinzufügen",
    subHsa: "Erfasse den Bargeldbestand deines HSA und die Aktien oder ETFs darin.",
    subHoldings: "Füge das Depot und die darin gehaltenen Aktien oder ETFs hinzu. Sein Wert ergibt sich aus den Positionen.",
    subBalance: "Erfasse einen Kontostand, der in deinen Nettovermögens-Verlauf einfließt.",
    namePlaceholderBroker: "Name des Depots (z. B. Fidelity)",
    namePlaceholderHsa: "HSA-Anbieter (z. B. Fidelity)",
    namePlaceholder: "Kontoname",
    balancePlaceholderHsa: "Bargeldbestand",
    balancePlaceholder: "Kontostand",
    apyPlaceholder: "Zins % p. a. (optional) - z. B. 4,5",
    apyA11y: "Jahreszins",
    efToggleA11y: "Dieses Konto ist mein Notgroschen",
    efToggleLabel: "🛡️ Notgroschen",
    efToggleHint:
      "Zähle diesen Kontostand als deinen Notgroschen. Mit zugewiesenen Konten folgt der Notgroschen deren Gesamtstand (Bank-Sync hält ihn aktuell) statt manueller Einzahlungen.",
    tickerHint:
      "Füge Aktien/ETFs per Ticker (AAPL) hinzu. Wähle für eine Kryptowährung wie XRP zuerst „Krypto“, damit ihr eigener Kurs verwendet wird. Für einen Altersvorsorge-Fonds ohne Ticker (z. B. Spartan 500 Index Pool) nutze „Fonds hinzufügen“. Symbole gehen erst beim Tippen auf „Kurse aktualisieren“ an den Kursdienst - füge erst alle hinzu und rufe die Kurse dann einmal ab.",
    fundNamePlaceholder: "Fondsname (z. B. Spartan 500 Index Pool)",
    removeFund: "Fonds entfernen",
    proxyPlaceholder: "Index folgen (optional, z. B. VOO)",
    valuePlaceholder: "Aktueller Wert",
    fundHintProxy: "Folgt {{symbol}} zwischen Aktualisierungen - gib den Wert aus jedem Auszug neu ein, um neu zu verankern.",
    fundHintManual: "Kein Index - behält den eingegebenen Wert, bis du ihn änderst.",
    typeStock: "Aktie/ETF",
    typeCrypto: "Krypto",
    tickerPlaceholder: "z. B. AAPL",
    cryptoPlaceholder: "z. B. XRP",
    cryptoHint: "Kurs über {{symbol}}, angezeigt in deiner Währung.",
    sharesPlaceholder: "Anteile",
    unitsPlaceholder: "Einheiten",
    costPlaceholder: "Kaufpreis",
    removeTicker: "Ticker entfernen",
    addTicker: "+ Ticker hinzufügen",
    addFund: "+ Fonds hinzufügen",
    deleteLink: "Dieses Konto löschen",
    /** Shown when Save is refused or fails - one message per field that is wrong. */
    errors: {
      summary: "Behebe die oben genannten Probleme und speichere dann. Um eine Position zu entfernen, nutze ihr ✕.",
      saveFailed: "Dieses Konto konnte nicht gespeichert werden. Prüfe es und versuche es erneut.",
      name: "Gib dem Konto einen Namen.",
      balance: "Gib einen Kontostand von 0 oder mehr ein.",
      apy: "Gib den Zinssatz in Prozent ein oder lass das Feld leer.",
      symbol: "Gib ein Kürzel wie AAPL ein.",
      cryptoSymbol: "Gib eine Kryptowährung wie XRP ein oder ein Paar in USD, EUR, GBP, CAD, JPY oder SEK wie ETH/EUR.",
      shares: "Gib die Anzahl der Anteile ein (mehr als 0).",
      units: "Gib die Anzahl der Einheiten ein (mehr als 0).",
      costBasis: "Der Einstandswert muss eine Zahl sein oder leer bleiben.",
      fundName: "Gib dem Fonds einen Namen.",
      fundValue: "Gib den aktuellen Wert des Fonds ein.",
      proxy: "Der Index muss ein Kürzel wie VOO sein oder leer bleiben.",
    },
    /** Confirm shown before an account delete - it also drops holdings and syncs. */
    deleteConfirm: {
      title: "Konto löschen?",
      message: "„{{name}}“ wird aus deinem Nettovermögen entfernt.",
      holdingsNote_one: "Die {{count}} zugehörige Position wird ebenfalls gelöscht.",
      holdingsNote_other: "Die {{count}} zugehörigen Positionen werden ebenfalls gelöscht.",
      syncNote: "Wenn du mit einem Partner synchronisierst, wird es auch auf dessen Gerät entfernt.",
    },
    /** Undo snackbar shown after an account delete. */
    undoDeleted: "„{{name}}“ gelöscht",
    deleteFailed: {
      title: "Konto konnte nicht gelöscht werden",
      message: "Beim Speichern ist ein Fehler aufgetreten. Bitte versuche es erneut.",
    },
    restoreFailed: {
      title: "Konto konnte nicht wiederhergestellt werden",
      message: "Beim Speichern ist ein Fehler aufgetreten. Bitte versuche es erneut oder lege das Konto neu an.",
    },
  },
  ark: {
    setUp: "Einrichten",
    open: "Öffnen",
    intro: "Dein Plan für eine stabile finanzielle Basis, Schritt für Schritt. Er beginnt mit einem kleinen Notgroschen.",
  },
  customize: {
    open: "Anpassen",
    title: "Brücke anpassen",
    subtitle: "Wähle, welche Karten angezeigt werden. Beim Ausblenden wird nichts gelöscht.",
    /** Keyed by BridgeCardId (storage/bridgeLayoutStorage). */
    cards: {
      thisMonth: {
        label: "Dieser Monat",
        hint: "Bisherige Ausgaben und deine letzten Buchungen.",
      },
    },
  },
  efNotice: {
    title: "Dein Notgroschen kann niedriger aussehen",
    body: "Sparbuchungen zählen jetzt nur noch, wenn du es so willst. {{amount}} aus früheren Sparbuchungen zählen nicht mit. Zähle sie mit, wenn das Geld für Notfälle ist. Das geht auch später: Tippe unten auf Notgroschen.",
  },
  efModal: {
    title: "Notgroschen",
    currentBalance: "Aktueller Stand: {{amount}}",
    amountPlaceholder: "Betrag hinzufügen (negativ zum Entnehmen)",
    hint: "Positive Zahl zum Einzahlen, negative zum Entnehmen.",
    invalidAmount: "Gib einen Betrag ungleich null ein, z. B. 50 oder -50.",
    editTarget: "Ziel in „Baue deine Arche“ ändern",
    countPast: "{{amount}} aus früheren Sparbuchungen mitzählen",
    countPastTitle: "Frühere Ersparnisse mitzählen?",
    countPastMessage: "{{amount}} aus deinen früheren Sparbuchungen zählen dann zum Notgroschen. Du kannst jede Buchung später im Budget ändern.",
    countPastConfirm: "Mitzählen",
    entryWithdrawn: "Aus dem Notgroschen entnommen",
  },
  disclosure: {
    notNow: "Jetzt nicht",
    enable: "Einschalten",
  },
};
