/**
 * BudgetArk - annual-fee decision reminders (expo-notifications side).
 *
 * LOCAL notifications only, planned on-device from Card insights: a
 * nudge some weeks before a premium card's annual fee posts, so the
 * keep / downgrade / close decision is made in time. This is not a
 * bill-due alert (those are the opt-in paymentReminders.ts): no bank
 * tells you to reconsider a card before its fee.
 *
 * The text is generic by design - no card name, no amount - per security
 * rule 11. The Debts-tab banner (CardFeeBanner) is where the details
 * live. The planning lives in utils/cardBenefits planFeeReminders (pure,
 * tested); this module only mirrors that plan into the OS schedule.
 *
 * Never prompts for permission: reminders are scheduled only when the
 * user has already allowed notifications. Do NOT call
 * Notifications.setNotificationHandler here - trackingReminders.ts owns
 * the single global foreground policy.
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  planFeeReminders,
  type CardBenefitsSummary,
} from "../utils/cardBenefits";
import { t } from "../i18n/translate";

export const CARD_FEE_CHANNEL_ID = "card-fee-decision";
export const CARD_FEE_DATA_TYPE = "card-fee-reminder";

const cancelOurScheduled = async (): Promise<void> => {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((request) => request.content.data?.type === CARD_FEE_DATA_TYPE)
      .map((request) =>
        Notifications.cancelScheduledNotificationAsync(request.identifier)
      )
  );
};

const doReschedule = async (
  summaries: readonly CardBenefitsSummary[]
): Promise<void> => {
  const plan = planFeeReminders(summaries, new Date());
  // Cancel-then-schedule keeps the OS schedule an exact mirror of the plan.
  await cancelOurScheduled();
  if (plan.length === 0) return;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CARD_FEE_CHANNEL_ID, {
      name: t("helpers.notifications.feeDecision.channel.name"),
      description: t("helpers.notifications.feeDecision.channel.description"),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  for (const reminder of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: {
        title: t("helpers.notifications.feeDecision.title"),
        body: t("helpers.notifications.feeDecision.body"),
        data: { type: CARD_FEE_DATA_TYPE },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireDate,
        channelId: CARD_FEE_CHANNEL_ID,
      },
    });
  }
};

let chain: Promise<void> = Promise.resolve();

/**
 * Mirror the fee-reminder plan into the OS schedule. Serialized (the
 * latest call wins) and never throws: scheduling is best-effort.
 */
export const rescheduleCardFeeReminders = (
  summaries: readonly CardBenefitsSummary[]
): Promise<void> => {
  chain = chain
    .then(() => doReschedule(summaries))
    .catch((error) => {
      if (__DEV__) console.error("Card fee reschedule failed:", error);
    });
  return chain;
};
