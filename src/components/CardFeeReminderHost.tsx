/**
 * BudgetArk - app-root host for annual-fee decision notifications.
 *
 * Renders nothing. Keeps the OS schedule of "a card's annual fee is coming
 * up" reminders current and routes a tap to the DebtTracker tab, where
 * CardFeeBanner names the card (the notification itself is deliberately
 * generic - security rule 11). Sibling of CardKeepAliveReminderHost with
 * the same lifecycle: reschedule on launch (deferred past first paint - it
 * decrypts Card insights) and on every move to the background, so the plan
 * follows the calendar and synced edits even if Card insights is never
 * opened.
 */

import { useEffect } from "react";
import { AppState, InteractionManager } from "react-native";
import * as Notifications from "expo-notifications";
import type { NavigationContainerRefWithCurrent } from "@react-navigation/native";
import type { RootTabParamList } from "../types";
import {
  CARD_FEE_DATA_TYPE,
  rescheduleCardFeeReminders,
} from "../notifications/cardFeeReminders";

interface CardFeeReminderHostProps {
  navigationRef: NavigationContainerRefWithCurrent<RootTabParamList>;
}

/**
 * Guards against re-handling the same cold-start tap across remounts within
 * one app launch - `getLastNotificationResponseAsync` keeps returning the
 * response that launched the app. Each host filters by its own data type,
 * so every host reading the launch response is harmless.
 */
let coldStartResponseHandled = false;

const CardFeeReminderHost: React.FC<CardFeeReminderHostProps> = ({
  navigationRef,
}) => {
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {
      void rescheduleCardFeeReminders();
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") void rescheduleCardFeeReminders();
    });
    return () => {
      task.cancel();
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const isOurs = (response: Notifications.NotificationResponse): boolean =>
      response.notification.request.content.data?.type === CARD_FEE_DATA_TYPE;

    const navigateToDebts = (attempt = 0) => {
      if (navigationRef.isReady()) {
        try {
          navigationRef.navigate("DebtTracker", {});
        } catch (e) {
          if (__DEV__) console.warn("Card fee navigation failed:", e);
        }
        return;
      }
      // Cold start: navigation isn't ready the moment the response is read.
      if (attempt < 5) {
        setTimeout(() => navigateToDebts(attempt + 1), 400);
      }
    };

    // Warm taps - app already running.
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        if (isOurs(response)) navigateToDebts();
      }
    );

    // Cold-start tap - the response that launched the app fired before this
    // listener existed.
    if (!coldStartResponseHandled) {
      coldStartResponseHandled = true;
      void Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (response && isOurs(response)) navigateToDebts();
        })
        .catch(() => {});
    }

    return () => sub.remove();
  }, [navigationRef]);

  return null;
};

export default CardFeeReminderHost;
