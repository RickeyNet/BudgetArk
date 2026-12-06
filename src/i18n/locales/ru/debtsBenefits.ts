/**
 * BudgetArk - Русские тексты: вкладка «Долги» (бонусы карт)
 * File: src/i18n/locales/ru/debtsBenefits.ts
 *
 * Russian counterpart of en/debtsBenefits.ts. Informal "ты" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Card and benefit names
 * arrive as English product names from data/cardBenefitsCatalog.ts.
 */

import type { LocalizedPlural } from "../types";
import type { debtsBenefits as en } from "../en/debtsBenefits";

export const debtsBenefits: LocalizedPlural<typeof en> = {
  tile: {
    eyebrow: "БОНУСЫ КАРТ",
    emptyTitle: "Окупаются ли твои карты?",
    emptyBody: "Посмотри, какие кредиты дают твои премиальные карты и какие из них ты ещё не использовал.",
    leftNow: "{{amount}} кредитов можно использовать",
    allUsed: "Все текущие кредиты использованы",
    tracked: "Карт отслеживается: {{count}}",
    openA11y: "Открыть бонусы карт",
  },
  title: "Бонусы карт",
  subtitle: "Условия проверены: {{date}}",
  insights: {
    title: "Что сделать сейчас",
    none: "Сейчас ничего не требует внимания.",
    missedSpend: "Ты купил то, что покрывает «{{benefit}}» карты {{card}}, но кредит не поступил. Плати этой картой, чтобы вернуть {{amount}}.",
    missedSpendEnroll: "Ты купил то, что покрывает «{{benefit}}» карты {{card}}, но кредит не поступил. Проверь, что бонус включён в приложении карты, и плати этой картой, чтобы вернуть {{amount}}.",
    expiring: "{{amount}} по «{{benefit}}» карты {{card}} сгорит через {{days}} дн.",
    expiringToday: "{{amount}} по «{{benefit}}» карты {{card}} сгорит сегодня.",
    streak: "«{{benefit}}» карты {{card}} не использован {{count}} раз подряд. Это {{amount}}, которые ты не получил.",
    renewal: "Плата {{fee}} за карту {{card}} спишется примерно через {{days}} дн. За этот год карта вернула тебе {{captured}}.",
    covered: "Карта {{card}} окупилась: {{captured}} возвращено при плате {{fee}}.",
  },
  card: {
    earned: "Возвращено {{captured}} при плате {{fee}}",
    earnedNoFee: "Возвращено {{captured}} за этот год",
    offer: "{{available}} доступно за этот год",
    missed: "{{amount}} упущено",
    linked: "Кредиты определяются при синхронизации с банком.",
    unlinked: "Не привязана к банковскому счёту. Нажми на бонус, когда используешь его.",
    renewsIn: "Годовая плата списывается в месяце: {{month}} · через {{days}} дн.",
    renewalUnknown: "Указать месяц списания годовой платы",
    renewalHint: "В каком месяце списывается годовая плата?",
    remove: "Не отслеживать эту карту",
    removeTitle: "Не отслеживать {{card}}?",
    removeBody: "История её бонусов на этом устройстве будет удалена.",
    removeConfirm: "Не отслеживать",
  },
  benefit: {
    left: "Осталось {{amount}} · {{days}} дн.",
    leftToday: "Осталось {{amount}} · до конца дня",
    used: "Использовано",
    usedOf: "{{used}} из {{amount}}",
    manualHint: "Не видно в выписке. Нажми, когда используешь.",
    enroll: "Нужно включить в приложении карты.",
    cadence: {
      monthly: "Ежемесячно",
      quarterly: "Раз в квартал",
      semiannual: "Дважды в год",
      annual: "Раз в год",
    },
    markA11y: "Отметить «{{benefit}}» как использованный",
    unmarkA11y: "Снять отметку об использовании с «{{benefit}}»",
  },
  add: {
    title: "Добавить карту",
    hint: "Карта на подключённом банковском счёте добавляется сама, когда её название распознано. Любую другую карту добавь здесь.",
    fee: "{{fee}} в год",
    whichAccount: "Какой счёт — это твоя {{card}}?",
    noAccount: "Ни один из них",
  },
  footer: "Условия в последний раз проверялись: {{date}}. Банки часто их меняют, поэтому уточняй детали на странице своей карты. Определяются только кредиты, которые видны в выписке. Кредиты внутри приложений и прочие привилегии отмечаются вручную.",
};
