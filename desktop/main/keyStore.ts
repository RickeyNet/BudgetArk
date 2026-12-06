/**
 * BudgetArk - Desktop Key Store
 * File: desktop/main/keyStore.ts
 *
 * Holds the storage master key on desktop, the job the Keychain/Keystore
 * does on a phone. The key is wrapped by the operating system's own secret
 * store through Electron's safeStorage (DPAPI on Windows; the Secret
 * Service / KWallet on Linux) and the wrapped bytes are kept in a small
 * file. The unwrapped key never touches the disk.
 *
 * FAILS CLOSED, always:
 *   - If the OS store is unavailable, or on Linux would fall back to
 *     Chromium's hardcoded password (obfuscation, not encryption) - whether
 *     it says so ("basic_text") or does it silently because the keyring is
 *     unreachable - every method throws KeyStoreUnavailableError. There is
 *     no weaker fallback, and main.ts refuses to open the app at all.
 *   - If a key file exists but will not unwrap, getItem THROWS rather than
 *     returning null. Null means "no key yet" to encryptedStorage, which
 *     would mint a fresh key over existing data and strand every
 *     ciphertext on the machine.
 *
 * safeStorage is injected (SafeStorageLike) so this file has no Electron
 * import and is testable under plain Jest.
 */

import { randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";

/** The slice of Electron's safeStorage this module uses (async API). */
export interface SafeStorageLike {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  /** Linux only in Electron; absent or unused elsewhere. */
  getSelectedStorageBackend?: () => string;
  encryptStringAsync(plainText: string): Promise<Buffer>;
  decryptStringAsync(
    encrypted: Buffer
  ): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

/** Linux backends that are real secret stores. Anything else is refused. */
const STRONG_LINUX_BACKENDS = new Set([
  "gnome_libsecret",
  "kwallet",
  "kwallet5",
  "kwallet6",
]);

/**
 * Chromium tags every Linux ciphertext with the key that sealed it: "v11"
 * for a key held in the Secret Service / KWallet, "v10" for its built-in
 * hardcoded password. This matters because the two checks above are not
 * enough: when the secret store is selected but unreachable (no D-Bus
 * session, keyring daemon not running), Chromium still reports the strong
 * backend and "encryption available", then silently seals with the
 * hardcoded password. Observed on Electron 45; the tag is the only signal.
 * Anything not tagged v11 is treated as unprotected - including a future
 * format this code does not know, which then refuses rather than guesses.
 */
const LINUX_STRONG_TAG = Buffer.from("v11", "latin1");
const PROBE_TEXT = "budgetark-key-store-probe";

const isStronglyWrapped = (wrapped: Buffer, platform: NodeJS.Platform): boolean =>
  platform !== "linux" ||
  (wrapped.length > LINUX_STRONG_TAG.length &&
    wrapped.subarray(0, LINUX_STRONG_TAG.length).equals(LINUX_STRONG_TAG));

const ALIAS_PATTERN = /^[A-Za-z0-9_]{1,64}$/;
const KEY_EXT = ".key";

export class KeyStoreUnavailableError extends Error {
  constructor(public readonly reason: "no-os-store" | "weak-backend") {
    super("The operating system's secure key storage is not available");
    this.name = "KeyStoreUnavailableError";
  }
}

export class KeyStoreCorruptError extends Error {
  constructor() {
    super("The stored encryption key could not be unlocked");
    this.name = "KeyStoreCorruptError";
  }
}

/**
 * Desktops Chromium recognises and picks a real secret store for on its
 * own (first entry of XDG_CURRENT_DESKTOP, compared case-insensitively).
 */
const RECOGNISED_LINUX_DESKTOPS = new Set([
  "gnome",
  "kde",
  "x-cinnamon",
  "deepin",
  "pantheon",
  "xfce",
  "ukui",
  "unity",
]);

/**
 * On a Linux desktop Chromium does not recognise (tiling window managers,
 * mostly) it silently selects "basic_text". Those machines very often do
 * run a Secret Service provider (gnome-keyring, KeePassXC), so ask for it
 * explicitly. If none is running, encryption simply reports unavailable
 * and the app refuses to start - the flag can only move a machine from
 * "obfuscated" to "encrypted" or "refused", never the other way.
 * Returns the value for Chromium's --password-store switch, or null to
 * leave the choice to Chromium. Must be applied before the app is ready.
 */
export const linuxPasswordStoreSwitch = (
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>
): string | null => {
  if (platform !== "linux") return null;
  const desktops = (env.XDG_CURRENT_DESKTOP ?? "")
    .split(":")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  if (desktops.some((name) => RECOGNISED_LINUX_DESKTOPS.has(name))) return null;
  return "gnome-libsecret";
};

/** Rejects unless the OS can genuinely protect a key right now. */
export const assertKeyStoreUsable = async (
  safe: SafeStorageLike,
  platform: NodeJS.Platform
): Promise<void> => {
  let available = false;
  try {
    available = await safe.isAsyncEncryptionAvailable();
  } catch {
    available = false;
  }
  if (!available) {
    throw new KeyStoreUnavailableError("no-os-store");
  }
  if (platform === "linux") {
    const backend = safe.getSelectedStorageBackend?.();
    if (!backend || !STRONG_LINUX_BACKENDS.has(backend)) {
      throw new KeyStoreUnavailableError("weak-backend");
    }
    // Seal a throwaway string and look at what actually came back.
    let probe: Buffer;
    try {
      probe = await safe.encryptStringAsync(PROBE_TEXT);
    } catch {
      throw new KeyStoreUnavailableError("no-os-store");
    }
    if (!isStronglyWrapped(probe, platform)) {
      throw new KeyStoreUnavailableError("weak-backend");
    }
  }
};

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

export class KeyStore {
  constructor(
    private readonly dir: string,
    private readonly safe: SafeStorageLike,
    private readonly platform: NodeJS.Platform
  ) {}

  private fileFor(alias: string): string {
    if (typeof alias !== "string" || !ALIAS_PATTERN.test(alias)) {
      throw new Error("Invalid key alias");
    }
    return path.join(this.dir, alias + KEY_EXT);
  }

  async getItem(alias: string): Promise<string | null> {
    const file = this.fileFor(alias);
    await assertKeyStoreUsable(this.safe, this.platform);
    let wrapped: Buffer;
    try {
      wrapped = await fs.readFile(file);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    if (!isStronglyWrapped(wrapped, this.platform)) {
      // A file sealed with the hardcoded password is not a protected key.
      throw new KeyStoreCorruptError();
    }
    let value: string;
    let shouldReEncrypt: boolean;
    try {
      ({ result: value, shouldReEncrypt } = await this.safe.decryptStringAsync(wrapped));
      if (typeof value !== "string" || value.length === 0) throw new Error("empty");
    } catch {
      throw new KeyStoreCorruptError();
    }
    if (shouldReEncrypt) {
      // The OS rotated its wrapping key. Re-wrap under the new one; if that
      // fails the old file still unwraps, so the value is returned anyway.
      await this.setItem(alias, value).catch(() => {});
    }
    return value;
  }

  async setItem(alias: string, value: string): Promise<void> {
    const file = this.fileFor(alias);
    if (typeof value !== "string" || value.length === 0 || value.length > 4096) {
      throw new Error("Invalid key value");
    }
    await assertKeyStoreUsable(this.safe, this.platform);
    const wrapped = await this.safe.encryptStringAsync(value);
    // Checked on the real ciphertext too, not just the probe: the keyring
    // can lock or vanish between the two calls.
    if (!isStronglyWrapped(wrapped, this.platform)) {
      throw new KeyStoreUnavailableError("weak-backend");
    }
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    const temp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    const handle = await fs.open(temp, "wx", 0o600);
    try {
      await handle.writeFile(wrapped);
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await fs.rename(temp, file);
    } catch (error) {
      await fs.rm(temp, { force: true });
      throw error;
    }
  }

  async deleteItem(alias: string): Promise<void> {
    await fs.rm(this.fileFor(alias), { force: true });
  }
}
