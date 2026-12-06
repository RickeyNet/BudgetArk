/**
 * Desktop key store: the master key is only ever written wrapped by a real
 * OS secret store, and every doubtful state refuses instead of degrading.
 * safeStorage is faked; the "v11"/"v10" tags mirror what Chromium emits on
 * Linux for a keyring-held key versus its hardcoded password.
 */
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from "fs/promises";
import os from "os";
import path from "path";
import {
  KeyStore,
  KeyStoreCorruptError,
  KeyStoreUnavailableError,
  assertKeyStoreUsable,
  linuxPasswordStoreSwitch,
  type SafeStorageLike,
} from "../main/keyStore";

const ALIAS = "budgetark_encryption_key";
const KEY = "ab".repeat(32);

type FakeOptions = {
  available?: boolean;
  backend?: string;
  tag?: string;
  shouldReEncrypt?: boolean;
};

const fakeSafe = (options: FakeOptions = {}): SafeStorageLike & { state: FakeOptions } => {
  const state: FakeOptions = {
    available: true,
    backend: "gnome_libsecret",
    tag: "v11",
    shouldReEncrypt: false,
    ...options,
  };
  const mask = (text: string): Buffer =>
    Buffer.from(Buffer.from(text, "utf8").map((b) => b ^ 0x5a));
  return {
    state,
    isAsyncEncryptionAvailable: async () => state.available === true,
    getSelectedStorageBackend: () => state.backend as string,
    encryptStringAsync: async (plain) =>
      Buffer.concat([Buffer.from(state.tag as string, "latin1"), mask(plain)]),
    decryptStringAsync: async (wrapped) => {
      const tag = wrapped.subarray(0, 3).toString("latin1");
      if (tag !== "v10" && tag !== "v11") throw new Error("bad blob");
      return {
        result: Buffer.from(wrapped.subarray(3).map((b) => b ^ 0x5a)).toString("utf8"),
        shouldReEncrypt: state.shouldReEncrypt === true,
      };
    },
  };
};

let root: string;
let dir: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "budgetark-keys-"));
  dir = path.join(root, "keys");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("assertKeyStoreUsable", () => {
  it("accepts a real Linux secret store", async () => {
    for (const backend of ["gnome_libsecret", "kwallet", "kwallet5", "kwallet6"]) {
      await expect(
        assertKeyStoreUsable(fakeSafe({ backend }), "linux")
      ).resolves.toBeUndefined();
    }
  });

  it("refuses when the OS reports no encryption", async () => {
    await expect(
      assertKeyStoreUsable(fakeSafe({ available: false }), "linux")
    ).rejects.toMatchObject({ reason: "no-os-store" });
    await expect(
      assertKeyStoreUsable(fakeSafe({ available: false }), "win32")
    ).rejects.toBeInstanceOf(KeyStoreUnavailableError);
  });

  it("refuses the obfuscation-only and unknown Linux backends", async () => {
    for (const backend of ["basic_text", "unknown", "", "something_new"]) {
      await expect(
        assertKeyStoreUsable(fakeSafe({ backend }), "linux")
      ).rejects.toMatchObject({ reason: "weak-backend" });
    }
  });

  it("refuses a strong-looking backend that seals with the hardcoded password", async () => {
    // The unreachable-keyring case: backend and availability both look
    // fine, only the ciphertext tag gives it away.
    await expect(
      assertKeyStoreUsable(fakeSafe({ tag: "v10" }), "linux")
    ).rejects.toMatchObject({ reason: "weak-backend" });
    await expect(
      assertKeyStoreUsable(fakeSafe({ tag: "v12" }), "linux")
    ).rejects.toMatchObject({ reason: "weak-backend" });
  });

  it("refuses when the availability check or the probe itself throws", async () => {
    const throwing = fakeSafe();
    throwing.isAsyncEncryptionAvailable = async () => {
      throw new Error("dbus down");
    };
    await expect(assertKeyStoreUsable(throwing, "linux")).rejects.toBeInstanceOf(
      KeyStoreUnavailableError
    );
    const probeFails = fakeSafe();
    probeFails.encryptStringAsync = async () => {
      throw new Error("locked");
    };
    await expect(assertKeyStoreUsable(probeFails, "linux")).rejects.toBeInstanceOf(
      KeyStoreUnavailableError
    );
  });

  it("does not apply the Linux backend rules on Windows", async () => {
    const safe = fakeSafe({ tag: "xyz" });
    safe.getSelectedStorageBackend = undefined;
    await expect(assertKeyStoreUsable(safe, "win32")).resolves.toBeUndefined();
  });
});

describe("KeyStore", () => {
  it("returns null when no key exists yet", async () => {
    expect(await new KeyStore(dir, fakeSafe(), "linux").getItem(ALIAS)).toBeNull();
  });

  it("round-trips the key and never writes it in the clear", async () => {
    const keys = new KeyStore(dir, fakeSafe(), "linux");
    await keys.setItem(ALIAS, KEY);
    expect(await keys.getItem(ALIAS)).toBe(KEY);
    const onDisk = await readFile(path.join(dir, `${ALIAS}.key`));
    expect(onDisk.includes(Buffer.from(KEY, "utf8"))).toBe(false);
    expect((await readdir(dir)).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });

  it("writes nothing when the store is unusable", async () => {
    for (const options of [{ available: false }, { backend: "basic_text" }, { tag: "v10" }]) {
      const keys = new KeyStore(dir, fakeSafe(options), "linux");
      await expect(keys.setItem(ALIAS, KEY)).rejects.toBeInstanceOf(
        KeyStoreUnavailableError
      );
      await expect(readdir(dir)).rejects.toMatchObject({ code: "ENOENT" });
    }
  });

  it("refuses the write if the keyring drops out between probe and seal", async () => {
    const safe = fakeSafe();
    const real = safe.encryptStringAsync;
    let calls = 0;
    safe.encryptStringAsync = async (plain) => {
      calls++;
      if (calls === 2) safe.state.tag = "v10";
      return real(plain);
    };
    await expect(new KeyStore(dir, safe, "linux").setItem(ALIAS, KEY)).rejects.toMatchObject({
      reason: "weak-backend",
    });
    await expect(readdir(dir)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("throws - never returns null - when the store is unusable on read", async () => {
    const safe = fakeSafe();
    const keys = new KeyStore(dir, safe, "linux");
    await keys.setItem(ALIAS, KEY);
    safe.state.available = false;
    await expect(keys.getItem(ALIAS)).rejects.toBeInstanceOf(KeyStoreUnavailableError);
  });

  it("throws - never returns null - when the key file will not unwrap", async () => {
    // null would tell encryptedStorage "no key yet" and it would mint a new
    // one over the user's existing data.
    const keys = new KeyStore(dir, fakeSafe(), "linux");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${ALIAS}.key`), Buffer.from("v11"));
    await expect(keys.getItem(ALIAS)).rejects.toBeInstanceOf(KeyStoreCorruptError);
    await writeFile(path.join(dir, `${ALIAS}.key`), Buffer.from("garbage-bytes"));
    await expect(keys.getItem(ALIAS)).rejects.toBeInstanceOf(KeyStoreCorruptError);
  });

  it("refuses to read a key file sealed with the hardcoded password", async () => {
    const weak = fakeSafe({ tag: "v10" });
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${ALIAS}.key`), await weak.encryptStringAsync(KEY));
    await expect(new KeyStore(dir, fakeSafe(), "linux").getItem(ALIAS)).rejects.toBeInstanceOf(
      KeyStoreCorruptError
    );
  });

  it("re-wraps when the OS says its wrapping key rotated", async () => {
    const safe = fakeSafe();
    const keys = new KeyStore(dir, safe, "linux");
    await keys.setItem(ALIAS, KEY);
    const before = await readFile(path.join(dir, `${ALIAS}.key`));
    safe.state.shouldReEncrypt = true;
    const real = safe.encryptStringAsync;
    safe.encryptStringAsync = async (plain) =>
      Buffer.concat([await real(plain), Buffer.from("rotated")]);
    expect(await keys.getItem(ALIAS)).toBe(KEY);
    const after = await readFile(path.join(dir, `${ALIAS}.key`));
    expect(after.equals(before)).toBe(false);
  });

  it("rejects aliases that are not plain identifiers", async () => {
    const keys = new KeyStore(dir, fakeSafe(), "linux");
    for (const alias of ["../x", "a/b", "a.b", "", "x".repeat(65), "a b"]) {
      await expect(keys.getItem(alias)).rejects.toThrow("Invalid key alias");
      await expect(keys.setItem(alias, KEY)).rejects.toThrow("Invalid key alias");
      await expect(keys.deleteItem(alias)).rejects.toThrow("Invalid key alias");
    }
    await expect(keys.getItem(7 as unknown as string)).rejects.toThrow("Invalid key alias");
  });

  it("rejects empty, oversized and non-string values", async () => {
    const keys = new KeyStore(dir, fakeSafe(), "linux");
    await expect(keys.setItem(ALIAS, "")).rejects.toThrow("Invalid key value");
    await expect(keys.setItem(ALIAS, "k".repeat(4097))).rejects.toThrow("Invalid key value");
    await expect(keys.setItem(ALIAS, null as unknown as string)).rejects.toThrow(
      "Invalid key value"
    );
  });

  it("deletes a key, and deleting a missing key is not an error", async () => {
    const keys = new KeyStore(dir, fakeSafe(), "linux");
    await keys.setItem(ALIAS, KEY);
    await keys.deleteItem(ALIAS);
    expect(await keys.getItem(ALIAS)).toBeNull();
    await expect(keys.deleteItem(ALIAS)).resolves.toBeUndefined();
  });
});

describe("linuxPasswordStoreSwitch", () => {
  it("leaves recognised desktops to Chromium", () => {
    for (const desktop of ["GNOME", "KDE", "ubuntu:GNOME", "XFCE", "X-Cinnamon", "Unity"]) {
      expect(linuxPasswordStoreSwitch("linux", { XDG_CURRENT_DESKTOP: desktop })).toBeNull();
    }
  });

  it("asks for the Secret Service on desktops Chromium does not know", () => {
    for (const desktop of ["Hyprland", "sway", "i3", "", undefined]) {
      expect(linuxPasswordStoreSwitch("linux", { XDG_CURRENT_DESKTOP: desktop })).toBe(
        "gnome-libsecret"
      );
    }
  });

  it("does nothing off Linux", () => {
    expect(linuxPasswordStoreSwitch("win32", { XDG_CURRENT_DESKTOP: "Hyprland" })).toBeNull();
  });
});
