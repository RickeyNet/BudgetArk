/**
 * BudgetArk - Русские тексты: общие модальные окна (engage)
 * File: src/i18n/locales/ru/modalsEngage.ts
 *
 * Russian counterpart of en/modalsEngage.ts. Informal "ты" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Plurals: one / few /
 * many / other.
 */

import type { LocalizedPlural } from "../types";
import type { modalsEngage as en } from "../en/modalsEngage";

export const modalsEngage: LocalizedPlural<typeof en> = {
  tipJar: {
    title: "Угостить кофе",
    intro:
      "Если BudgetArk тебе помог, можешь оставить небольшие разовые чаевые. Это полностью необязательно и ничего не открывает - все функции остаются бесплатными для всех.",
    tiers: {
      small: "Небольшие чаевые",
      medium: "Средние чаевые",
      large: "Щедрые чаевые",
    },
    store: {
      ios: "App Store",
      android: "Google Play",
    },
    contacting: "Связь с {{store}}...",
    unavailable: "Чаевые сейчас недоступны. Попробуй позже.",
    pendingApproval: "Твои чаевые ожидают подтверждения от {{store}}. Спасибо!",
    purchaseFailed: "Покупку не удалось завершить.",
    privacy:
      "Чаевые полностью обрабатывает {{store}}. BudgetArk никогда не видит, не собирает и не хранит платёжные данные.",
    /** Desktop sheet (TipJarModal.web.tsx): outside payment pages, no store. */
    desktop: {
      openService: "Открыть {{service}} в браузере",
      openFailed: "Не удалось открыть браузер. Попробуй ещё раз.",
      privacy:
        "Откроется в твоём браузере. BudgetArk никогда не видит, не собирает и не хранит платёжные данные.",
    },
    thanks: {
      title: "Спасибо!",
      body: "Твои чаевые помогают BudgetArk держаться на плаву. В приложении ничего не изменилось - оно и так было полностью твоим.",
      logged:
        "🎁 Добавлено в бюджет в категорию «Пожертвования». Там это можно изменить или удалить, как любую другую запись.",
      logPrompt:
        "Учесть эти чаевые в бюджете? Они будут добавлены как расход {{price}} сегодняшним числом в категорию «Пожертвования».",
      logButton: "Добавить в бюджет · Пожертвования 🎁",
      logFailed:
        "Не удалось сохранить запись. Попробуй ещё раз или добавь её позже на вкладке «Бюджет».",
      noThanks: "Нет, спасибо",
    },
  },
  reminders: {
    title: "Напоминания о записях",
    intro:
      "Мягкие подсказки, которые держат бюджет честным: напоминание, когда ты давно ничего не записывал, напоминание в начале месяца - спланировать его заранее, и при желании напоминание перед сроком счёта или платежа.",
    enable: {
      label: "Включить напоминания",
      on: "Запланированы на этом устройстве по твоей активности",
      off: "Напоминания не запланированы",
    },
    permission: {
      title: "Уведомления отключены",
      body: "Чтобы присылать напоминания, BudgetArk нужно разрешение на уведомления. Включить его можно в настройках телефона.",
      notNow: "Не сейчас",
      openSettings: "Открыть настройки",
    },
    sections: {
      remindAbout: "НАПОМИНАТЬ О",
      afterQuietFor: "ЕСЛИ НЕТ ЗАПИСЕЙ",
      timeOfDay: "ВРЕМЯ ДНЯ",
      payments: "ПРЕДСТОЯЩИЕ ПЛАТЕЖИ",
      paymentLead: "НАПОМНИТЬ",
    },
    checkIns: {
      label: "Запись расходов",
      description:
        "Когда ты давно ничего не записывал - новая запись сбрасывает таймер",
    },
    monthStart: {
      label: "Планирование в начале месяца",
      description: "1-го числа: поставь цели на месяц и подведи итоги прошлого",
    },
    cadence: {
      "1": "Ежедневно",
      "3": "Каждые 3 дня",
      "7": "Еженедельно",
    },
    hour: {
      "9": "Утром",
      "13": "Днём",
      "19": "Вечером",
    },
    /** Payment reminders: one switch per kind, all off until chosen. */
    billsDue: {
      label: "Счета",
      description: "Регулярные счета, которые ещё не оплачены",
    },
    cardPayments: {
      label: "Платежи по кредитным картам",
      description:
        "Карты с долгом и указанным днём платежа - пока ты не запишешь платёж",
    },
    loanPayments: {
      label: "Платежи по кредитам",
      description:
        "Потребительские кредиты, автокредиты и ипотека с указанным днём платежа - пока ты не запишешь платёж",
    },
    cardFees: {
      label: "Годовая плата по картам",
      description:
        "За 45 и 14 дней до продления карты из раздела «Аналитика карт» - чтобы решить, оставлять ли её",
    },
    /** Keyed by PaymentLeadDays. */
    paymentLead: {
      "0": "В день платежа",
      "1": "За 1 день",
      "3": "За 3 дня",
    },
    privacy:
      "Напоминания планируются только на этом устройстве и никогда не показывают суммы, названия или данные счетов. Ничего никуда не отправляется - у BudgetArk нет сервера.",
  },
  spotlight: {
    newIn: "НОВОЕ В {{version}}",
    fullReleaseNotes: "Полный список изменений",
    fullReleaseNotesA11y: "Открыть полный список изменений",
    skipA11y: "Пропустить обзор обновления",
    nextA11y: "Следующая функция",
    browseGuide: "Все функции в справочнике",
    browseGuideA11y: "Открыть справочник функций",
    feedbackPrompt: "Помни: если найдёшь ошибку или появится идея функции, напиши через «Отправить отзыв» в профиле.",
  },
  /** Feature guide sheet (FeatureGuideModal): the browsable, searchable directory of every feature. */
  featureGuide: {
    title: "Справочник функций",
    /** Link row above the search: replays this version's debut carousel. */
    replaySpotlight: "Обзор обновления",
    replaySpotlightHint: "Пересмотреть, что нового в этой версии BudgetArk",
    replaySpotlightA11y: "Повторить обзор обновления",
    /** Group title for the coachmark tour steps listed under the features. */
    toursTitle: "Обзор по вкладкам",
    /** Footer button: rerun the first-launch flow. */
    redoOnboarding: "Пройти знакомство заново",
    intro:
      "Всё, что умеет BudgetArk, по вкладкам. Нажми на функцию, чтобы узнать, где она и как ей пользоваться.",
    searchPlaceholder: "Поиск - попробуй «чек» или «зарплата»",
    clearSearchA11y: "Очистить поиск",
    noMatches: {
      title: "Ничего не найдено",
      body: "Попробуй другое слово - например «банк», «счёт», «цель» или название вкладки.",
    },
    howTo: "Как пользоваться",
    newIn: "Новое в {{version}}",
    expandA11y: "Показать, как пользоваться: {{title}}",
    collapseA11y: "Скрыть шаги: {{title}}",
    areas: {
      debts: "Долги",
      budget: "Бюджет",
      bridge: "Мостик",
      charts: "Карты",
      profile: "Профиль",
    },
  },
  unlock: {
    kicker: "ЗНАЧОК ПОЛУЧЕН",
    moreToCelebrate_one: "+ещё {{count}} достижение",
    moreToCelebrate_few: "+ещё {{count}} достижения",
    moreToCelebrate_many: "+ещё {{count}} достижений",
    moreToCelebrate_other: "+ещё {{count}} достижения",
    nextBadge: "Следующий значок",
    keepGoing: "Продолжить",
  },
  newBadge: "НОВОЕ",
  updateReady: {
    title: "Обновление готово",
    defaultMessage: "Новое обновление готово к установке.",
    moreInReleaseNotes: "+ещё {{n}} в разделе «Что нового»",
    seeFullNotes: "Все изменения подробно",
    onWebsite: "Сайт",
    onGitHub: "GitHub",
    seeFullNotesHint: "Откроется в браузере. После установки также в разделе «Профиль» → «Что нового».",
    published: "Опубликовано {{when}}",
    later: "Позже",
    installNow: "Установить сейчас",
  },
  whatsNew: {
    title: "Новое в v{{version}}",
    more: "+ещё {{n}}",
    seeWhatsNew: "Посмотреть, что нового",
    maybeLater: "Может, позже",
  },
};
