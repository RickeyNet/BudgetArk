/**
 * BudgetArk - Teller Connect page
 * File: src/services/connections/tellerConnectPage.ts
 *
 * Teller Connect is Teller's bank-login widget. Phones host it in a WebView
 * (components/TellerConnectModal.tsx); the desktop app hosts it in a
 * separate, sandboxed window owned by the main process
 * (desktop/main/tellerConnect.ts). Both load the same page and read its
 * messages with the same check, so this file holds the two shared parts:
 *
 *  - the page: a minimal HTML shell that loads connect.js from Teller's CDN
 *    with the USER'S OWN application id and posts the outcome through
 *    `window.ReactNativeWebView.postMessage` (the desktop window's preload
 *    supplies an object of that name);
 *  - the reader: a fail-closed parse of those messages (rule 15). Only a
 *    success carrying two non-empty strings yields credentials; anything
 *    unrecognised is ignored.
 *
 * The access token goes from Teller to this device and nowhere else.
 *
 * Pure: no react-native or electron imports - the main process bundles it.
 */

export type TellerEnvironment = "sandbox" | "development" | "production";

export const TELLER_ENVIRONMENTS: readonly TellerEnvironment[] = [
  "sandbox",
  "development",
  "production",
];

/**
 * The origin the page claims. connect.js refuses to boot on a non-secure
 * origin, so the page is loaded as inline HTML with this https base. No
 * request is ever made to it: the HTML is supplied directly.
 */
export const TELLER_CONNECT_BASE_URL = "https://budgetark.app/";

/** Longest failure message passed on to the UI. */
const MAX_FAILURE_MESSAGE_LENGTH = 300;
/** Generous bound on a credential; Teller's are far shorter. */
const MAX_CREDENTIAL_LENGTH = 512;

export const isTellerEnvironment = (value: unknown): value is TellerEnvironment =>
  typeof value === "string" && (TELLER_ENVIRONMENTS as readonly string[]).includes(value);

/**
 * Teller application ids are short tokens like `app_o1d2...`. Anything else
 * is refused before it reaches the page, even though the page embeds it as
 * a JSON string literal.
 */
export const isTellerApplicationId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);

/**
 * JSON for embedding inside an inline <script>: "<" is escaped so a value
 * can never close the script element. (Ids are validated anyway.)
 */
const scriptLiteral = (value: string): string =>
  JSON.stringify(value).replace(/</g, "\\u003c");

export const buildTellerConnectHtml = (
  applicationId: string,
  environment: TellerEnvironment
): string => `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <script src="https://cdn.teller.io/connect/connect.js"></script>
  <style>html, body { margin: 0; height: 100%; background: transparent; }</style>
</head>
<body>
  <script>
    function post(payload) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
    try {
      var connect = TellerConnect.setup({
        applicationId: ${scriptLiteral(applicationId)},
        environment: ${scriptLiteral(environment)},
        selectAccount: "multiple",
        onSuccess: function (enrollment) {
          post({
            type: "success",
            accessToken: enrollment.accessToken,
            enrollmentId: enrollment.enrollment && enrollment.enrollment.id,
          });
        },
        onExit: function () { post({ type: "exit" }); },
        onFailure: function (failure) {
          post({ type: "failure", message: failure && failure.message });
        },
      });
      connect.open();
    } catch (error) {
      post({ type: "failure", message: String(error && error.message || error) });
    }
  </script>
</body>
</html>`;

export type TellerConnectOutcome =
  | { type: "success"; accessToken: string; enrollmentId: string }
  | { type: "exit" }
  | { type: "failure"; message?: string };

const isCredential = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= MAX_CREDENTIAL_LENGTH;

/**
 * Reads one message from the page (a JSON string). Returns null for
 * anything that is not exactly one of the three outcomes, so a malformed
 * or hostile message changes nothing.
 */
export const parseTellerConnectMessage = (raw: unknown): TellerConnectOutcome | null => {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  return readTellerConnectOutcome(payload);
};

/**
 * The same check on an already-parsed value: what the desktop main process
 * hands back to the page is re-checked here before it is trusted.
 */
export const readTellerConnectOutcome = (payload: unknown): TellerConnectOutcome | null => {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  if (record.type === "success") {
    if (!isCredential(record.accessToken) || !isCredential(record.enrollmentId)) return null;
    return {
      type: "success",
      accessToken: record.accessToken,
      enrollmentId: record.enrollmentId,
    };
  }
  if (record.type === "exit") return { type: "exit" };
  if (record.type === "failure") {
    return typeof record.message === "string" && record.message.trim()
      ? { type: "failure", message: record.message.slice(0, MAX_FAILURE_MESSAGE_LENGTH) }
      : { type: "failure" };
  }
  return null;
};
