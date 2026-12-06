/**
 * Desktop write policy: only sealed envelopes reach the disk.
 *
 * The second half runs the REAL encryptedStorage against the policy, so the
 * prefix duplicated in desktopStoragePolicy.ts cannot drift from the one
 * encryptedStorage writes: a future format change fails here until the
 * desktop policy is updated with it.
 */
const mockDisk = new Map<string, string>();
const mockVault = new Map<string, string>();
let mockVaultBroken = false;

jest.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: "web" },
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockDisk.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockDisk.set(key, value),
    removeItem: async (key: string) => void mockDisk.delete(key),
    multiSet: async (pairs: [string, string][]) =>
      pairs.forEach(([key, value]) => mockDisk.set(key, value)),
  },
}));
jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: async (key: string) => {
    if (mockVaultBroken) throw new Error("vault unavailable");
    return mockVault.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => {
    if (mockVaultBroken) throw new Error("vault unavailable");
    mockVault.set(key, value);
  },
  deleteItemAsync: async (key: string) => void mockVault.delete(key),
}));

// eslint-disable-next-line import/first -- after the native-module mocks
import {
  MAX_STORAGE_KEY_LENGTH,
  MAX_STORAGE_VALUE_LENGTH,
  isValidStorageKey,
  isWritableDesktopValue,
} from "../desktopStoragePolicy";

declare const global: { __DEV__?: boolean };
global.__DEV__ = false;

describe("isWritableDesktopValue", () => {
  it("accepts a sealed V3 envelope", () => {
    expect(isWritableDesktopValue("@budgetark_debts", "__ENCV3__:hmac.payload")).toBe(true);
  });

  it("refuses plaintext, legacy envelopes, a bare prefix and non-strings", () => {
    for (const value of [
      '{"balance":5000}',
      "",
      "1",
      "__ENCV3__:",
      "__ENCV2__:legacy",
      "__ENC__:legacy",
      " __ENCV3__:leading-space",
      null,
      undefined,
      42,
      { toString: () => "__ENCV3__:x" },
    ]) {
      expect(isWritableDesktopValue("@budgetark_debts", value)).toBe(false);
    }
  });

  it("allows the device-only marker only as the literal flag", () => {
    const marker = "@budgetark_master_key_device_only";
    expect(isWritableDesktopValue(marker, "1")).toBe(true);
    expect(isWritableDesktopValue(marker, "0")).toBe(false);
    expect(isWritableDesktopValue(marker, '{"balance":5000}')).toBe(false);
    // A sealed value under the marker key is not the flag either.
    expect(isWritableDesktopValue(marker, "__ENCV3__:hmac.payload")).toBe(false);
  });

  it("refuses values over the size ceiling", () => {
    const huge = "__ENCV3__:" + "a".repeat(MAX_STORAGE_VALUE_LENGTH);
    expect(isWritableDesktopValue("@budgetark_debts", huge)).toBe(false);
  });
});

describe("isValidStorageKey", () => {
  it("accepts ordinary keys and rejects empty, oversized and non-string ones", () => {
    expect(isValidStorageKey("@budgetark_debts")).toBe(true);
    expect(isValidStorageKey("k".repeat(MAX_STORAGE_KEY_LENGTH))).toBe(true);
    expect(isValidStorageKey("k".repeat(MAX_STORAGE_KEY_LENGTH + 1))).toBe(false);
    expect(isValidStorageKey("")).toBe(false);
    expect(isValidStorageKey(null)).toBe(false);
    expect(isValidStorageKey(["@budgetark_debts"])).toBe(false);
  });
});

describe("policy vs the real encryptedStorage", () => {
  // encryptedStorage guards each native call with a 5s timeout timer it
  // never clears; fake those so they cannot hold the Jest worker open.
  beforeAll(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });
  });
  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    mockDisk.clear();
    mockVault.clear();
    mockVaultBroken = false;
    jest.resetModules();
  });

  it("accepts everything encryptedStorage writes when the key store works", async () => {
    const storage = require("../../storage/encryptedStorage");
    await storage.setItem("@budgetark_debts", '[{"name":"Car Loan","balance":5000}]');
    await storage.setItem("@budgetark_secret", "token", { requireEncryption: true });
    await storage.multiSet([
      ["@budgetark_a", "{}"],
      ["@budgetark_b", "[]"],
    ]);
    // Let the fire-and-forget marker write land.
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockDisk.size).toBeGreaterThanOrEqual(4);
    for (const [key, value] of mockDisk) {
      expect([key, isWritableDesktopValue(key, value)]).toEqual([key, true]);
    }
    expect(await storage.getItem("@budgetark_debts")).toContain("Car Loan");
  });

  it("refuses what encryptedStorage falls back to when the key store is broken", async () => {
    // The phone-era plaintext fallback - exactly the write desktop blocks.
    mockVaultBroken = true;
    const storage = require("../../storage/encryptedStorage");
    await storage.setItem("@budgetark_debts", '[{"name":"Car Loan","balance":5000}]');
    const fallback = mockDisk.get("@budgetark_debts");
    expect(fallback).toContain("Car Loan");
    expect(isWritableDesktopValue("@budgetark_debts", fallback)).toBe(false);
  });

  it("every storage key the app defines fits the key length limit", () => {
    const { readdirSync, readFileSync } = require("fs");
    const { join } = require("path");
    const dir = join(__dirname, "..", "..", "storage");
    const keys = new Set<string>();
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".ts")) continue;
      const source = readFileSync(join(dir, file), "utf8");
      for (const match of source.matchAll(/["'`](@budgetark_[A-Za-z0-9_]+)/g)) {
        keys.add(match[1]);
      }
    }
    expect(keys.size).toBeGreaterThan(20);
    for (const key of keys) {
      // Leaves room for per-record suffixes appended at runtime.
      expect(key.length).toBeLessThanOrEqual(MAX_STORAGE_KEY_LENGTH - 50);
    }
  });
});
