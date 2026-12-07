/**
 * BudgetArk - fetch stand-in (desktop)
 * File: src/platform/web/fetch.ts
 *
 * On desktop the page is not allowed to open network connections (its
 * Content-Security-Policy says `connect-src 'self'`), and the services the
 * app calls would refuse a cross-origin browser request anyway. So the
 * shared code's ordinary `fetch(...)` calls - quotes, exchange rates,
 * SimpleFIN - are handed to the desktop main process, which sends them only
 * if they are on the egress allowlist (src/platform/desktopEgressPolicy.ts).
 *
 * Why a global replacement rather than editing the callers: quotesService,
 * exchangeRates and simplefinClient are the phones' code too, and they
 * should not learn which platform they run on.
 *
 * Only http(s) URLs are redirected. The page's own files (`app://`,
 * relative paths, blob: and data:) keep using the real fetch. Without the
 * desktop bridge (a browser-tab layout preview) nothing is installed.
 *
 * A refused or failed request rejects with the same TypeError a network
 * failure produces, which every caller already treats as "offline".
 */

import {
  getDesktopBridge,
  type DesktopBridge,
  type DesktopNetResponse,
} from "../desktopBridge";

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

const networkFailure = (): TypeError => new TypeError("Network request failed");

const abortError = (): Error => {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
};

const urlOf = (input: FetchInput): string => {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
};

export const isRemoteUrl = (url: string): boolean => /^https?:\/\//i.test(url.trim());

/** Statuses a Response may not carry a body for. */
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

const isNetResponse = (value: unknown): value is DesktopNetResponse => {
  if (!value || typeof value !== "object") return false;
  const reply = value as Partial<DesktopNetResponse>;
  return (
    typeof reply.status === "number" &&
    Number.isInteger(reply.status) &&
    reply.status >= 200 &&
    reply.status <= 599 &&
    typeof reply.contentType === "string" &&
    typeof reply.body === "string"
  );
};

export const desktopFetch = async (
  bridge: Pick<DesktopBridge, "net">,
  input: FetchInput,
  init?: FetchInit
): Promise<Response> => {
  const request = typeof input === "object" && !(input instanceof URL) ? input : null;
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
  // No allowlisted request has a body; refuse here rather than drop it.
  if (init?.body !== undefined && init.body !== null) throw networkFailure();
  if (method !== "GET" && method !== "POST") throw networkFailure();

  const headers: Record<string, string> = {};
  new Headers(init?.headers ?? request?.headers).forEach((value, name) => {
    headers[name] = value;
  });

  const signal = init?.signal ?? null;
  if (signal?.aborted) throw abortError();

  const call = bridge.net
    .request({ url: urlOf(input), method, headers })
    .then((reply) => {
      if (!isNetResponse(reply)) throw networkFailure();
      return new Response(NULL_BODY_STATUSES.has(reply.status) ? null : reply.body, {
        status: reply.status,
        headers: reply.contentType ? { "content-type": reply.contentType } : {},
      });
    })
    .catch(() => {
      // Refusals and network errors look alike on purpose: no detail from
      // the main process reaches page code.
      throw networkFailure();
    });
  if (!signal) return call;

  return new Promise<Response>((resolve, reject) => {
    const onAbort = (): void => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    call.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
};

/** Called once from index.ts, before anything fetches. */
export const installDesktopFetch = (): void => {
  const bridge = getDesktopBridge();
  if (!bridge) return;
  const pageFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: FetchInput, init?: FetchInit) =>
    isRemoteUrl(urlOf(input))
      ? desktopFetch(bridge, input, init)
      : pageFetch(input, init)) as typeof fetch;
};
