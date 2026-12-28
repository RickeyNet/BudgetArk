/**
 * BudgetArk - Українські тексти: спільні модальні вікна (engage)
 * File: src/i18n/locales/uk/modalsEngage.ts
 *
 * Ukrainian counterpart of en/modalsEngage.ts. Informal "ти" throughout;
 * see src/i18n/GLOSSARY.md for the fixed vocabulary. Plurals: one / few /
 * many / other.
 */

import type { LocalizedPlural } from "../types";
import type { modalsEngage as en } from "../en/modalsEngage";

export const modalsEngage: LocalizedPlural<typeof en> = {
  tipJar: {
    title: "Пригостити кавою",
    intro:
      "Якщо BudgetArk тобі допоміг, можеш залишити невеликі разові чайові. Це цілком необов'язково і нічого не відкриває - усі функції залишаються безкоштовними для всіх.",
    tiers: {
      small: "Невеликі чайові",
      medium: "Середні чайові",
      large: "Щедрі чайові",
    },
    store: {
      ios: "App Store",
      android: "Google Play",
    },
    contacting: "Зв'язок із {{store}}...",
    unavailable: "Чайові зараз недоступні. Спробуй пізніше.",
    pendingApproval: "Твої чайові очікують підтвердження від {{store}}. Дякуємо!",
    purchaseFailed: "Покупку не вдалося завершити.",
    privacy:
      "Чайові повністю обробляє {{store}}. BudgetArk ніколи не бачить, не збирає і не зберігає платіжні дані.",
    /** Desktop sheet (TipJarModal.web.tsx): outside payment pages, no store. */
    desktop: {
      openService: "Відкрити {{service}} у браузері",
      openFailed: "Не вдалося відкрити браузер. Спробуй ще раз.",
      privacy:
        "Відкриється у твоєму браузері. BudgetArk ніколи не бачить, не збирає й не зберігає платіжні дані.",
    },
    thanks: {
      title: "Дякуємо!",
      body: "Твої чайові допомагають BudgetArk триматися на плаву. У застосунку нічого не змінилося - він і так був повністю твоїм.",
      logged:
        "🎁 Додано до бюджету в категорію «Пожертви». Там це можна змінити або видалити, як будь-який інший запис.",
      logPrompt:
        "Урахувати ці чайові в бюджеті? Їх буде додано як витрату {{price}} сьогоднішнім числом у категорію «Пожертви».",
      logButton: "Додати до бюджету · Пожертви 🎁",
      logFailed:
        "Не вдалося зберегти запис. Спробуй ще раз або додай його пізніше на вкладці «Бюджет».",
      noThanks: "Ні, дякую",
    },
  },
  reminders: {
    title: "Нагадування про записи",
    intro:
      "М'які підказки, які тримають бюджет чесним: нагадування, коли ти давно нічого не записував, нагадування на початку місяця - спланувати його заздалегідь, і за бажання нагадування перед терміном рахунку чи платежу.",
    enable: {
      label: "Увімкнути нагадування",
      on: "Заплановано на цьому пристрої за твоєю активністю",
      off: "Нагадування не заплановано",
    },
    permission: {
      title: "Сповіщення вимкнено",
      body: "Щоб надсилати нагадування, BudgetArk потрібен дозвіл на сповіщення. Увімкнути його можна в налаштуваннях телефона.",
      notNow: "Не зараз",
      openSettings: "Відкрити налаштування",
    },
    sections: {
      remindAbout: "НАГАДУВАТИ ПРО",
      afterQuietFor: "ЯКЩО НЕМАЄ ЗАПИСІВ",
      timeOfDay: "ЧАС ДНЯ",
      payments: "МАЙБУТНІ ПЛАТЕЖІ",
      paymentLead: "НАГАДАТИ",
    },
    checkIns: {
      label: "Запис витрат",
      description:
        "Коли ти давно нічого не записував - новий запис скидає таймер",
    },
    monthStart: {
      label: "Планування на початку місяця",
      description: "1-го числа: постав цілі на місяць і підбий підсумки минулого",
    },
    cadence: {
      "1": "Щодня",
      "3": "Кожні 3 дні",
      "7": "Щотижня",
    },
    hour: {
      "9": "Зранку",
      "13": "Удень",
      "19": "Увечері",
    },
    /** Payment reminders: one switch per kind, all off until chosen. */
    billsDue: {
      label: "Рахунки",
      description: "Регулярні рахунки, які ще не сплачено",
    },
    cardPayments: {
      label: "Платежі за кредитними картками",
      description:
        "Картки з боргом і вказаним днем платежу - доки ти не запишеш платіж",
    },
    loanPayments: {
      label: "Платежі за кредитами",
      description:
        "Споживчі кредити, автокредити та іпотека з указаним днем платежу - доки ти не запишеш платіж",
    },
    cardFees: {
      label: "Річна плата за картками",
      description:
        "За 45 і 14 днів до продовження картки з розділу «Аналітика карток» - щоб вирішити, чи залишати її",
    },
    /** Keyed by PaymentLeadDays. */
    paymentLead: {
      "0": "У день платежу",
      "1": "За 1 день",
      "3": "За 3 дні",
    },
    privacy:
      "Нагадування плануються лише на цьому пристрої і ніколи не показують сум, назв чи даних рахунків. Нічого нікуди не надсилається - у BudgetArk немає сервера.",
  },
  spotlight: {
    newIn: "НОВЕ В {{version}}",
    fullReleaseNotes: "Повний список змін",
    fullReleaseNotesA11y: "Відкрити повний список змін",
    skipA11y: "Пропустити огляд оновлення",
    nextA11y: "Наступна функція",
    browseGuide: "Переглянути всі функції в довіднику",
    browseGuideA11y: "Відкрити довідник функцій",
    feedbackPrompt: "Пам'ятай: якщо знайдеш помилку або матимеш ідею функції, напиши через «Надіслати відгук» у профілі.",
  },
  /** Feature guide sheet (FeatureGuideModal): the browsable, searchable directory of every feature. */
  featureGuide: {
    title: "Довідник функцій",
    /** Link row above the search: replays this version's debut carousel. */
    replaySpotlight: "Огляд оновлення",
    replaySpotlightHint: "Переглянути ще раз, що нового в цій версії BudgetArk",
    replaySpotlightA11y: "Повторити огляд оновлення",
    /** Group title for the coachmark tour steps listed under the features. */
    toursTitle: "Огляд за вкладками",
    /** Footer button: rerun the first-launch flow. */
    redoOnboarding: "Пройти знайомство знову",
    intro:
      "Усе, що вміє BudgetArk, за вкладками. Натисни функцію, щоб побачити, де вона є і як нею користуватися.",
    searchPlaceholder: "Пошук - спробуй «чек» або «зарплата»",
    clearSearchA11y: "Очистити пошук",
    noMatches: {
      title: "Нічого не знайдено",
      body: "Спробуй інше слово - наприклад «банк», «рахунок», «ціль» або назву вкладки.",
    },
    howTo: "Як користуватися",
    newIn: "Нове в {{version}}",
    expandA11y: "Показати, як користуватися: {{title}}",
    collapseA11y: "Сховати кроки: {{title}}",
    areas: {
      debts: "Борги",
      budget: "Бюджет",
      bridge: "Місток",
      charts: "Карти",
      profile: "Профіль",
    },
  },
  unlock: {
    kicker: "ЗНАЧОК ОТРИМАНО",
    moreToCelebrate_one: "+ще {{count}} досягнення",
    moreToCelebrate_few: "+ще {{count}} досягнення",
    moreToCelebrate_many: "+ще {{count}} досягнень",
    moreToCelebrate_other: "+ще {{count}} досягнення",
    nextBadge: "Наступний значок",
    keepGoing: "Продовжити",
  },
  newBadge: "НОВЕ",
  updateReady: {
    title: "Оновлення готове",
    defaultMessage: "Нове оновлення готове до встановлення.",
    moreInReleaseNotes: "+ще {{n}} у розділі «Що нового»",
    seeFullNotes: "Усі зміни докладно",
    onWebsite: "Сайт",
    onGitHub: "GitHub",
    seeFullNotesHint: "Відкриється у браузері. Після встановлення також у розділі «Профіль» → «Що нового».",
    published: "Опубліковано {{when}}",
    later: "Пізніше",
    installNow: "Встановити зараз",
  },
  whatsNew: {
    title: "Нове у v{{version}}",
    more: "+ще {{n}}",
    seeWhatsNew: "Переглянути, що нового",
    maybeLater: "Може, пізніше",
  },
};
