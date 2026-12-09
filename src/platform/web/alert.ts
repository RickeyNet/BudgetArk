/**
 * BudgetArk - System alert stand-in (desktop / web)
 * File: src/platform/web/alert.ts
 *
 * react-native-web's `Alert.alert` is an empty function. Left alone, every
 * confirmation and error message in the app would silently do nothing on
 * desktop: "Delete this debt?" would never ask and never delete, and
 * "Forgot PIN?" would show nothing.
 *
 * On desktop an alert becomes a native message box owned by the main
 * process (the same thing a phone's system alert is); reactNative.ts
 * exports this as `Alert`. The app itself now shows its own themed dialog
 * (`showConfirm`, components/ConfirmHost) and reaches `Alert` only as that
 * dialog's fallback when no host is mounted - which is why this stays.
 *
 * A box that cannot be shown runs NO button handler: a confirmation that
 * failed to appear must never count as "yes".
 */

import {
  getDesktopBridge,
  type DesktopMessageRequest,
} from "../desktopBridge";
import {
  MAX_MESSAGE_BODY_LENGTH,
  MAX_MESSAGE_BUTTONS,
  MAX_MESSAGE_BUTTON_LENGTH,
  MAX_MESSAGE_TITLE_LENGTH,
} from "../desktopWindowPolicy";

export type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: "default" | "cancel" | "destructive";
  isPreferred?: boolean;
};

export type AlertOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

const DEFAULT_BUTTON: AlertButton = { text: "OK" };

const clip = (value: unknown, max: number): string =>
  (typeof value === "string" ? value : "").slice(0, max);

/**
 * Turns an `Alert.alert` call into the message-box request plus the
 * buttons it maps back to. Over-long text is clipped rather than refused,
 * so a long error message still shows.
 */
export const planAlert = (
  title: unknown,
  message?: unknown,
  buttons?: readonly AlertButton[] | null
): { request: DesktopMessageRequest; buttons: readonly AlertButton[] } => {
  const usable = (
    Array.isArray(buttons) && buttons.length > 0 ? buttons : [DEFAULT_BUTTON]
  ).slice(0, MAX_MESSAGE_BUTTONS);
  return {
    request: {
      title: clip(title, MAX_MESSAGE_TITLE_LENGTH),
      message: clip(message, MAX_MESSAGE_BODY_LENGTH),
      buttons: usable.map(
        (button) => clip(button.text, MAX_MESSAGE_BUTTON_LENGTH) || "OK"
      ),
      cancelIndex: usable.findIndex((button) => button.style === "cancel"),
    },
    buttons: usable,
  };
};

/**
 * What a reply from the message box means. An index outside the buttons
 * (the box was closed and there is no cancel button) is a dismissal.
 */
export const resolveAlertReply = (
  buttons: readonly AlertButton[],
  response: unknown
): AlertButton | null =>
  typeof response === "number" &&
  Number.isInteger(response) &&
  response >= 0 &&
  response < buttons.length
    ? buttons[response]
    : null;

/**
 * Plain browser tab (the layout preview, no desktop shell): the browser's
 * own dialogs. They offer at most OK / Cancel, so an alert with more than
 * two choices is treated as dismissed rather than guessed at.
 */
const showInBrowser = (
  request: DesktopMessageRequest,
  buttons: readonly AlertButton[]
): AlertButton | null => {
  const text = [request.title, request.message].filter(Boolean).join("\n\n");
  if (typeof window === "undefined") return null;
  if (buttons.length === 1) {
    window.alert(text);
    return buttons[0];
  }
  if (buttons.length === 2 && request.cancelIndex >= 0) {
    const confirmed = window.confirm(text);
    return confirmed ? buttons[1 - request.cancelIndex] : buttons[request.cancelIndex];
  }
  return null;
};

export const Alert = {
  alert(
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: AlertOptions
  ): void {
    const plan = planAlert(title, message, buttons);
    const finish = (chosen: AlertButton | null): void => {
      if (chosen) chosen.onPress?.();
      else options?.onDismiss?.();
    };
    const bridge = getDesktopBridge();
    if (!bridge) {
      finish(showInBrowser(plan.request, plan.buttons));
      return;
    }
    bridge.window.showMessage(plan.request).then(
      (response) => finish(resolveAlertReply(plan.buttons, response)),
      () => options?.onDismiss?.()
    );
  },
};

export default Alert;
