/**
 * BudgetArk - Desktop Egress Policy
 * File: src/platform/desktopEgressPolicy.ts
 *
 * The desktop app's page may not open any network connection itself (its
 * Content-Security-Policy says `connect-src 'self'`). Every outbound call is
 * made by the main process, and only after this module has recognised it as
 * one of the destinations the phones already use (CLAUDE.md rule 4):
 *
 *   quotes      GET  the quotes proxy, ticker symbols only (plus a bare
 *                    `topup=1` marker when pricing newly added ones)
 *   rates       GET  the public exchange-rate table, no parameters
 *   simplefin   GET  {the user's own bridge}/accounts, or POST a claim URL
 *   teller      one GET to api.teller.io over mutual TLS
 *
 * Why it exists: desktop adds no destination, and this is what keeps it
 * that way. A request that matches none of the shapes is refused, so a new
 * network call cannot appear by accident - it has to be added here, where
 * it gets reviewed against the allowlist and the disclosure rule.
 *
 * Each recognised request is REBUILT from its validated parts and the
 * rebuilt copy is what gets sent, so nothing the check did not look at
 * (extra headers, extra query parameters, a body) can ride along.
 *
 * Limits worth knowing: SimpleFIN bridges are user-chosen, so their host
 * cannot be pinned - only https, the path/query shape and the header set
 * are. Pure and dependency-light so the main process (esbuild) and the
 * app's Jest suite both import it.
 */

import { MAX_QUOTE_SYMBOLS, QUOTES_APP_KEY, QUOTES_PROXY_URL } from "../config/quotesConfig";

/** Must equal PROVIDER_URL in src/utils/exchangeRates.ts (pinned by a test). */
export const EXCHANGE_RATES_URL = "https://open.er-api.com/v6/latest/USD";

/** Must equal TELLER_API_HOST in tellerMtlsClient.ts (pinned by a test). */
export const TELLER_HOST = "api.teller.io";
export const TELLER_PORT = 443;

export const MAX_EGRESS_URL_LENGTH = 2048;
/** Largest response body handed back to the page. */
export const MAX_EGRESS_RESPONSE_BYTES = 16 * 1024 * 1024;
/** Hard ceiling in the main process; callers abort sooner on their own. */
export const EGRESS_TIMEOUT_MS = 60_000;
const MAX_HEADER_VALUE_LENGTH = 4096;
const MAX_TELLER_REQUEST_LENGTH = 8192;
const MAX_PEM_LENGTH = 64 * 1024;

/** Same shape as SYMBOL_PATTERN in utils/holdingsMath.ts and the Worker. */
const SYMBOL_PATTERN = /^[A-Z0-9./-]{1,15}$/;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const BASIC_AUTH_PATTERN = /^Basic [A-Za-z0-9+/]+={0,2}$/;
const SIMPLEFIN_ACCOUNTS_QUERY = /^\?start-date=\d{1,12}&pending=1$/;

export type EgressKind = "quotes" | "rates" | "simplefin-accounts" | "simplefin-claim";

export interface AllowedEgress {
  kind: EgressKind;
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
}

/** Lowercased header map, or null when the value is not a clean string map. */
const readHeaders = (raw: unknown): Map<string, string> | null => {
  if (raw === undefined || raw === null) return new Map();
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const headers = new Map<string, string>();
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== "string" || value.length > MAX_HEADER_VALUE_LENGTH) return null;
    if (/[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) return null;
    const key = name.trim().toLowerCase();
    if (!key || headers.has(key)) return null;
    headers.set(key, value);
  }
  return headers;
};

const onlyNames = (headers: Map<string, string>, allowed: readonly string[]): boolean =>
  [...headers.keys()].every((name) => allowed.includes(name));

/** https, no embedded credentials, no fragment. */
const parseHttpsUrl = (raw: unknown): URL | null => {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_EGRESS_URL_LENGTH) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
  if (!url.hostname) return null;
  return url;
};

const QUOTES_ENDPOINT = `${QUOTES_PROXY_URL}/quotes`;

const classifyQuotes = (url: URL, headers: Map<string, string>): AllowedEgress | null => {
  const params = [...url.searchParams.keys()];
  const topUp = params.length === 2 && params[1] === "topup";
  if (params[0] !== "symbols" || (params.length !== 1 && !topUp)) return null;
  if (topUp && url.searchParams.get("topup") !== "1") return null;
  const symbols = (url.searchParams.get("symbols") ?? "").split(",");
  if (symbols.length === 0 || symbols.length > MAX_QUOTE_SYMBOLS) return null;
  if (!symbols.every((symbol) => SYMBOL_PATTERN.test(symbol))) return null;

  if (!onlyNames(headers, ["x-app-key", "x-device"])) return null;
  if (headers.get("x-app-key") !== QUOTES_APP_KEY) return null;
  const device = headers.get("x-device");
  if (device !== undefined && !DEVICE_ID_PATTERN.test(device)) return null;

  const out: Record<string, string> = { "x-app-key": QUOTES_APP_KEY };
  if (device !== undefined) out["x-device"] = device;
  return {
    kind: "quotes",
    url: `${QUOTES_ENDPOINT}?symbols=${encodeURIComponent(symbols.join(","))}${topUp ? "&topup=1" : ""}`,
    method: "GET",
    headers: out,
  };
};

/**
 * Returns the request to send, or null to refuse. `raw` comes from the page
 * untyped, so every field is checked.
 */
export const classifyEgress = (raw: unknown): AllowedEgress | null => {
  if (!raw || typeof raw !== "object") return null;
  const spec = raw as { url?: unknown; method?: unknown; headers?: unknown; body?: unknown };
  // No shape below carries a body.
  if (spec.body !== undefined && spec.body !== null && spec.body !== "") return null;
  const url = parseHttpsUrl(spec.url);
  const headers = readHeaders(spec.headers);
  if (!url || !headers) return null;

  if (spec.method === "GET") {
    if (`${url.origin}${url.pathname}` === QUOTES_ENDPOINT) {
      return classifyQuotes(url, headers);
    }
    if (url.href === EXCHANGE_RATES_URL) {
      if (headers.size !== 0) return null;
      return { kind: "rates", url: EXCHANGE_RATES_URL, method: "GET", headers: {} };
    }
    // SimpleFIN: GET {bridge}/accounts with the Basic credentials the user
    // was issued. The bridge host is theirs to choose.
    const authorization = headers.get("authorization");
    if (
      headers.size === 1 &&
      authorization !== undefined &&
      BASIC_AUTH_PATTERN.test(authorization) &&
      url.pathname.endsWith("/accounts") &&
      SIMPLEFIN_ACCOUNTS_QUERY.test(url.search)
    ) {
      return {
        kind: "simplefin-accounts",
        url: url.href,
        method: "GET",
        headers: { Authorization: authorization },
      };
    }
    return null;
  }

  if (spec.method === "POST") {
    // SimpleFIN claim: an empty POST to the one-time URL inside the setup
    // token. No headers of ours go with it.
    if (!onlyNames(headers, ["content-length"])) return null;
    const length = headers.get("content-length");
    if (length !== undefined && length !== "0") return null;
    return { kind: "simplefin-claim", url: url.href, method: "POST", headers: {} };
  }

  return null;
};

// ---------------------------------------------------------------------------
// Teller (mutual TLS)

export interface AllowedTellerExchange {
  certificatePem: string;
  privateKeyPem: string;
  /** The exact HTTP/1.1 request text to write to the socket. */
  request: string;
}

const TELLER_ACCOUNT_ID = "[A-Za-z0-9_.~%-]{1,128}";
const TELLER_REQUEST_LINE = new RegExp(
  `^GET (?:/accounts|/accounts/${TELLER_ACCOUNT_ID}/balances|/accounts/${TELLER_ACCOUNT_ID}/transactions\\?count=\\d{1,4}) HTTP/1\\.1$`
);
/** Exactly the headers http1.ts + tellerMtlsClient.ts send. */
const TELLER_FIXED_HEADERS: Record<string, string> = {
  host: TELLER_HOST,
  connection: "close",
  accept: "application/json",
  "user-agent": "BudgetArk",
};

const isPem = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= MAX_PEM_LENGTH &&
  value.includes("-----BEGIN ");

/** True when `text` is one bodiless GET for a Teller read endpoint. */
export const isValidTellerRequest = (text: unknown): text is string => {
  if (typeof text !== "string" || text.length > MAX_TELLER_REQUEST_LENGTH) return false;
  if (!text.endsWith("\r\n\r\n")) return false;
  const lines = text.slice(0, -4).split("\r\n");
  if (!TELLER_REQUEST_LINE.test(lines[0])) return false;

  const seen = new Set<string>();
  for (const line of lines.slice(1)) {
    const colon = line.indexOf(": ");
    if (colon <= 0 || /[\r\n\0]/.test(line)) return false;
    const name = line.slice(0, colon).toLowerCase();
    const value = line.slice(colon + 2);
    if (seen.has(name)) return false;
    seen.add(name);
    if (name === "authorization") {
      if (!BASIC_AUTH_PATTERN.test(value)) return false;
    } else if (TELLER_FIXED_HEADERS[name] !== value) {
      return false;
    }
  }
  return seen.has("host") && seen.has("connection") && seen.has("authorization");
};

/**
 * Validates a Teller exchange from the page. The host and port are checked
 * here and then ignored: the main process always dials TELLER_HOST itself.
 */
export const classifyTellerExchange = (raw: unknown): AllowedTellerExchange | null => {
  if (!raw || typeof raw !== "object") return null;
  const spec = raw as {
    host?: unknown;
    port?: unknown;
    certificatePem?: unknown;
    privateKeyPem?: unknown;
    request?: unknown;
  };
  if (spec.host !== TELLER_HOST || spec.port !== TELLER_PORT) return null;
  if (!isPem(spec.certificatePem) || !isPem(spec.privateKeyPem)) return null;
  if (!isValidTellerRequest(spec.request)) return null;
  return {
    certificatePem: spec.certificatePem,
    privateKeyPem: spec.privateKeyPem,
    request: spec.request,
  };
};
