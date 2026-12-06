/**
 * BudgetArk - Українські тексти: вкладка «Борги» (переваги карток)
 * File: src/i18n/locales/uk/debtsBenefits.ts
 *
 * Ukrainian counterpart of en/debtsBenefits.ts. Informal "ти" throughout; see
 * src/i18n/GLOSSARY.md for the fixed vocabulary. Card and benefit names
 * arrive as English product names from data/cardBenefitsCatalog.ts.
 */

import type { LocalizedPlural } from "../types";
import type { debtsBenefits as en } from "../en/debtsBenefits";

export const debtsBenefits: LocalizedPlural<typeof en> = {
  tile: {
    eyebrow: "ПЕРЕВАГИ КАРТОК",
    emptyTitle: "Чи окуповуються твої картки?",
    emptyBody: "Подивись, які кредити дають твої преміальні картки і які з них ти ще не використав.",
    leftNow: "{{amount}} кредитів можна використати",
    allUsed: "Усі поточні кредити використано",
    tracked: "Карток відстежується: {{count}}",
    openA11y: "Відкрити переваги карток",
  },
  title: "Переваги карток",
  subtitle: "Умови перевірено: {{date}}",
  insights: {
    title: "Що зробити зараз",
    none: "Зараз ніщо не потребує уваги.",
    missedSpend: "Ти купив те, що покриває «{{benefit}}» картки {{card}}, але кредит не надійшов. Плати цією карткою, щоб повернути {{amount}}.",
    missedSpendEnroll: "Ти купив те, що покриває «{{benefit}}» картки {{card}}, але кредит не надійшов. Перевір, що перевагу ввімкнено в застосунку картки, і плати цією карткою, щоб повернути {{amount}}.",
    expiring: "{{amount}} за «{{benefit}}» картки {{card}} згорить через {{days}} дн.",
    expiringToday: "{{amount}} за «{{benefit}}» картки {{card}} згорить сьогодні.",
    streak: "«{{benefit}}» картки {{card}} не використано {{count}} разів поспіль. Це {{amount}}, які ти не отримав.",
    renewal: "Плата {{fee}} за картку {{card}} спишеться приблизно через {{days}} дн. Цього року картка повернула тобі {{captured}}.",
    covered: "Картка {{card}} окупилася: {{captured}} повернуто за плати {{fee}}.",
  },
  card: {
    earned: "Повернуто {{captured}} за плати {{fee}}",
    earnedNoFee: "Повернуто {{captured}} цього року",
    offer: "{{available}} доступно цього року",
    missed: "{{amount}} втрачено",
    linked: "Кредити визначаються під час синхронізації з банком.",
    unlinked: "Не прив'язана до банківського рахунку. Натисни на перевагу, коли використаєш її.",
    renewsIn: "Річна плата списується в місяці: {{month}} · через {{days}} дн.",
    renewalUnknown: "Вказати місяць списання річної плати",
    renewalHint: "У якому місяці списується річна плата?",
    remove: "Не відстежувати цю картку",
    removeTitle: "Не відстежувати {{card}}?",
    removeBody: "Історію її переваг на цьому пристрої буде видалено.",
    removeConfirm: "Не відстежувати",
  },
  benefit: {
    left: "Залишилось {{amount}} · {{days}} дн.",
    leftToday: "Залишилось {{amount}} · до кінця дня",
    used: "Використано",
    usedOf: "{{used}} з {{amount}}",
    manualHint: "Не видно у виписці. Натисни, коли використаєш.",
    enroll: "Потрібно ввімкнути в застосунку картки.",
    cadence: {
      monthly: "Щомісяця",
      quarterly: "Раз на квартал",
      semiannual: "Двічі на рік",
      annual: "Раз на рік",
    },
    markA11y: "Позначити «{{benefit}}» як використану",
    unmarkA11y: "Зняти позначку використання з «{{benefit}}»",
  },
  addHint: "Щоб відстежувати переваги картки, відкрийте її на вкладці «Борги» та виберіть тип картки.",
  customCard: "Ваша картка",
  form: {
    label: "ТИП КАРТКИ",
    hint: "Виберіть свою картку, щоб відстежувати її кредити та переваги.",
    useSuggestion: "Вибрати {{card}}",
    choose: "Вибрати картку",
    chooseOther: "Вибрати іншу картку",
    change: "Змінити картку",
    remove: "Не відстежувати переваги",
    searchPlaceholder: "Пошук карток",
    noMatches: "Немає відповідних карток.",
    notListed: "Моєї картки немає у списку",
    notListedHint: "Введіть плату та переваги самостійно.",
    feeLine: "{{issuer}} · {{fee}} на рік",
    benefitCount: "Переваг: {{count}}",
    detected: "кредити з виписки визначаються під час синхронізації з банком",
    byHand: "натискайте на перевагу, коли користуєтеся нею",
    customHint: "Введіть річну плату та кожну перевагу. Позначати їх використаними потрібно на екрані «Переваги карток».",
    customFee: "РІЧНА ПЛАТА",
    customBenefits: "ПЕРЕВАГИ",
    benefitName: "Перевага, наприклад кредит на ресторани",
    benefitAmount: "Сума",
    addBenefit: "Додати перевагу",
    removeBenefit: "Видалити перевагу",
    pickFromList: "Вибрати зі списку",
  },
  footer: "Умови востаннє перевірялися: {{date}}. Банки часто їх змінюють, тому уточнюй деталі на сторінці своєї картки. Визначаються лише кредити, які видно у виписці. Кредити всередині застосунків та інші привілеї позначаються вручну.",
};
