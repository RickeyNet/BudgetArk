/**
 * BudgetArk - Русские тексты: Профиль (connections)
 * File: src/i18n/locales/ru/profileConnections.ts
 *
 * Russian counterpart of en/profileConnections.ts. Informal "ты"
 * throughout; see src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { LocalizedPlural } from "../types";
import type { profileConnections as en } from "../en/profileConnections";

export const profileConnections: LocalizedPlural<typeof en> = {
  banks: {
    sectionTitle: "ПОДКЛЮЧЕНИЯ",
    bankConnections: "Подключения банков",
    needsAttention: "Требует внимания",
    importPrompt: "Импортируй операции из своего банка",
    connectedCount_one: "{{count}} подключение",
    connectedCount_few: "{{count}} подключения",
    connectedCount_many: "{{count}} подключений",
    connectedCount_other: "{{count}} подключений",
    waiting_one: "{{count}} операция ждёт",
    waiting_few: "{{count}} операции ждут",
    waiting_many: "{{count}} операций ждут",
    waiting_other: "{{count}} операций ждут",
    disclosure: {
      notNow: "Не сейчас",
      continue: "Продолжить",
    },
  },
  /** Bridge/Budget banner when a bank connection needs the user. */
  banner: {
    title: "Подключению банка нужно внимание",
    body: "Банку нужен повторный вход, или последняя синхронизация не удалась. Открой «Подключения банков», чтобы это исправить.",
    open: "Открыть",
    later: "Позже",
  },
  partnerSync: {
    sectionTitle: "СИНХРОНИЗАЦИЯ С ПАРТНЁРОМ",
    pair: "Связать с партнёром",
    pairSubtext: "Синхронизация бюджетов по Wi-Fi - без аккаунта",
    autoSyncStatus: "Автосинхронизация {{state}} · «{{ssid}}»",
    /** Sync Now row subtext: partner name + the sync status / last-synced line. */
    statusWithPartner: "{{partner}} · {{status}}",
    /** Overflow (⋯) button + its sheet: home Wi-Fi and unpair. */
    options: "Параметры синхронизации",
    homeWifi: "Домашний Wi-Fi",
    homeWifiUnset: "Не задан · нажми, чтобы выбрать текущую сеть",
    whatSyncs: "Что синхронизируется",
    whatSyncsHint: "Этот телефон отправляет и принимает только отмеченное. Данные синхронизируются, когда они отмечены на обоих телефонах.",
    saveFailed: "Не удалось сохранить выбор. Попробуйте ещё раз.",
    cardInsightsNeedsDebts: "Нужно, чтобы были отмечены «Долги».",
    groups: {
      debts: "Долги",
      debtsSub: "Долги, платежи, план погашения",
      budget: "Бюджет",
      budgetSub: "Записи, лимиты, категории, бизнесы, люди",
      savings: "Цели накоплений",
      savingsSub: "Цели и их прогресс",
      netWorth: "Счета и чистые активы",
      netWorthSub: "Счета, ценные бумаги, история чистых активов",
      cardInsights: "Аналитика карт",
      cardInsightsSub: "Типы карт, история льгот, проценты, предложения. Привязки к банку остаются на каждом телефоне.",
    },
    /** Auto-sync pill on the Sync Now row (shown once a home Wi-Fi is set). */
    autoOn: "Авто вкл.",
    autoOff: "Авто выкл.",
    autoA11y: "Автосинхронизация в домашнем Wi-Fi",
    syncNow: "Синхронизировать",
    discovering: "Поиск партнёра...",
    connecting: "Подключение...",
    syncing: "Синхронизация данных...",
    lastSynced: "Последняя синхронизация {{when}}",
    neverSynced: "Ещё не синхронизировано",
    recentActivity: "Недавняя активность",
    activityRow: "{{when}} · {{received}} от {{partner}}",
    activitySent: " · отправлено {{count}}",
    unpair: "Отвязать",
    unpairConfirm: {
      title: "Отвязать устройство",
      message:
        "Синхронизация с партнёром будет отключена. Твои данные останутся на этом устройстве, но для синхронизации придётся связаться заново.",
    },
  },
  people: {
    manageA11y: "Управление людьми",
    people: "Люди 👤",
    peopleSubtext: "Члены семьи, кто сколько потратил и кто тебе должен",
  },
};
