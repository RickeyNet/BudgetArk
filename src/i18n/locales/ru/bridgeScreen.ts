/**
 * BudgetArk - Русские тексты: вкладка «Мостик» (экран)
 * File: src/i18n/locales/ru/bridgeScreen.ts
 *
 * Russian counterpart of en/bridgeScreen.ts. Informal "ты" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Asset-category labels are
 * display names; ids stay untouched.
 */

import type { LocalizedPlural } from "../types";
import type { bridgeScreen as en } from "../en/bridgeScreen";

export const bridgeScreen: LocalizedPlural<typeof en> = {
  header: {
    title: "Мостик",
    subtitle: "Чистые активы, счета и прогресс.",
  },
  accounts: {
    title: "Счета",
    add: "+ Добавить",
    empty: "Отслеживай здесь балансы текущих и сберегательных счетов, 401k, HSA и других счетов.",
    total: "Итого",
    across_one: "на {{count}} счёте",
    across_few: "на {{count}} счетах",
    across_many: "на {{count}} счетах",
    across_other: "на {{count}} счетах",
    plusEmergencyFund: " + Резервный фонд",
    changeLabel: "Изменение",
    changeChipA11y: "Показать изменение за {{period}}",
    periods: {
      "1D": "1 д.",
      "7D": "7 д.",
      "30D": "30 д.",
      "90D": "90 д.",
    },
    trackingHint: "Учёт начинается сегодня - рост/падение появится после следующего визита.",
    emergencyFund: "Резервный фонд",
    efFromAccounts_one: "С {{count}} сберегательного счёта",
    efFromAccounts_few: "С {{count}} сберегательных счетов",
    efFromAccounts_many: "С {{count}} сберегательных счетов",
    efFromAccounts_other: "С {{count}} сберегательных счетов",
    savingsGoal: "Цель накоплений",
    categories: {
      checking: "Текущий",
      savings: "Сберегательный",
      retirement: "401k / пенсия",
      hsa: "HSA",
      investment: "Инвестиции",
      other: "Другое",
    },
    edit: "Изменить",
    editA11y: "Изменить {{name}}",
    cash: "Деньги",
    noHoldings: "Бумаг пока нет - нажми «Изменить», чтобы добавить тикеры.",
    fund: "Фонд",
    shares_one: "{{count}} акция",
    shares_few: "{{count}} акции",
    shares_many: "{{count}} акций",
    shares_other: "{{count}} акции",
    units_one: "{{count}} единица",
    units_few: "{{count}} единицы",
    units_many: "{{count}} единиц",
    units_other: "{{count}} единицы",
    tracks: "Следует за {{symbol}}",
    manualValue: "Ручное значение",
    addHsaAccount: "+ Добавить счёт HSA",
    addBroker: "+ Добавить брокера",
  },
  holdingsNudge: {
    a11y: "Включи «Живые котировки», чтобы увидеть общие бумаги",
    title: "📈 Бумаги, которыми с тобой поделились",
    body_one:
      "{{count}} позиция синхронизирована от партнёра. Включи «Живые котировки», чтобы видеть их и учитывать их стоимость в чистых активах.",
    body_few:
      "{{count}} позиции синхронизированы от партнёра. Включи «Живые котировки», чтобы видеть их и учитывать их стоимость в чистых активах.",
    body_many:
      "{{count}} позиций синхронизировано от партнёра. Включи «Живые котировки», чтобы видеть их и учитывать их стоимость в чистых активах.",
    body_other:
      "{{count}} позиции синхронизировано от партнёра. Включи «Живые котировки», чтобы видеть их и учитывать их стоимость в чистых активах.",
    cta: "Включить «Живые котировки» ›",
  },
  prices: {
    asOf: "Цены на {{date}}",
    notFetched: "Цены ещё не загружены",
    updateA11y: "Обновить цены сейчас",
    updating: "Обновление...",
    update: "Обновить цены",
    updateNew: "Загрузить новые тикеры",
    notices: {
      unavailable:
        "Сейчас не удалось обновить цены. Проверь соединение и попробуй через несколько минут.",
      rateLimited: "Цены сегодня уже обновлялись.",
      newLater: "Цены для новых тикеров пока недоступны. Они войдут в следующее ежедневное обновление.",
      unpriced:
        "Цена не найдена: {{symbols}}. Проверь тикер и тип: «Акция/ETF» или «Крипта».",
      partial_one:
        "Большинство цен обновлено - ещё загружается {{count}} тикер. Нажми снова через несколько минут.",
      partial_few:
        "Большинство цен обновлено - ещё загружаются {{count}} тикера. Нажми снова через несколько минут.",
      partial_many:
        "Большинство цен обновлено - ещё загружается {{count}} тикеров. Нажми снова через несколько минут.",
      partial_other:
        "Большинство цен обновлено - ещё загружается {{count}} тикера. Нажми снова через несколько минут.",
      partialUnknown: "Большинство цен обновлено - нажми снова через несколько минут, чтобы закончить.",
    },
  },
  plans: {
    title: "Планы покупок",
    planA11y: "Спланировать новую покупку на вкладке «Карты»",
    add: "+ План",
    hint: "Нажми на план, чтобы добавить отложенные деньги.",
    empty:
      "Копишь на что-то? Нажми «+ План», чтобы создать накопление на вкладке «Карты» - оно будет отслеживаться здесь и учитываться в чистых активах.",
  },
  shipsLog: {
    a11y: "Открыть достижения «Судовой журнал»",
    title: "Судовой журнал",
    earned: "{{count}}/{{total}} получено",
  },
  assetModal: {
    editTitle: "Изменить счёт",
    addTitle: "Добавить счёт",
    subHsa: "Отслеживай денежный остаток HSA и акции или ETF на нём.",
    subHoldings: "Добавь брокера и акции или ETF на счёте. Его стоимость считается по бумагам.",
    subBalance: "Отслеживай баланс, который попадёт в историю чистых активов.",
    namePlaceholderBroker: "Название брокера (напр. Fidelity)",
    namePlaceholderHsa: "Провайдер HSA (напр. Fidelity)",
    namePlaceholder: "Название счёта",
    balancePlaceholderHsa: "Денежный остаток",
    balancePlaceholder: "Баланс",
    apyPlaceholder: "Годовая доходность % (необязательно) - напр. 4,5",
    apyA11y: "Годовая процентная доходность",
    efToggleA11y: "Этот счёт - мой резервный фонд",
    efToggleLabel: "🛡️ Резервный фонд",
    efToggleHint:
      "Считать этот баланс резервным фондом. Если счета назначены, фонд равен их общему балансу (синхронизация с банком держит его актуальным) вместо ручных взносов.",
    tickerHint:
      "Добавляй акции/ETF по тикеру (AAPL). Для криптовалюты, например XRP, сначала выбери «Крипта», чтобы использовалась её собственная цена. Для фонда 401k без тикера (напр. Spartan 500 Index Pool) используй «Добавить фонд 401k». Символы отправляются сервису котировок только при нажатии «Обновить цены» - сначала добавь все, потом запроси цены один раз.",
    fundNamePlaceholder: "Название фонда (напр. Spartan 500 Index Pool)",
    removeFund: "Удалить фонд",
    proxyPlaceholder: "Индекс для отслеживания (необязательно, напр. VOO)",
    valuePlaceholder: "Текущая стоимость",
    fundHintProxy: "Между обновлениями следует за {{symbol}} - вводи значение из каждой выписки, чтобы сверить.",
    fundHintManual: "Без индекса - хранит введённое значение, пока ты его не изменишь.",
    typeStock: "Акция/ETF",
    typeCrypto: "Крипта",
    tickerPlaceholder: "напр. AAPL",
    cryptoPlaceholder: "напр. XRP",
    cryptoHint: "Цена по паре {{symbol}}, показана в твоей валюте.",
    sharesPlaceholder: "Акции",
    unitsPlaceholder: "Единицы",
    costPlaceholder: "Цена покупки",
    removeTicker: "Удалить тикер",
    addTicker: "+ Добавить тикер",
    addFund: "+ Добавить фонд 401k",
    deleteLink: "Удалить этот счёт",
    /** Shown when Save is refused or fails - one message per field that is wrong. */
    errors: {
      summary: "Исправьте указанные выше ошибки и сохраните. Чтобы убрать позицию, нажмите её ✕.",
      saveFailed: "Не удалось сохранить счёт. Проверьте данные и попробуйте снова.",
      name: "Укажите название счёта.",
      balance: "Введите баланс не меньше 0.",
      apy: "Введите ставку в процентах или оставьте поле пустым.",
      symbol: "Введите тикер, например AAPL.",
      cryptoSymbol: "Введите криптовалюту, например XRP, или пару в USD, EUR, GBP, CAD, JPY или SEK, например ETH/EUR.",
      shares: "Введите количество акций (больше 0).",
      units: "Введите количество единиц (больше 0).",
      costBasis: "Стоимость должна быть числом или оставаться пустой.",
      fundName: "Укажите название фонда.",
      fundValue: "Введите текущую стоимость фонда.",
      proxy: "Индекс должен быть тикером, например VOO, или оставаться пустым.",
    },
    /** Confirm shown before an account delete - it also drops holdings and syncs. */
    deleteConfirm: {
      title: "Удалить счёт?",
      message: "«{{name}}» будет удалён из вашего капитала.",
      holdingsNote_one: "Также будет удалена {{count}} позиция этого счёта.",
      holdingsNote_few: "Также будут удалены {{count}} позиции этого счёта.",
      holdingsNote_many: "Также будут удалены {{count}} позиций этого счёта.",
      holdingsNote_other: "Также будут удалены {{count}} позиции этого счёта.",
      syncNote: "Если вы синхронизируетесь с партнёром, счёт будет удалён и на его устройстве.",
    },
    /** Undo snackbar shown after an account delete. */
    undoDeleted: "Удалено «{{name}}»",
    deleteFailed: {
      title: "Не удалось удалить счёт",
      message: "При сохранении произошла ошибка. Попробуйте ещё раз.",
    },
    restoreFailed: {
      title: "Не удалось восстановить счёт",
      message: "При сохранении произошла ошибка. Попробуйте ещё раз или добавьте счёт заново.",
    },
  },
  efModal: {
    title: "Резервный фонд",
    currentBalance: "Текущий баланс: {{amount}}",
    amountPlaceholder: "Сумма пополнения (или отрицательная для снятия)",
    hint: "Введи положительное число, чтобы пополнить, или отрицательное, чтобы снять.",
    invalidAmount: "Введи сумму, отличную от нуля, например 50 или -50.",
    editTarget: "Изменить цель в «Построй свой Ковчег»",
    entryAdded: "Внесено в резервный фонд",
    entryWithdrawn: "Снято из резервного фонда",
  },
  disclosure: {
    notNow: "Не сейчас",
    enable: "Включить",
  },
};
