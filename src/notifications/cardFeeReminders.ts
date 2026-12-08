/**
 * BudgetArk - annual-fee decision reminders (expo-notifications side).
 *
 * LOCAL notifications only, planned on-device from Card insights: a
 * nudge some weeks before a premium card's annual fee posts, so the
 * keep / downgrade / close decision is made in time. This is not a
 * bill-due alert (those are paymentReminders.ts): no bank tells you to
 * reconsider a card before its fee.
 *
 * Opt-in, like every notification type (security rule 11): nothing is
 * scheduled unless reminders are on AND the "Card annual fees" switch
 * (`cardFeesEnabled` in TrackingReminderSettings) is on. The text is
 * generic by design - no card name, no amount. The Debts-tab banner
 * (CardFeeBanner) is where the details live. The planning lives in
 * utils/cardBenefits planFeeReminders (pure, tested, capped); this module
 * only mirrors that plan into the OS schedule, reading what it needs from
 * storage so the launch/background Host, a language change and Card
 * insights edits can all call it with no arguments.
 *
 * Never prompts for permission: the switch's opt-in path asks. Do NOT
 * call Notifications.setNotificationHandler here - trackingReminders.ts
 * owns the single global foreground policy.
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { planFeeReminders, summarizeCardBenefits } from "../utils/cardBenefits";
import { getCardBenefitsState } from "../storage/cardBenefitsStorage";
import { getTrackingReminderSettings } from "../storage/trackingReminderSettingsStorage";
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

const doReschedule = async (): Promise<void> => {
  const settings = await getTrackingReminderSettings();
  if (!settings.enabled || !settings.cardFeesEnabled) {
    await cancelOurScheduled();
    return;
  }
  const now = new Date();
  // Fee dates don't depend on spending, so no spend lines are needed.
  const summaries = summarizeCardBenefits(await getCardBenefitsState(), [], now);
  const plan = planFeeReminders(summaries, now);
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
 * Mirror the fee-reminder plan into the OS schedule from stored settings
 * and Card insights. Serialized (each call runs after the previous one, so
 * the latest data wins) and never throws: scheduling is best-effort and
 * must not break the caller (app launch, background, language change,
 * a Card insights edit).
 */
export const rescheduleCardFeeReminders = (): Promise<void> => {
  chain = chain
    .then(() => doReschedule())
    .catch((error) => {
      if (__DEV__) console.error("Card fee reschedule failed:", error);
    });
  return chain;
};

/**
 * Cancels every scheduled fee reminder. Used by Reset All Data: the cards
 * are wiped, and a pending reminder would otherwise still fire.
 */
export const cancelAllCardFeeReminders = async (): Promise<void> => {
  try {
    await cancelOurScheduled();
  } catch (error) {
    if (__DEV__) console.error("Card fee cancel failed:", error);
  }
};
