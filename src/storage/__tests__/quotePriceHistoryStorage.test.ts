/**
 * BudgetArk - quote price history storage tests
 * File: src/storage/__tests__/quotePriceHistoryStorage.test.ts
 *
 * Guards the device-local daily price history behind the Bridge's "What
 * moved it" split: a capture upserts one price per held symbol for its day,
 * a corrupt stored blob reads back empty and is replaced on the next
 * capture rather than throwing, and clear removes the key.
 */
import {
  clearQuotePriceHistory,
  getQuotePriceHistory,
  recordQuotePrices,
} from "../quotePriceHistoryStorage";

let mockStore: Map<string, string>;

jest.mock("../encryptedStorage", () => ({
  getItem: jest.fn(async (k: string) => (mockStore.has(k) ? mockStore.get(k)! : null)),
  removeItem: jest.fn(async (k: string) => {
    mockStore.delete(k);
  }),
  updateItem: jest.fn(
    async (k: string, updater: (current: string | null) => string | null) => {
      const next = updater(mockStore.has(k) ? mockStore.get(k)! : null);
      if (next !== null) mockStore.set(k, next);
    }
  ),
}));

const KEY = "@budgetark_quote_price_history";
const quote = (price: number) => ({ price, asOf: "2026-06-01T00:00:00.000Z" });

beforeEach(() => {
  mockStore = new Map();
});

it("records a day's prices and reads them back", async () => {
  await recordQuotePrices({ VTI: quote(100) }, ["VTI"], "2026-06-01T12:00:00");
  await recordQuotePrices({ VTI: quote(105) }, ["VTI"], "2026-06-02T12:00:00");
  expect(await getQuotePriceHistory()).toEqual({
    VTI: [
      { dayKey: "2026-06-01", price: 100 },
      { dayKey: "2026-06-02", price: 105 },
    ],
  });
});

it("reads a corrupt blob as empty and replaces it on the next capture", async () => {
  mockStore.set(KEY, "{not json");
  expect(await getQuotePriceHistory()).toEqual({});
  const result = await recordQuotePrices({ VTI: quote(100) }, ["VTI"], "2026-06-01T12:00:00");
  expect(result).toEqual({ VTI: [{ dayKey: "2026-06-01", price: 100 }] });
  expect(JSON.parse(mockStore.get(KEY)!)).toEqual(result);
});

it("clears the history", async () => {
  await recordQuotePrices({ VTI: quote(100) }, ["VTI"], "2026-06-01T12:00:00");
  await clearQuotePriceHistory();
  expect(await getQuotePriceHistory()).toEqual({});
});
