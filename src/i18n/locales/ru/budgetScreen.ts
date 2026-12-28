/**
 * BudgetArk - Русские тексты: вкладка «Бюджет» (screen)
 * File: src/i18n/locales/ru/budgetScreen.ts
 *
 * Russian counterpart of en/budgetScreen.ts. Informal "ты" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Four plural forms
 * (one / few / many / other) per English `_one` key.
 */

import type { LocalizedPlural } from "../types";
import type { budgetScreen as en } from "../en/budgetScreen";

export const budgetScreen: LocalizedPlural<typeof en> = {
  header: {
    title: "Бюджет",
    subtitle: "Учитывай доходы, расходы и лимиты по категориям.",
    billCalendarA11y: "Календарь счетов",
    searchA11y: "Поиск по долгам, платежам и записям бюджета",
    inboxA11y: "Входящие на проверку, ожидает: {{count}}",
  },
  monthNav: {
    previousA11y: "Предыдущий месяц",
    nextA11y: "Следующий месяц",
  },
  insights: {
    title: "Аналитика",
    hint: "Тренды, изменения, серии и итоги года",
  },
  summary: {
    income: "Доход",
    spent: "Потрачено",
    net: "Итого",
    plannedMinimums: "Включая {{amount}} плановых минимальных платежей с вкладки «Долги»",
    retirement: "Плюс {{amount}} в 401(k) в этом месяце (не считается доходом)",
    taxSetAside: "Отложи {{amount}} из дохода 1099 за этот месяц на налоги",
    paychecksIn: "{{received}} из {{expected}} выплат получено · оценка на остаток",
    paychecksAllIn_one: "{{count}} выплата получена",
    paychecksAllIn_few: "{{count}} выплаты получено",
    paychecksAllIn_many: "{{count}} выплат получено",
    paychecksAllIn_other: "{{count}} выплаты получено",
    monthlyEstimate: "Оценка на месяц · нажмите, чтобы изменить",
    businessProfit: "прибыль",
    businessLoss: "убыток {{amount}} · не учитывается",
    businessAddIncome: "+ Доход",
    businessAddExpense: "+ Расход",
    businessRentOwed: "Арендаторы должны {{amount}}",
    deletedPerson: "(удалённый человек)",
  },
  selection: {
    cancelA11y: "Отменить выбор",
    selected_one: "Выбрано: {{count}}",
    selected_few: "Выбрано: {{count}}",
    selected_many: "Выбрано: {{count}}",
    selected_other: "Выбрано: {{count}}",
    recategorize: "Сменить категорию",
    recategorizeA11y: "Сменить категорию выбранных записей",
    deleteA11y: "Удалить выбранные записи",
    moveTitle_one: "Переместить {{count}} запись в…",
    moveTitle_few: "Переместить {{count}} записи в…",
    moveTitle_many: "Переместить {{count}} записей в…",
    moveTitle_other: "Переместить {{count}} записи в…",
  },
  bucket: {
    title: "Изменить корзину",
    currently: " - сейчас {{bucket}}",
    useDefault: "По умолчанию ({{bucket}})",
  },
  limit: {
    title: "Месячный лимит",
    placeholder: "0,00",
    hint: "Оставь пустым, чтобы убрать лимит.",
  },
  /** Linking a repeating entry that has already saved for some months. */
  linkPast: {
    title: "Уже есть в балансе?",
    body: "По этой записи уже накоплено {{amount}}. Эти деньги уже входят в баланс счёта «{{account}}»?",
    included: "Да, входят",
    add: "Нет, добавить",
  },
  /** Changing or deleting a repeating Savings entry with past months. */
  keepSavings: {
    title: "Сохранить прошлые накопления?",
    editBody:
      "Эта запись повторяется, и за прошлые месяцы накоплено {{amount}}. Оставить их как есть и применить изменение с этого момента или изменить все месяцы?",
    deleteBody:
      "С повторяющимися записями накоплено {{amount}}. Оставить эти деньги и только прекратить повтор или удалить все месяцы?",
    linkedEditBody:
      "Эта запись внесла {{amount}} на счёт «{{account}}». Оставить эти деньги в балансе и применить изменение с этого момента или изменить все месяцы и вычесть их из баланса?",
    linkedDeleteBody:
      "С повторяющимися записями, привязанными к счёту, накоплено {{amount}}. Оставить эти деньги в балансе и только прекратить повтор или удалить все месяцы и вычесть их из баланса?",
    keep: "Оставить накопления",
    editAll: "Изменить все месяцы",
    deleteAll: "Удалить все месяцы",
  },
  undo: {
    edited: "Изменено: «{{label}}»",
    deleted: "Удалено: «{{label}}»",
    deletedEntry: "Запись удалена",
    deletedCount_one: "Удалена {{count}} запись",
    deletedCount_few: "Удалено {{count}} записи",
    deletedCount_many: "Удалено {{count}} записей",
    deletedCount_other: "Удалено {{count}} записи",
    moved_one: "{{count}} запись перемещена в {{category}}",
    moved_few: "{{count}} записи перемещены в {{category}}",
    moved_many: "{{count}} записей перемещено в {{category}}",
    moved_other: "{{count}} записи перемещено в {{category}}",
  },
};
