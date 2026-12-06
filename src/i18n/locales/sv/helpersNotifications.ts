/**
 * BudgetArk - Svenska texter: rena hjälpfunktioner (notifications)
 * File: src/i18n/locales/sv/helpersNotifications.ts
 *
 * Swedish counterpart of en/helpersNotifications.ts. Informal "du"
 * throughout; see src/i18n/GLOSSARY.md for the fixed vocabulary.
 *
 * Security rule 11 applies here exactly as in English: lock-screen copy
 * stays free of amounts, account or card names, balances and counts.
 */

import type { Localized } from "../types";
import type { helpersNotifications as en } from "../en/helpersNotifications";

export const helpersNotifications: Localized<typeof en> = {
  tracking: {
    channel: {
      name: "Utgiftsavstämningar",
      description: "Vänliga påminnelser om att fortsätta logga dina utgifter",
    },
    checkIn: {
      quick: {
        title: "Dags för en snabb avstämning",
        body: "Har du en minut? Logga dina senaste utgifter medan de är färska.",
      },
      onCourse: {
        title: "Håll din ark på rätt kurs",
        body: "Skriv ner eventuella utgifter från de senaste dagarna.",
      },
      expense: {
        title: "Snabb utgiftsavstämning",
        body: "Några utgifter att logga? Det tar bara en stund.",
      },
      tidyLedger: {
        title: "En prydlig loggbok bygger en stadig ark",
        body: "Lägg till dina senaste utgifter så att din budget stämmer.",
      },
      drift: {
        title: "Låt inte utgifterna driva förbi",
        body: "Ta 30 sekunder och logga allt du spenderat.",
      },
    },
    monthStart: {
      newMonth: {
        title: "En ny månad börjar",
        body: "Sätt månadens budgetmål och se hur förra månaden gick.",
      },
      chartCourse: {
        title: "Sätt kursen för månaden",
        body: "Titta tillbaka på förra månadens utgifter och sätt dina mål för månaden framöver.",
      },
      freshStart: {
        title: "Ny månad, ny start",
        body: "Ta några minuter för att planera månadens budget och kolla förra månadens översikt.",
      },
    },
  },
  /** Generic by design: never a card name or an amount (security rule 11). */
  feeDecision: {
    channel: {
      name: "Påminnelser om årsavgift",
      description: "En påminnelse om att se över ett kort innan årsavgiften dras",
    },
    title: "Årsavgiften för ett kort närmar sig",
    body: "Öppna BudgetArk och se om kortet fortfarande är värt att behålla innan avgiften dras.",
  },
  keepAlive: {
    channel: {
      name: "Kortaktivitetspåminnelser",
      description:
        "Vänliga påminnelser om att använda ett bevakat kreditkort innan utgivaren stänger det på grund av inaktivitet",
    },
    messages: {
      activity: {
        title: "Ett kort skulle behöva lite aktivitet",
        body: "Ett av dina kreditkort har inte använts på ett tag. Ett litet köp håller det aktivt.",
      },
      afloat: {
        title: "Håll din kredit flytande",
        body: "Ett oanvänt kort kan stängas av utgivaren. Öppna BudgetArk för att se vilket som behöver ett snabbt köp.",
      },
      quickCheck: {
        title: "Snabb kortkoll",
        body: "Ett kort du bevakar närmar sig sin inaktivitetsgräns. Ett köp i kaffestorlek nollställer klockan.",
      },
    },
  },
  /**
   * Payment reminders (paymentReminderPlanner). Generic by design: never a
   * payee, card or loan name, an amount or a count (security rule 11).
   * Titles are keyed by kind, then by PaymentLeadDays.
   */
  payments: {
    channel: {
      name: "Betalningspåminnelser",
      description: "En avisering innan en räkning eller skuldbetalning förfaller",
    },
    titles: {
      bill: {
        "0": "En räkning förfaller i dag",
        "1": "En räkning förfaller i morgon",
        "3": "En räkning förfaller om 3 dagar",
      },
      card: {
        "0": "En kortbetalning förfaller i dag",
        "1": "En kortbetalning förfaller i morgon",
        "3": "En kortbetalning förfaller om 3 dagar",
      },
      loan: {
        "0": "En lånebetalning förfaller i dag",
        "1": "En lånebetalning förfaller i morgon",
        "3": "En lånebetalning förfaller om 3 dagar",
      },
      mixed: {
        "0": "Du har betalningar som förfaller i dag",
        "1": "Du har betalningar som förfaller i morgon",
        "3": "Du har betalningar som förfaller om 3 dagar",
      },
    },
    body: "Öppna BudgetArk för att se vad som förfaller.",
  },
};
