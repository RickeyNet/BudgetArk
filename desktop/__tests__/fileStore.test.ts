/**
 * Desktop file store: sealed-values-only, per-key files, atomic replace.
 * Runs against a real temp directory - the behaviour under test is the
 * filesystem behaviour.
 */
import { mkdtemp, readdir, readFile, rm, stat } from "fs/promises";
import os from "os";
import path from "path";
import { FileStore, InvalidStorageKeyError } from "../main/fileStore";
import { PlaintextWriteRefusedError } from "../../src/platform/desktopStoragePolicy";

const SEALED = "__ENCV3__:abcdef.payload";
let dir: string;
let store: FileStore;

beforeEach(async () => {
  dir = path.join(await mkdtemp(path.join(os.tmpdir(), "budgetark-store-")), "storage");
  store = new FileStore(dir);
});

afterEach(async () => {
  await rm(path.dirname(dir), { recursive: true, force: true });
});

describe("FileStore", () => {
  it("returns null for a key that was never written", async () => {
    expect(await store.getItem("@budgetark_debts")).toBeNull();
  });

  it("round-trips a sealed value and overwrites it", async () => {
    await store.setItem("@budgetark_debts", SEALED);
    expect(await store.getItem("@budgetark_debts")).toBe(SEALED);
    await store.setItem("@budgetark_debts", SEALED + "2");
    expect(await store.getItem("@budgetark_debts")).toBe(SEALED + "2");
  });

  it("refuses plaintext and leaves the previous value in place", async () => {
    await store.setItem("@budgetark_debts", SEALED);
    await expect(
      store.setItem("@budgetark_debts", '{"balance":5000}')
    ).rejects.toBeInstanceOf(PlaintextWriteRefusedError);
    expect(await store.getItem("@budgetark_debts")).toBe(SEALED);
  });

  it("refuses plaintext before creating anything on disk", async () => {
    await expect(store.setItem("@budgetark_debts", "plain")).rejects.toBeInstanceOf(
      PlaintextWriteRefusedError
    );
    await expect(stat(dir)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("refusal messages never include the key or the value", async () => {
    const error = await store
      .setItem("@budgetark_debts", "Car Loan 5000")
      .catch((e: Error) => e);
    expect((error as Error).message).not.toMatch(/budgetark_debts|Car Loan|5000/);
  });

  it("keeps traversal-shaped keys inside the store directory", async () => {
    const key = "../../outside";
    await store.setItem(key, SEALED);
    expect(await store.getItem(key)).toBe(SEALED);
    const names = await readdir(dir);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^[0-9a-f]+\.val$/);
    expect(await readdir(path.dirname(dir))).toEqual(["storage"]);
  });

  it("keeps keys that differ only by case apart", async () => {
    await store.setItem("@budgetark_A", SEALED + "upper");
    await store.setItem("@budgetark_a", SEALED + "lower");
    expect(await store.getItem("@budgetark_A")).toBe(SEALED + "upper");
    expect(await store.getItem("@budgetark_a")).toBe(SEALED + "lower");
  });

  it("rejects empty, oversized and non-string keys", async () => {
    await expect(store.getItem("")).rejects.toBeInstanceOf(InvalidStorageKeyError);
    await expect(store.getItem("k".repeat(121))).rejects.toBeInstanceOf(
      InvalidStorageKeyError
    );
    await expect(store.setItem(42 as unknown as string, SEALED)).rejects.toBeInstanceOf(
      InvalidStorageKeyError
    );
    await expect(
      store.getItem({ toString: () => "x" } as unknown as string)
    ).rejects.toBeInstanceOf(InvalidStorageKeyError);
  });

  it("removes a key, and removing a missing key is not an error", async () => {
    await store.setItem("@budgetark_debts", SEALED);
    await store.removeItem("@budgetark_debts");
    expect(await store.getItem("@budgetark_debts")).toBeNull();
    await expect(store.removeItem("@budgetark_debts")).resolves.toBeUndefined();
  });

  it("leaves no temp files behind and writes owner-only files", async () => {
    await store.setItem("@budgetark_debts", SEALED);
    await store.multiSet([
      ["@budgetark_a", SEALED],
      ["@budgetark_b", SEALED],
    ]);
    const names = await readdir(dir);
    expect(names.filter((n) => n.endsWith(".tmp"))).toEqual([]);
    expect(names).toHaveLength(3);
    if (process.platform !== "win32") {
      expect((await stat(dir)).mode & 0o777).toBe(0o700);
      for (const name of names) {
        expect((await stat(path.join(dir, name))).mode & 0o777).toBe(0o600);
      }
    }
  });

  it("multiSet writes every pair", async () => {
    await store.multiSet([
      ["@budgetark_a", SEALED + "a"],
      ["@budgetark_b", SEALED + "b"],
    ]);
    expect(await store.getItem("@budgetark_a")).toBe(SEALED + "a");
    expect(await store.getItem("@budgetark_b")).toBe(SEALED + "b");
  });

  it("multiSet with one plaintext pair writes none of them", async () => {
    await store.setItem("@budgetark_a", SEALED + "old");
    await expect(
      store.multiSet([
        ["@budgetark_a", SEALED + "new"],
        ["@budgetark_b", "plaintext"],
      ])
    ).rejects.toBeInstanceOf(PlaintextWriteRefusedError);
    expect(await store.getItem("@budgetark_a")).toBe(SEALED + "old");
    expect(await store.getItem("@budgetark_b")).toBeNull();
  });

  it("stores the value bytes unchanged", async () => {
    const value = SEALED + "ünïcödé/+=";
    await store.setItem("@budgetark_debts", value);
    const [name] = await readdir(dir);
    expect(await readFile(path.join(dir, name), "utf8")).toBe(value);
  });

  it("allows the one plaintext marker, and only with its fixed value", async () => {
    const marker = "@budgetark_master_key_device_only";
    await store.setItem(marker, "1");
    expect(await store.getItem(marker)).toBe("1");
    await expect(store.setItem(marker, "anything else")).rejects.toBeInstanceOf(
      PlaintextWriteRefusedError
    );
  });
});
