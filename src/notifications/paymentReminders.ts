/**
 * BudgetArk - payment reminder scheduling (expo-notifications side).
 *
 * LOCAL notifications only: an opt-in heads-up before a recurring bill, a
 * credit card minimum or a loan payment is due. Planned on-device from the
 * user's own records, scheduled with the OS, no push token, no server.
 *
 * The planning lives in `src/utils/paymentReminderPlanner.ts` (pure,
 * tested); this module only mirrors that plan into the OS schedule. The
 * text is generic by design - no payee, card name, amount or count - per
 * security rule 11, and the notification's data carries a tab name and
 * nothing else.
 *
 * Never prompts for permission: the master switch in the Tracking
 * Reminders sheet is where permission is requested, and these are only
 * scheduled while notifications are allowed. Do NOT call
 * Notifications.setNotificationHandler here - trackingReminders.ts owns
 * the single global foreground policy.
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { getBudgetEntries } from "../storage/budgetStorage";
import { getDebts, getPayments } from "../storage/debtStorage";
import { getTrackingReminderSettings } from "../storage/trackingReminderSettingsStorage";
import {
  anyPaymentReminderEnabled,
  planPaymentReminders,
} from "../utils/paymentReminderPlanner";
import { t } from "../i18n/translate";

export const PAYMENT_REMINDER_CHANNEL_ID = "payment-reminders";

/** Marker in notification data identifying requests owned by this feature. */
export const PAYMENT_REMINDER_DATA_TYPE = "payment-reminder";

const cancelOurScheduled = async (): Promise<void> => {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter(
        (request) => request.content.data?.type === PAYMENT_REMINDER_DATA_TYPE
      )
      .map((request) =>
        Notifications.cancelScheduledNotificationAsync(request.identifier)
      )
  );
};

const doReschedule = async (): Promise<void> => {
  const settings = await getTrackingReminderSettings();

  if (!anyPaymentReminderEnabled(settings)) {
    await cancelOurScheduled();
    return;
  }

  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    await cancelOurScheduled();
    return;
  }

  const [entries, debts, payments] = await Promise.all([
    getBudgetEntries(),
    getDebts(),
    getPayments(),
  ]);
  const plan = planPaymentReminders({ entries, debts, payments, settings });

  // Cancel-then-schedule keeps the OS schedule an exact mirror of the plan:
  // logging a payment drops its reminder, nothing accumulates.
  await cancelOurScheduled();
  if (plan.length === 0) return;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(
      PAYMENT_REMINDER_CHANNEL_ID,
      {
        name: t("helpers.notifications.payments.channel.name"),
        description: t("helpers.notifications.payments.channel.description"),
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 250],
      }
    );
  }

  for (const reminder of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: {
        title: reminder.title,
        body: reminder.body,
        data: { type: PAYMENT_REMINDER_DATA_TYPE, target: reminder.target },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireDate,
        channelId: PAYMENT_REMINDER_CHANNEL_ID,
      },
    });
  }
};

let chain: Promise<void> = Promise.resolve();

/**
 * Recomputes and schedules every payment reminder from current data.
 * Serialized, and each call runs after the one before it (the latest
 * settings win - a toggle tapped mid-run is not lost). Never throws:
 * scheduling is best-effort and must not break the caller (app boot,
 * background transition, settings save).
 */
export const reschedulePaymentReminders = (): Promise<void> => {
  chain = chain
    .then(() => doReschedule())
    .catch((error) => {
      if (__DEV__) console.error("Payment reminder reschedule failed:", error);
    });
  return chain;
};

/**
 * Cancels every scheduled payment reminder. Used by Reset All Data, so
 * stale reminders are gone immediately instead of at the next reschedule.
 */
export const cancelAllPaymentReminders = async (): Promise<void> => {
  try {
    await cancelOurScheduled();
  } catch (error) {
    if (__DEV__) console.error("Payment reminder cancel failed:", error);
  }
};
