/**
 * End-to-end check of scheduled backups on desktop, with only the OS edges
 * faked: the REAL autoBackupStore and encryptedStorage, on the desktop
 * crypto and file-system stand-ins, writing through the REAL main-process
 * DocumentStore into a temp folder.
 *
 * It pins the property the design depends on: what autoBackupStore hands
 * to the file system is a sealed envelope the document store accepts, and
 * the plaintext export never appears on disk.
 */
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";
import { DocumentStore } from "../main/documentStore";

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
jest.mock("react-native-quick-crypto", () => ({
  __esModule: true,
  default: require("../../src/platform/web/quickCryptoWebShim").default,
}));
jest.mock("expo-file-system", () => require("../../src/platform/web/fileSystem"));

declare const global: { __DEV__?: boolean; budgetarkDesktop?: unknown };
global.__DEV__ = false;

const EXPORT_JSON = JSON.stringify({
  debts: [{ name: "Car Loan At Example Bank", balance: 5123.45 }],
});

let base: string;
let root: string;

// encryptedStorage guards each native call with a 5s timeout timer it never
// clears; fake those so they cannot hold the Jest worker open.
beforeAll(() => {
  jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask", "Date"] });
});
afterAll(() => {
  jest.useRealTimers();
});

beforeEach(() => {
  mockDisk.clear();
  mockVault.clear();
  mockVaultBroken = false;
  jest.resetModules();
  base = mkdtempSync(path.join(os.tmpdir(), "budgetark-autobackup-"));
  root = path.join(base, "documents");
  const documents = new DocumentStore(root);
  global.budgetarkDesktop = {
    bridgeVersion: 1,
    platform: "linux",
    documents: {
      stat: (target: unknown) => documents.stat(target),
      list: (target: unknown) => documents.list(target),
      makeDirectory: (target: unknown) => documents.makeDirectory(target),
      read: (target: unknown) => documents.read(target),
      write: (target: unknown, value: unknown) => documents.write(target, value),
      remove: (target: unknown) => documents.remove(target),
    },
  };
});

afterEach(() => {
  delete global.budgetarkDesktop;
  rmSync(base, { recursive: true, force: true });
});

describe("auto-backups on desktop", () => {
  it("writes a sealed file, lists it, and reads it back", async () => {
    const store = require("../../src/services/autoBackup/autoBackupStore");
    expect(await store.listAutoBackups()).toEqual([]);

    const info = await store.writeAutoBackup(EXPORT_JSON);
    const onDisk = readdirSync(path.join(root, "autobackups"));
    expect(onDisk).toEqual([info.name]);

    const raw = readFileSync(path.join(root, "autobackups", info.name), "utf8");
    expect(raw.startsWith("__ENCV3__:")).toBe(true);
    expect(raw).not.toContain("Car Loan");
    expect(raw).not.toContain("5123.45");

    const listed = await store.listAutoBackups();
    expect(listed).toEqual([
      { name: info.name, timestampMs: info.timestampMs, sizeBytes: raw.length },
    ]);
    expect(await store.readAutoBackupJson(info.name)).toBe(EXPORT_JSON);
  });

  it("keeps safety copies alongside scheduled ones and clears them all", async () => {
    const store = require("../../src/services/autoBackup/autoBackupStore");
    await store.writeAutoBackup(EXPORT_JSON, "scheduled");
    await store.writeAutoBackup(EXPORT_JSON, "safety");
    expect((await store.listAutoBackups()).length).toBe(2);
    await store.clearAllAutoBackups();
    expect(await store.listAutoBackups()).toEqual([]);
    expect(readdirSync(root)).toEqual([]);
  });

  it("returns null for a tampered file", async () => {
    const store = require("../../src/services/autoBackup/autoBackupStore");
    const info = await store.writeAutoBackup(EXPORT_JSON);
    const file = path.join(root, "autobackups", info.name);
    const raw = readFileSync(file, "utf8");
    // Swap the second-to-last character for a different one; deciding by
    // the character being replaced, so the file always actually changes.
    const target = raw.at(-2);
    const flipped = raw.slice(0, -2) + (target === "A" ? "B" : "A") + raw.slice(-1);
    expect(flipped).not.toBe(raw);
    writeFileSync(file, flipped);
    expect(await store.readAutoBackupJson(info.name)).toBeNull();
  });

  it("writes nothing when the key store is unavailable", async () => {
    mockVaultBroken = true;
    const store = require("../../src/services/autoBackup/autoBackupStore");
    await expect(store.writeAutoBackup(EXPORT_JSON)).rejects.toThrow(
      "Secure keystore unavailable"
    );
    expect(existsSync(root)).toBe(false);
  });
});
