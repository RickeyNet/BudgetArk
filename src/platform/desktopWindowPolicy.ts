/**
 * BudgetArk - Desktop Window Policy
 * File: src/platform/desktopWindowPolicy.ts
 *
 * The rules the desktop main process applies to the two window requests
 * the UI can make: "show this message box" and "block screenshots". Pure,
 * like the other desktop*Policy files, so the app's Jest suite tests them
 * and the main process imports them without React Native.
 *
 * A message box is the desktop form of the phone's system alert. Its text
 * comes from the page, so it is validated as untrusted input: fixed shape,
 * bounded sizes, nothing interpreted. The main process only displays it -
 * it is never logged or stored (CLAUDE.md rule 14; a delete confirmation
 * can name an account).
 */

import type { DesktopMessageRequest } from "./desktopBridge";

export const MAX_MESSAGE_TITLE_LENGTH = 300;
export const MAX_MESSAGE_BODY_LENGTH = 8000;
export const MAX_MESSAGE_BUTTONS = 6;
export const MAX_MESSAGE_BUTTON_LENGTH = 120;

const isBoundedText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max;

/**
 * Returns the request as a fresh, plain object, or null when anything about
 * it is off. Fail-closed: a malformed request shows no box at all.
 */
export const parseMessageRequest = (
  input: unknown
): DesktopMessageRequest | null => {
  if (typeof input !== "object" || input === null) return null;
  const { title, message, buttons, cancelIndex } = input as Record<
    string,
    unknown
  >;
  if (!isBoundedText(title, MAX_MESSAGE_TITLE_LENGTH)) return null;
  if (!isBoundedText(message, MAX_MESSAGE_BODY_LENGTH)) return null;
  if (
    !Array.isArray(buttons) ||
    buttons.length < 1 ||
    buttons.length > MAX_MESSAGE_BUTTONS ||
    !buttons.every(
      (label) =>
        isBoundedText(label, MAX_MESSAGE_BUTTON_LENGTH) && label.length > 0
    )
  ) {
    return null;
  }
  if (
    typeof cancelIndex !== "number" ||
    !Number.isInteger(cancelIndex) ||
    cancelIndex < -1 ||
    cancelIndex >= buttons.length
  ) {
    return null;
  }
  return { title, message, buttons: [...(buttons as string[])], cancelIndex };
};

/**
 * Whether the operating system can keep a window out of screenshots and
 * recordings. Windows can. Linux has no such control on X11 or Wayland, so
 * the answer there is an honest no rather than a switch that does nothing.
 * macOS is listed for completeness; BudgetArk does not ship there.
 */
export const canBlockCapture = (platform: string): boolean =>
  platform === "win32" || platform === "darwin";
