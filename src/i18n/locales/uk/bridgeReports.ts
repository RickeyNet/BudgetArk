/**
 * BudgetArk - Українські тексти: вкладка «Місток» (звіти)
 * File: src/i18n/locales/uk/bridgeReports.ts
 *
 * Ukrainian counterpart of en/bridgeReports.ts. Informal "ти" throughout;
 * see src/i18n/GLOSSARY.md for the fixed vocabulary.
 */

import type { LocalizedPlural } from "../types";
import type { bridgeReports as en } from "../en/bridgeReports";

export const bridgeReports: LocalizedPlural<typeof en> = {
  annual: {
    title: "Річний звіт",
    empty: {
      title: "За {{year}} нічого не записано",
      body: "Додавай записи бюджету, платежі за боргами або рахунки - і звіт за {{year}} заповниться сам.",
    },
    tiles: {
      debtPaid: "Виплачено боргів",
      payments_one: "{{count}} платіж",
      payments_few: "{{count}} платежі",
      payments_many: "{{count}} платежів",
      payments_other: "{{count}} платежу",
      setAside: "Відкладено",
      setAsideHint: "Заощадження · Пенсія · Інвестиції",
      netWorthChange: "Зміна чистих активів",
      notEnoughHistory: "Недостатньо історії",
      startVsEnd: "Початок і кінець року",
      savingsRate: "Норма заощаджень",
      savingsRateHint: "Дохід, який залишився, а не витрачено",
    },
    cashFlow: {
      title: "Грошовий потік",
      income: "Доходи",
      expenses: "Витрати",
      netSaved: "Чисті заощадження",
    },
    underBudget: {
      title: "Місяців у межах бюджету",
      hint: "Місяці, у яких кожна категорія з лімітом вклалася в нього. Ліміти зберігаються за повний рік, тож поточний рік враховано повністю; у минулих років ліміти могли застаріти.",
    },
    topCategories: "Головні категорії витрат",
    trend: "Витрати за місяцями",
    categories: {
      showAll: "Показати всі категорії ({{count}})",
      showTop: "Показати лише топ-5",
      rowMeta: "{{share}}% витрат · {{average}}/міс.",
      hint: "Натисни на категорію, щоб побачити, з чого вона складається.",
      openA11y: "Показати склад категорії {{category}}",
    },
    detail: {
      recurring: "Регулярні",
      oneOff: "Разові",
      groupsTitle: "На що пішло",
      groupsHint: "Записи згруповано за назвою. Натисни на групу, щоб побачити всі її записи.",
      noDescription: "Без опису",
      groupMeta: "{{count}}× · {{share}}%",
      openGroupA11y: "Показати записи: {{name}}, {{amount}}",
      entriesHint: "Натисни на запис, щоб змінити його на вкладці «Бюджет».",
      refund: "Повернення",
      openEntryA11y: "Змінити: {{name}}, {{amount}}",
      empty: "За {{year}} рік у цій категорії нічого не враховано.",
      vsMore: "на {{amount}} більше, ніж у {{year}}",
      vsLess: "на {{amount}} менше, ніж у {{year}}",
      vsSame: "Як у {{year}}",
      vsNew: "У {{year}} тут нічого не було",
      vsSameMonths: "Порівняння з тими самими місяцями {{year}} року.",
      monthHint: "Натисни на місяць, щоб розглянути його окремо.",
      monthFocused: "Показано лише місяць: {{month}}. Натисни на нього ще раз, щоб повернути весь рік.",
      monthA11y: "{{month}}, {{amount}}",
      emptyMonth: "За цей місяць ({{month}}) тут немає витрат.",
    },
    share: {
      button: "Поділитися підсумком",
      a11y: "Поділитися річним підсумком",
      note: "Передаються лише підсумки та відсотки - без назв і деталей.",
    },
  },
  history: {
    title: "Чисті активи",
    subtext: "Активи {{assets}} · Борги {{debt}}",
    ranges: {
      "7D": "7 дн.",
      "30D": "30 дн.",
      ALL: "Усі",
    },
    change: "Зміна",
    sinceStart: "Від початку",
    rangeChange: "Зміна за {{range}}",
    empty: "Облік почнеться після першого знімка.",
    footer: "Щоденні знімки. Історія починається зараз. Проведи пальцем по лінії, щоб побачити значення за день.",
    chartA11y: "Графік чистих активів. Проведи по ньому, щоб дізнатися чисті активи за день.",
    moved: {
      title: "Що вплинуло",
      market: "Рух ринку",
      debtDown: "Погашено боргів",
      debtUp: "Нові борги",
      added: "Заощаджено або внесено",
      withdrawn: "Витрачено або знято",
      marketNote: "Рух ринку — це зміна цін активів, які відстежуються за тикером. Усе інше, що змінило твої рахунки, вважається заощадженим або знятим.",
      marketSince: "Ціни вперше записано {{date}}, тому рух ринку рахується з цього дня. Раніші зміни цін входять до рядка заощадженого або знятого.",
      marketPending: "Рух ринку з’явиться окремим рядком, коли ціни буде записано за два різні дні.",
    },
  },
  cashFlowChart: {
    title: "Грошовий потік за місяцями",
    subtitle: "Доходи та витрати",
    legendIn: "Надходження",
    legendOut: "Витрати",
    scrub: "{{label}} · Надходження {{income}} · Витрати {{expense}} · Підсумок {{net}}",
    chartA11y: "Графік грошового потоку. Проведи по ньому, щоб дізнатися доходи, витрати й підсумок за місяць.",
    empty: "Додай кілька місяців доходів і витрат, щоб побачити грошовий потік.",
  },
  trackingStrip: {
    eyebrow: "ЦЬОГО МІСЯЦЯ",
    budgetLink: "Бюджет ›",
    openBudgetA11y: "Відкрити вкладку «Бюджет»",
    spentOfLimits: "Витрачено {{spent}} із лімітів {{limits}}",
    spentThisMonth: "Витрачено {{spent}} цього місяця",
    empty: "Поки нічого не записано. Додай першу покупку або зарплату, і вона з'явиться тут.",
    openEntryA11y: "Відкрити {{label}}, {{amount}}",
    addEntry: "+ Додати запис",
    addEntryA11y: "Додати запис бюджету",
  },
};
