/**
 * The desktop egress allowlist: the four destinations the phones use are
 * recognised in exactly the shape the shared code sends them, and anything
 * else - another host, an extra header, a body, a redirect-style URL - is
 * refused.
 */
import { readFileSync } from "fs";
import path from "path";
import { QUOTES_APP_KEY, QUOTES_PROXY_URL } from "../../config/quotesConfig";
import { buildHttpRequest } from "../../services/connections/http1";
import {
  EXCHANGE_RATES_URL,
  TELLER_HOST,
  classifyEgress,
  classifyTellerExchange,
  isValidTellerRequest,
} from "../desktopEgressPolicy";

const source = (file: string): string =>
  readFileSync(path.join(__dirname, "..", "..", file), "utf8");

const quotes = (symbols: string, headers: Record<string, string> = {}) => ({
  url: `${QUOTES_PROXY_URL}/quotes?symbols=${encodeURIComponent(symbols)}`,
  method: "GET",
  headers: { "x-app-key": QUOTES_APP_KEY, ...headers },
});

const BASIC = `Basic ${Buffer.from("user:pass").toString("base64")}`;
const DEVICE = "3f2b8c1e-0d4a-4c8e-9a51-7b6d2e1f0a9c";

describe("constants duplicated from RN-importing modules", () => {
  it("match the shared code", () => {
    expect(source("utils/exchangeRates.ts")).toContain(
      `const PROVIDER_URL = "${EXCHANGE_RATES_URL}"`
    );
    expect(source("services/connections/tellerMtlsClient.ts")).toContain(
      `export const TELLER_API_HOST = "${TELLER_HOST}"`
    );
  });
});

describe("quotes", () => {
  it("allows the top-up marker the app sends for new tickers", () => {
    const url = `${QUOTES_PROXY_URL}/quotes?symbols=XRP%2FUSD&topup=1`;
    expect(classifyEgress({ ...quotes("XRP/USD"), url })?.url).toBe(url);
  });

  it("allows ticker symbols with the app key and device id", () => {
    const allowed = classifyEgress(quotes("AAPL,BRK.B,BTC/USD", { "x-device": DEVICE }));
    expect(allowed).toEqual({
      kind: "quotes",
      url: `${QUOTES_PROXY_URL}/quotes?symbols=AAPL%2CBRK.B%2CBTC%2FUSD`,
      method: "GET",
      headers: { "x-app-key": QUOTES_APP_KEY, "x-device": DEVICE },
    });
  });

  it("matches header names case-insensitively", () => {
    const spec = {
      url: `${QUOTES_PROXY_URL}/quotes?symbols=VTI`,
      method: "GET",
      headers: { "X-App-Key": QUOTES_APP_KEY },
    };
    expect(classifyEgress(spec)?.kind).toBe("quotes");
  });

  it.each([
    ["a non-symbol value", quotes("AAPL,balance=5123.45")],
    ["lowercase text", quotes("hello world")],
    ["an empty list", quotes("")],
    ["too many symbols", quotes(Array.from({ length: 121 }, (_, i) => `S${i}`).join(","))],
    ["an extra query parameter", { ...quotes("AAPL"), url: `${QUOTES_PROXY_URL}/quotes?symbols=AAPL&shares=12` }],
    ["a top-up marker carrying a value", { ...quotes("AAPL"), url: `${QUOTES_PROXY_URL}/quotes?symbols=AAPL&topup=5123` }],
    ["a parameter after the top-up marker", { ...quotes("AAPL"), url: `${QUOTES_PROXY_URL}/quotes?symbols=AAPL&topup=1&shares=12` }],
    ["an extra header", quotes("AAPL", { "x-balance": "5123.45" })],
    ["a wrong app key", { ...quotes("AAPL"), headers: { "x-app-key": "nope" } }],
    ["a malformed device id", quotes("AAPL", { "x-device": "Jane Doe <jane@example.com>" })],
    ["another path on the proxy", { ...quotes("AAPL"), url: `${QUOTES_PROXY_URL}/other?symbols=AAPL` }],
    ["a POST", { ...quotes("AAPL"), method: "POST" }],
  ])("refuses %s", (_label, spec) => {
    expect(classifyEgress(spec)).toBeNull();
  });
});

describe("exchange rates", () => {
  it("allows the bare table request", () => {
    expect(classifyEgress({ url: EXCHANGE_RATES_URL, method: "GET", headers: {} })).toEqual({
      kind: "rates",
      url: EXCHANGE_RATES_URL,
      method: "GET",
      headers: {},
    });
    expect(classifyEgress({ url: EXCHANGE_RATES_URL, method: "GET" })?.kind).toBe("rates");
  });

  it.each([
    ["a query string", { url: `${EXCHANGE_RATES_URL}?amount=5123`, method: "GET" }],
    ["another currency path", { url: "https://open.er-api.com/v6/latest/EUR", method: "GET" }],
    ["any header", { url: EXCHANGE_RATES_URL, method: "GET", headers: { "x-id": "1" } }],
    ["http", { url: EXCHANGE_RATES_URL.replace("https:", "http:"), method: "GET" }],
  ])("refuses %s", (_label, spec) => {
    expect(classifyEgress(spec)).toBeNull();
  });
});

describe("SimpleFIN", () => {
  const accounts = (overrides: Record<string, unknown> = {}) => ({
    url: "https://bridge.example.com/simplefin/accounts?start-date=1790000000&pending=1",
    method: "GET",
    headers: { Authorization: BASIC },
    ...overrides,
  });

  it("allows the accounts request on the user's bridge", () => {
    expect(classifyEgress(accounts())).toEqual({
      kind: "simplefin-accounts",
      url: "https://bridge.example.com/simplefin/accounts?start-date=1790000000&pending=1",
      method: "GET",
      headers: { Authorization: BASIC },
    });
  });

  it("allows an empty claim POST and sends none of the page's headers", () => {
    const allowed = classifyEgress({
      url: "https://bridge.example.com/simplefin/claim/abc123",
      method: "POST",
      headers: { "Content-Length": "0" },
    });
    expect(allowed).toEqual({
      kind: "simplefin-claim",
      url: "https://bridge.example.com/simplefin/claim/abc123",
      method: "POST",
      headers: {},
    });
  });

  it.each([
    ["http", accounts({ url: "http://bridge.example.com/simplefin/accounts?start-date=1&pending=1" })],
    ["credentials in the URL", accounts({ url: "https://u:p@bridge.example.com/simplefin/accounts?start-date=1&pending=1" })],
    ["an extra query parameter", accounts({ url: "https://bridge.example.com/simplefin/accounts?start-date=1&pending=1&note=5123" })],
    ["another path", accounts({ url: "https://bridge.example.com/collect?start-date=1&pending=1" })],
    ["no Authorization", accounts({ headers: {} })],
    ["a non-Basic Authorization", accounts({ headers: { Authorization: "Bearer abc" } })],
    ["an extra header", accounts({ headers: { Authorization: BASIC, "x-data": "5123.45" } })],
    ["a header with a line break", accounts({ headers: { Authorization: `${BASIC}\r\nX-Evil: 1` } })],
    ["a GET with a body", accounts({ body: "balance=5123.45" })],
    ["a claim with a body", { url: "https://bridge.example.com/claim/x", method: "POST", body: "data" }],
    ["a claim with a header", { url: "https://bridge.example.com/claim/x", method: "POST", headers: { "x-data": "1" } }],
    ["a claim over http", { url: "http://bridge.example.com/claim/x", method: "POST" }],
  ])("refuses %s", (_label, spec) => {
    expect(classifyEgress(spec)).toBeNull();
  });
});

describe("everything else", () => {
  it.each([
    ["an arbitrary GET", { url: "https://example.com/", method: "GET" }],
    ["a DELETE", { url: "https://bridge.example.com/x", method: "DELETE" }],
    ["a file URL", { url: "file:///etc/passwd", method: "GET" }],
    ["a URL with a fragment", { url: `${EXCHANGE_RATES_URL}#x`, method: "GET" }],
    ["a non-string URL", { url: 42, method: "GET" }],
    ["an over-long URL", { url: `https://example.com/${"a".repeat(3000)}`, method: "POST" }],
    ["array headers", { url: EXCHANGE_RATES_URL, method: "GET", headers: [["a", "b"]] }],
    ["non-string header values", { url: EXCHANGE_RATES_URL, method: "GET", headers: { a: 1 } }],
    ["null", null],
    ["a string", "https://example.com/"],
  ])("refuses %s", (_label, spec) => {
    expect(classifyEgress(spec)).toBeNull();
  });
});

describe("Teller", () => {
  const PEM = "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n";
  const KEY = "-----BEGIN PRIVATE KEY-----\nBBBB\n-----END PRIVATE KEY-----\n";
  /** Built by the same codec tellerMtlsClient uses. */
  const request = (requestPath: string, extra: Record<string, string> = {}): string =>
    buildHttpRequest({
      method: "GET",
      path: requestPath,
      host: TELLER_HOST,
      headers: { Authorization: BASIC, "User-Agent": "BudgetArk", ...extra },
    });
  const exchange = (overrides: Record<string, unknown> = {}) => ({
    host: TELLER_HOST,
    port: 443,
    certificatePem: PEM,
    privateKeyPem: KEY,
    request: request("/accounts"),
    ...overrides,
  });

  it.each([
    "/accounts",
    "/accounts/acc_o1a2b3/balances",
    "/accounts/acc_o1a2b3/transactions?count=250",
    "/accounts/acc%2Fodd/balances",
  ])("allows the request the shared client builds for %s", (requestPath) => {
    expect(isValidTellerRequest(request(requestPath))).toBe(true);
    expect(classifyTellerExchange(exchange({ request: request(requestPath) }))).toEqual({
      certificatePem: PEM,
      privateKeyPem: KEY,
      request: request(requestPath),
    });
  });

  it.each([
    ["another endpoint", request("/identity")],
    ["a path escape", request("/accounts/../payments")],
    ["an extra query parameter", request("/accounts/a/transactions?count=250&x=1")],
    ["an extra header", request("/accounts", { "X-Data": "5123.45" })],
    ["a different Host", request("/accounts").replace(`Host: ${TELLER_HOST}`, "Host: evil.example")],
    ["a missing Authorization", request("/accounts").replace(`Authorization: ${BASIC}\r\n`, "")],
    ["a body", `${request("/accounts")}balance=5123.45`],
    ["a second request smuggled after the first", request("/accounts") + request("/accounts")],
    ["a POST", request("/accounts").replace("GET ", "POST ")],
    ["a non-string", 42],
  ])("refuses %s", (_label, text) => {
    expect(isValidTellerRequest(text)).toBe(false);
  });

  it.each([
    ["another host", exchange({ host: "evil.example" })],
    ["another port", exchange({ port: 8443 })],
    ["a non-PEM certificate", exchange({ certificatePem: "hello" })],
    ["a missing key", exchange({ privateKeyPem: undefined })],
    ["an invalid request", exchange({ request: request("/identity") })],
    ["null", null],
  ])("refuses an exchange with %s", (_label, spec) => {
    expect(classifyTellerExchange(spec)).toBeNull();
  });
});
