/**
 * BudgetArk - quotes service tests
 * File: src/services/__tests__/quotesService.test.ts
 *
 * Pins what leaves the device when a newly added ticker is priced between
 * daily refreshes (only that ticker), and that doing so never moves the
 * daily window, whether the Worker answers or refuses.
 */
import { refreshQuotes } from "../quotesService";
import type { QuoteCache } from "../../storage/quoteCacheStorage";

let mockCache: QuoteCache;
let mockHoldings: { id: string; symbol: string; shares: number }[];

jest.mock("../../storage/deviceIdStorage", () => ({ getDeviceId: async () => "device-1" }));
jest.mock("../../storage/holdingsStorage", () => ({
  getHoldings: async () => mockHoldings,
  updateHolding: async () => undefined,
}));
jest.mock("../../storage/quoteCacheStorage", () => ({
  getQuoteCache: async () => mockCache,
  saveQuoteCache: async (next: QuoteCache) => {
    mockCache = next;
  },
}));

const NOW = Date.parse("2026-12-23T12:00:00.000Z");
const EARLIER = "2026-12-23T09:00:00.000Z";
const quote = (price: number) => ({ price, asOf: EARLIER });
const realFetch = global.fetch;
let fetchMock: jest.Mock;

const reply = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue({ status, ok: status === 200, json: async () => body });
const requestedQuery = () => new URL(fetchMock.mock.calls[0][0]).searchParams;

beforeEach(() => {
  mockCache = { quotes: { VTI: quote(300) }, lastFetchedAt: EARLIER };
  mockHoldings = [
    { id: "1", symbol: "VTI", shares: 1 },
    { id: "2", symbol: "XRP/USD", shares: 7 },
  ];
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

it("tops up only the new ticker and keeps the daily stamp", async () => {
  reply(200, { quotes: { "XRP/USD": quote(2) } });
  const result = await refreshQuotes({ force: true, now: NOW });

  expect(requestedQuery().get("symbols")).toBe("XRP/USD");
  expect(requestedQuery().get("topup")).toBe("1");
  expect(result).toMatchObject({ outcome: "updated", unpriced: [] });
  expect(mockCache.quotes.VTI.price).toBe(300);
  expect(mockCache.quotes["XRP/USD"].price).toBe(2);
  expect(mockCache.lastFetchedAt).toBe(EARLIER);
});

it("leaves the daily stamp alone when a top-up is refused", async () => {
  reply(429, { error: "rate_limited" });
  expect((await refreshQuotes({ force: true, now: NOW })).outcome).toBe("top-up-refused");
  expect(mockCache.lastFetchedAt).toBe(EARLIER);
});

it("sends every ticker, unmarked, on the daily refresh and stamps it", async () => {
  mockCache = { ...mockCache, lastFetchedAt: "2026-12-22T09:00:00.000Z" };
  reply(200, { quotes: { VTI: quote(301) } });
  const result = await refreshQuotes({ now: NOW });

  expect(requestedQuery().get("symbols")).toBe("VTI,XRP/USD");
  expect(requestedQuery().has("topup")).toBe(false);
  expect(result.unpriced).toEqual(["XRP/USD"]);
  expect(mockCache.lastFetchedAt).toBe(new Date(NOW).toISOString());
});

it("makes no call inside the window without a tap", async () => {
  expect((await refreshQuotes({ now: NOW })).outcome).toBe("fresh");
  expect(fetchMock).not.toHaveBeenCalled();
});
