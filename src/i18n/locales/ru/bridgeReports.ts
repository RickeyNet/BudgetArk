/**
 * BudgetArk - Русские тексты: вкладка «Мостик» (отчёты)
 * File: src/i18n/locales/ru/bridgeReports.ts
 *
 * Russian counterpart of en/bridgeReports.ts. Informal "ты" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { LocalizedPlural } from "../types";
import type { bridgeReports as en } from "../en/bridgeReports";

export const bridgeReports: LocalizedPlural<typeof en> = {
  annual: {
    title: "Годовой отчёт",
    empty: {
      title: "За {{year}} ничего не записано",
      body: "Добавляй записи бюджета, платежи по долгам или счета - и отчёт за {{year}} заполнится сам.",
    },
    tiles: {
      debtPaid: "Выплачено долгов",
      payments_one: "{{count}} платёж",
      payments_few: "{{count}} платежа",
      payments_many: "{{count}} платежей",
      payments_other: "{{count}} платежа",
      setAside: "Отложено",
      setAsideHint: "Сбережения · Пенсия · Инвестиции",
      netWorthChange: "Изменение чистых активов",
      notEnoughHistory: "Недостаточно истории",
      startVsEnd: "Начало и конец года",
      savingsRate: "Норма сбережений",
      savingsRateHint: "Доход, который остался, а не потрачен",
    },
    cashFlow: {
      title: "Денежный поток",
      income: "Доходы",
      expenses: "Расходы",
      netSaved: "Чистые сбережения",
    },
    underBudget: {
      title: "Месяцев в рамках бюджета",
      hint: "Месяцы, в которых каждая категория с лимитом уложилась в него. Лимиты хранятся за полный год, так что текущий год учтён целиком; у прошлых лет лимиты могли устареть.",
    },
    topCategories: "Главные категории расходов",
    trend: "Расходы по месяцам",
    categories: {
      showAll: "Показать все категории ({{count}})",
      showTop: "Показать только топ-5",
      rowMeta: "{{share}}% расходов · {{average}}/мес.",
      hint: "Нажми на категорию, чтобы увидеть, из чего она состоит.",
      openA11y: "Показать состав категории {{category}}",
    },
    detail: {
      recurring: "Регулярные",
      oneOff: "Разовые",
      groupsTitle: "На что ушло",
      groupsHint: "Записи сгруппированы по названию. Нажми на группу, чтобы увидеть все её записи.",
      noDescription: "Без описания",
      groupMeta: "{{count}}× · {{share}}%",
      openGroupA11y: "Показать записи: {{name}}, {{amount}}",
      entriesHint: "Нажми на запись, чтобы изменить её на вкладке «Бюджет».",
      refund: "Возврат",
      openEntryA11y: "Изменить: {{name}}, {{amount}}",
      empty: "За {{year}} год в этой категории ничего не учтено.",
      vsMore: "на {{amount}} больше, чем в {{year}}",
      vsLess: "на {{amount}} меньше, чем в {{year}}",
      vsSame: "Как в {{year}}",
      vsNew: "В {{year}} здесь ничего не было",
      vsSameMonths: "Сравнение с теми же месяцами {{year}} года.",
      monthHint: "Нажми на месяц, чтобы рассмотреть его отдельно.",
      monthFocused: "Показан только месяц: {{month}}. Нажми на него ещё раз, чтобы вернуть весь год.",
      monthA11y: "{{month}}, {{amount}}",
      emptyMonth: "За этот месяц ({{month}}) здесь нет расходов.",
    },
    share: {
      button: "Поделиться сводкой",
      a11y: "Поделиться годовой сводкой",
      note: "Передаются только итоги и проценты - без названий и деталей.",
    },
  },
  history: {
    title: "Чистые активы",
    subtext: "Активы {{assets}} · Долги {{debt}}",
    ranges: {
      "7D": "7 дн.",
      "30D": "30 дн.",
      ALL: "Все",
    },
    change: "Изменение",
    sinceStart: "С начала",
    rangeChange: "Изменение за {{range}}",
    empty: "Учёт начнётся после первого снимка.",
    footer: "Ежедневные снимки. История начинается сейчас. Проведи пальцем по линии, чтобы увидеть значение за день.",
    chartA11y: "График чистых активов. Проведи по нему, чтобы узнать чистые активы за день.",
    moved: {
      title: "Что повлияло",
      market: "Движение рынка",
      debtDown: "Погашено долгов",
      debtUp: "Новые долги",
      added: "Накоплено или внесено",
      withdrawn: "Потрачено или снято",
      marketNote: "Движение рынка — это изменение цен активов, которые отслеживаются по тикеру. Всё остальное, что изменило твои счета, считается накопленным или снятым.",
      marketSince: "Цены впервые записаны {{date}}, поэтому движение рынка считается с этого дня. Более ранние изменения цен входят в строку накопленного или снятого.",
      marketPending: "Движение рынка появится отдельной строкой, когда цены будут записаны за два разных дня.",
    },
  },
  cashFlowChart: {
    title: "Денежный поток по месяцам",
    subtitle: "Доходы и расходы",
    legendIn: "Приход",
    legendOut: "Расход",
    scrub: "{{label}} · Приход {{income}} · Расход {{expense}} · Итог {{net}}",
    chartA11y: "График денежного потока. Проведи по нему, чтобы узнать доходы, расходы и итог за месяц.",
    empty: "Добавь несколько месяцев доходов и расходов, чтобы увидеть денежный поток.",
  },
  trackingStrip: {
    eyebrow: "ЭТОТ МЕСЯЦ",
    budgetLink: "Бюджет ›",
    openBudgetA11y: "Открыть вкладку «Бюджет»",
    spentOfLimits: "Потрачено {{spent}} из лимитов {{limits}}",
    spentThisMonth: "Потрачено {{spent}} в этом месяце",
    empty: "Пока ничего не записано. Добавь первую покупку или зарплату, и она появится здесь.",
    openEntryA11y: "Открыть {{label}}, {{amount}}",
    addEntry: "+ Добавить запись",
    addEntryA11y: "Добавить запись бюджета",
  },
};
