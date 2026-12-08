/**
 * Reset All Data must cover every storage key. Twice a new key (holdings,
 * then bank connections) silently survived a reset because adding it to
 * RESET_KEYS was a step someone had to remember. This scans the source for
 * every `@budgetark_*` key and requires each one to be decided: wiped by
 * clearAllData (RESET_KEYS), wiped elsewhere in the reset flow
 * (CLEARED_ELSEWHERE_ON_RESET), or kept on purpose (KEPT_ON_RESET, with a
 * reason). Then it checks the wiping really happens.
 * Storage is mocked with an in-memory map; everything else runs real.
 */
import fs from "node:fs";
import path from "node:path";
import {
  clearAllData,
  RESET_KEYS,
  KEPT_ON_RESET,
  CLEARED_ELSEWHERE_ON_RESET,
} from "../debtStorage";
import { clearPairingState } from "../../sync/pairingStorage";
import { deleteAccount } from "../userStorage";

let mockStore: Map<string, string>;

jest.mock("../encryptedStorage", () => ({
  getItem: jest.fn(async (k: string) => (mockStore.has(k) ? mockStore.get(k) : null)),
  setItem: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
  removeItem: jest.fn(async (k: string) => {
    mockStore.delete(k);
  }),
  multiRemove: jest.fn(async (keys: string[]) => {
    for (const k of keys) mockStore.delete(k);
  }),
  multiSet: jest.fn(async (pairs: [string, string][]) => {
    for (const [k, v] of pairs) mockStore.set(k, v);
  }),
}));

jest.mock("../../utils/uuid", () => ({ generateUUID: () => "uuid-test" }));

beforeEach(() => {
  mockStore = new Map();
});

const ROOT = path.resolve(__dirname, "../../..");
const KEY_LITERAL = /["'`](@budgetark_[A-Za-z0-9_]+)["'`]/g;

/** Every storage key named in app source (tests excluded). */
function keysInSource(): Set<string> {
  const keys = new Set<string>();
  const files: string[] = [path.join(ROOT, "App.tsx")];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "__tests__") walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push(full);
      }
    }
  };
  walk(path.join(ROOT, "src"));
  for (const file of files) {
    for (const m of fs.readFileSync(file, "utf8").matchAll(KEY_LITERAL)) keys.add(m[1]);
  }
  return keys;
}

const reset = new Set<string>(RESET_KEYS);
const kept = Object.keys(KEPT_ON_RESET);
const elsewhere = Object.keys(CLEARED_ELSEWHERE_ON_RESET);

describe("Reset All Data covers every storage key", () => {
  const source = keysInSource();

  it("finds the keys (sanity: the scan works)", () => {
    expect(source.size).toBeGreaterThan(50);
    expect(source.has("@budgetark_holdings")).toBe(true);
  });

  it("decides every key: reset, cleared elsewhere, or kept with a reason", () => {
    const undecided = [...source].filter(
      (k) => !reset.has(k) && !(k in KEPT_ON_RESET) && !(k in CLEARED_ELSEWHERE_ON_RESET)
    );
    // A key listed here survives Reset All Data. Add it to RESET_KEYS in
    // storage/debtStorage.ts - or, only for a cosmetic preference, device
    // identity or app bookkeeping, to KEPT_ON_RESET with the reason.
    expect(undecided.sort()).toEqual([]);
  });

  it("puts each key in exactly one list", () => {
    const all = [...reset, ...kept, ...elsewhere];
    const dupes = all.filter((k, i) => all.indexOf(k) !== i);
    expect(dupes).toEqual([]);
  });

  it("lists no key that the source no longer uses", () => {
    const stale = [...reset, ...kept, ...elsewhere].filter((k) => !source.has(k));
    expect(stale).toEqual([]);
  });

  it("gives every kept key a reason", () => {
    expect(kept.filter((k) => !KEPT_ON_RESET[k].trim())).toEqual([]);
  });
});

describe("the reset flow wipes what it claims", () => {
  it("clearAllData wipes RESET_KEYS and leaves only the other lists", async () => {
    for (const k of [...reset, ...kept, ...elsewhere]) mockStore.set(k, "{}");
    await clearAllData();
    expect([...mockStore.keys()].sort()).toEqual([...kept, ...elsewhere].sort());
  });

  it("clearPairingState and deleteAccount wipe the keys credited to them", async () => {
    for (const k of elsewhere) mockStore.set(k, "{}");
    await clearPairingState();
    await deleteAccount();
    expect(elsewhere.filter((k) => mockStore.has(k))).toEqual([]);
  });
});
