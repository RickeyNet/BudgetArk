/**
 * BudgetArk - Desktop Teller Connect Policy
 * File: src/platform/desktopTellerPolicy.ts
 *
 * The rules for the desktop app's Teller Connect window (the bank-login
 * widget; desktop/main/tellerConnect.ts opens it). Pure, like the other
 * desktop*Policy files, so Jest tests them and the main process bundles
 * them without React Native.
 *
 * That window is the one place the desktop app shows pages it did not
 * write: Teller's widget and, inside it, the bank's own login. The phones
 * run the same widget in a WebView, so this adds no destination to the
 * egress allowlist (Teller is on it); what this file decides is how tightly
 * the window is held:
 *
 *  - the request that opens it is validated like any other bridge input;
 *  - its requests may only be encrypted (https / wss) or local (data, blob,
 *    about:blank) - never plain http, files, or the app's own scheme;
 *  - a pop-up a bank opens for its own login must be https (or start
 *    blank) and stays inside the same throwaway session; anything else is
 *    refused.
 */

import type { DesktopTellerConnectRequest } from "./desktopBridge";
import {
  isTellerApplicationId,
  isTellerEnvironment,
} from "../services/connections/tellerConnectPage";

/** A fresh plain request, or null when anything about it is off. */
export const parseTellerConnectRequest = (
  input: unknown
): DesktopTellerConnectRequest | null => {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const { applicationId, environment } = input as Record<string, unknown>;
  if (!isTellerApplicationId(applicationId)) return null;
  if (!isTellerEnvironment(environment)) return null;
  return { applicationId, environment };
};

const protocolOf = (url: string): string | null => {
  try {
    return new URL(url).protocol;
  } catch {
    return null;
  }
};

/** Whether the Teller window may load or fetch this URL. */
export const isAllowedTellerWindowRequest = (url: string): boolean => {
  const protocol = protocolOf(url);
  if (protocol === "https:" || protocol === "wss:") return true;
  if (protocol === "data:" || protocol === "blob:") return true;
  return url === "about:blank";
};

/**
 * Whether a pop-up the widget or a bank opens may be shown. A blank pop-up
 * is allowed because login pop-ups are often opened empty and then sent to
 * the bank's page; where it then goes is held to https by the same check
 * on navigation (tellerConnect.ts).
 */
export const isAllowedTellerPopup = (url: string): boolean =>
  protocolOf(url) === "https:" || url === "about:blank" || url === "";
