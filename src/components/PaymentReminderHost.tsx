/**
 * BudgetArk - app-root host for payment reminder notifications.
 * File: src/components/PaymentReminderHost.tsx
 *
 * Renders nothing. Keeps the OS schedule of "a bill / card payment is due"
 * reminders current and routes a tapped one to the tab that shows the
 * details: Budget (Bill Calendar) for bills, Debts for card and loan
 * payments. The notification itself is deliberately generic (security
 * rule 11) and its data names a tab only. Sibling of TrackingReminderHost
 * and CardKeepAliveReminderHost with the same lifecycle: reschedule on
 * launch (deferred past first paint - it decrypts entries and debts) and
 * on every move to the background, so a payment logged this session drops
 * its reminder straight away.
 */

import { useEffect } from "react";
import { AppState, InteractionManager } from "react-native";
import * as Notifications from "expo-notifications";
import type { NavigationContainerRefWithCurrent } from "@react-navigation/native";
import type { RootTabParamList } from "../types";
import {
  PAYMENT_REMINDER_DATA_TYPE,
  reschedulePaymentReminders,
} from "../notifications/paymentReminders";

interface PaymentReminderHostProps {
  navigationRef: NavigationContainerRefWithCurrent<RootTabParamList>;
}

/**
 * Guards against re-handling the same cold-start tap across remounts within
 * one app launch. Module-scoped per host on purpose: each host filters by
 * its own data type, so every host reading the launch response is harmless.
 */
let coldStartResponseHandled = false;

const PaymentReminderHost: React.FC<PaymentReminderHostProps> = ({
  navigationRef,
}) => {
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {
      void reschedulePaymentReminders();
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") void reschedulePaymentReminders();
    });
    return () => {
      task.cancel();
      sub.remove();
    };
  }, []);

  useEffect(() => {
    /**
     * The tab a response points at, or null when it isn't ours. Fail
     * closed: anything but the two known tab names is ignored.
     */
    const targetOf = (
      response: Notifications.NotificationResponse
    ): "Budget" | "DebtTracker" | null => {
      const data = response.notification.request.content.data;
      if (data?.type !== PAYMENT_REMINDER_DATA_TYPE) return null;
      return data.target === "Budget" || data.target === "DebtTracker"
        ? data.target
        : null;
    };

    const navigateTo = (target: "Budget" | "DebtTracker", attempt = 0) => {
      if (navigationRef.isReady()) {
        try {
          navigationRef.navigate(target);
        } catch (e) {
          if (__DEV__) console.warn("Payment reminder navigation failed:", e);
        }
        return;
      }
      // Cold start: navigation isn't ready the moment the response is read.
      if (attempt < 5) {
        setTimeout(() => navigateTo(target, attempt + 1), 400);
      }
    };

    // Warm taps - app already running.
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const target = targetOf(response);
        if (target) navigateTo(target);
      }
    );

    // Cold-start tap - the response that launched the app fired before this
    // listener existed.
    if (!coldStartResponseHandled) {
      coldStartResponseHandled = true;
      void Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          const target = response ? targetOf(response) : null;
          if (target) navigateTo(target);
        })
        .catch(() => {});
    }

    return () => sub.remove();
  }, [navigationRef]);

  return null;
};

export default PaymentReminderHost;
