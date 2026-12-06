/**
 * BudgetArk - net worth attribution tests
 * File: src/utils/__tests__/netWorthAttribution.test.ts
 *
 * Guards the Bridge's "What moved it" split: the three parts always add up
 * to the net-worth change, a share purchase inside the window is never read
 * as a market gain, missing price history degrades to "no market line"
 * instead of a wrong one, and the stored price history is repaired
 * fail-closed.
 */
import { makeHolding, makeNetWorthSnapshot } from "../../__tests__/fixtures";
import {
  MAX_PRICE_POINTS_PER_SYMBOL,
  computeNetWorthAttribution,
  sanitizeQuotePriceHistory,
  upsertQuotePrices,
  type QuotePriceHistory,
} from "../netWorthAttribution";

const snap = (dayKey: string, totalAssets: number, totalDebt: number) =>
  makeNetWorthSnapshot({
    dayKey,
    capturedAt: `${dayKey}T12:00:00`,
    totalAssets,
    totalDebt,
    netWorth: totalAssets - totalDebt,
  });

const quote = (price: number) => ({ price, asOf: "2026-06-01T00:00:00.000Z" });

describe("upsertQuotePrices", () => {
  it("records one point per held symbol per day, replacing a same-day capture", () => {
    let history = upsertQuotePrices({}, { VTI: quote(100) }, ["vti"], "2026-06-01");
    history = upsertQuotePrices(history, { VTI: quote(101) }, ["VTI"], "2026-06-01");
    history = upsertQuotePrices(history, { VTI: quote(103) }, ["VTI"], "2026-06-02");
    expect(history).toEqual({
      VTI: [
        { dayKey: "2026-06-01", price: 101 },
        { dayKey: "2026-06-02", price: 103 },
      ],
    });
  });

  it("skips symbols with no usable price and keeps their earlier points", () => {
    const before: QuotePriceHistory = { VTI: [{ dayKey: "2026-06-01", price: 100 }] };
    const after = upsertQuotePrices(
      before,
      { VTI: quote(Number.NaN), BAD: quote(0) },
      ["VTI", "BAD", "not a symbol!"],
      "2026-06-02",
    );
    expect(after).toEqual(before);
  });

  it("keeps a symbol that is not in today's list, until it goes stale", () => {
    const before: QuotePriceHistory = { VTI: [{ dayKey: "2026-06-01", price: 100 }] };
    expect(upsertQuotePrices(before, {}, [], "2026-06-10")).toEqual(before);
    expect(upsertQuotePrices(before, {}, [], "2027-12-01")).toEqual({});
  });

  it("caps each symbol's history", () => {
    let history: QuotePriceHistory = {};
    for (let day = 1; day <= 5; day++) {
      history = upsertQuotePrices(
        history,
        { VTI: quote(day) },
        ["VTI"],
        `2026-06-0${day}`,
        3,
      );
    }
    expect(history.VTI.map((p) => p.dayKey)).toEqual([
      "2026-06-03",
      "2026-06-04",
      "2026-06-05",
    ]);
    expect(MAX_PRICE_POINTS_PER_SYMBOL).toBeGreaterThanOrEqual(366);
  });
});

describe("sanitizeQuotePriceHistory", () => {
  it("rejects anything that is not a symbol-keyed object", () => {
    expect(sanitizeQuotePriceHistory(null)).toEqual({});
    expect(sanitizeQuotePriceHistory([])).toEqual({});
    expect(sanitizeQuotePriceHistory("x")).toEqual({});
  });

  it("drops malformed symbols, days and prices, and sorts what is left", () => {
    expect(
      sanitizeQuotePriceHistory({
        VTI: [
          { dayKey: "2026-06-02", price: 102 },
          { dayKey: "2026-06-01", price: 100 },
          { dayKey: "June 3", price: 104 },
          { dayKey: "2026-06-04", price: -1 },
          { dayKey: "2026-06-05", price: "106" },
          null,
        ],
        vti: [{ dayKey: "2026-06-01", price: 1 }],
        "bad symbol": [{ dayKey: "2026-06-01", price: 1 }],
        AAPL: "nope",
        MSFT: [],
      }),
    ).toEqual({
      VTI: [
        { dayKey: "2026-06-01", price: 100 },
        { dayKey: "2026-06-02", price: 102 },
      ],
    });
  });
});

describe("computeNetWorthAttribution", () => {
  const prices: QuotePriceHistory = {
    VTI: [
      { dayKey: "2026-05-01", price: 100 },
      { dayKey: "2026-05-15", price: 104 },
      { dayKey: "2026-05-31", price: 110 },
    ],
  };
  const holding = makeHolding({
    symbol: "VTI",
    shares: 10,
    createdAt: "2026-01-01T12:00:00",
  });

  it("returns null when both ends are the same day", () => {
    expect(
      computeNetWorthAttribution({
        start: snap("2026-05-01", 1000, 0),
        end: snap("2026-05-01", 1200, 0),
        holdings: [],
        priceHistory: {},
      }),
    ).toBeNull();
  });

  it("splits a change into market, debt and added, summing to the total", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 2000),
      end: snap("2026-05-31", 5600, 1700),
      holdings: [holding],
      priceHistory: prices,
    })!;
    expect(result.total).toBe(900);
    expect(result.market).toBe(100); // 10 shares x (110 - 100)
    expect(result.debt).toBe(300);
    expect(result.added).toBe(500);
    expect(result.market! + result.debt + result.added).toBe(result.total);
    expect(result.hasDebt).toBe(true);
    expect(result.marketSinceDayKey).toBeNull();
    expect(result.marketPending).toBe(false);
  });

  it("shows a market drop hiding real saving", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 0),
      end: snap("2026-05-31", 4900, 0),
      holdings: [makeHolding({ symbol: "VTI", shares: 50, createdAt: "2026-01-01T12:00:00" })],
      priceHistory: {
        VTI: [
          { dayKey: "2026-05-01", price: 100 },
          { dayKey: "2026-05-31", price: 90 },
        ],
      },
    })!;
    expect(result.total).toBe(-100);
    expect(result.market).toBe(-500);
    expect(result.added).toBe(400);
    expect(result.hasDebt).toBe(false);
  });

  it("counts a position bought inside the window from the day it was added", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 0),
      end: snap("2026-05-31", 6100, 0),
      holdings: [{ ...holding, createdAt: "2026-05-15T12:00:00" }],
      priceHistory: prices,
    })!;
    // Bought at 104, now 110: 60 of market, the other 1,040 is the purchase.
    expect(result.market).toBe(60);
    expect(result.added).toBe(1040);
  });

  it("uses the last price on or before each end of the window", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-10", 5000, 0),
      end: snap("2026-05-20", 5040, 0),
      holdings: [holding],
      priceHistory: prices,
    })!;
    // Start falls back to May 1 (100), end to May 15 (104).
    expect(result.market).toBe(40);
    expect(result.added).toBe(0);
  });

  it("counts from the first recorded price when history starts late, and says so", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-04-01", 5000, 0),
      end: snap("2026-05-31", 5500, 0),
      holdings: [holding],
      priceHistory: prices,
    })!;
    expect(result.market).toBe(100);
    expect(result.marketSinceDayKey).toBe("2026-05-01");
    expect(result.added).toBe(400);
  });

  it("omits the market line until a holding has two days of prices", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 0),
      end: snap("2026-05-31", 5500, 0),
      holdings: [holding],
      priceHistory: { VTI: [{ dayKey: "2026-05-31", price: 110 }] },
    })!;
    expect(result.market).toBeNull();
    expect(result.marketPending).toBe(true);
    expect(result.added).toBe(500);
  });

  it("has no market line and nothing pending without ticker holdings", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 1000),
      end: snap("2026-05-31", 5200, 1100),
      holdings: [makeHolding({ symbol: "", shares: 0, manualValue: 3000 })],
      priceHistory: prices,
    })!;
    expect(result.market).toBeNull();
    expect(result.marketPending).toBe(false);
    expect(result.debt).toBe(-100);
    expect(result.added).toBe(200);
    expect(result.debt + result.added).toBe(result.total);
  });

  it("scales a proxy-tracked fund by its anchor, and holds it flat without one", () => {
    const base = {
      symbol: "VTI",
      shares: 0,
      anchorValue: 2000,
      createdAt: "2026-01-01T12:00:00",
    };
    const anchored = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 0),
      end: snap("2026-05-31", 5200, 0),
      holdings: [makeHolding({ ...base, anchorPrice: 100 })],
      priceHistory: prices,
    })!;
    expect(anchored.market).toBe(200); // 2000 x (110 - 100) / 100

    const unanchored = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 0),
      end: snap("2026-05-31", 5200, 0),
      holdings: [makeHolding(base)],
      priceHistory: prices,
    })!;
    expect(unanchored.market).toBeNull();
    expect(unanchored.added).toBe(200);
  });

  it("converts a ticker's move into the display currency", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 50000, 0),
      end: snap("2026-05-31", 51000, 0),
      holdings: [holding],
      priceHistory: prices,
      opts: { displayCurrency: "SEK", rates: { USD: 1, SEK: 10 } },
    })!;
    expect(result.market).toBeCloseTo(1000);
    expect(result.added).toBeCloseTo(0);
  });

  it("ignores deleted holdings", () => {
    const result = computeNetWorthAttribution({
      start: snap("2026-05-01", 5000, 0),
      end: snap("2026-05-31", 5500, 0),
      holdings: [{ ...holding, deletedAt: "2026-05-20T12:00:00" }],
      priceHistory: prices,
    })!;
    expect(result.market).toBeNull();
    expect(result.marketPending).toBe(false);
  });
});
