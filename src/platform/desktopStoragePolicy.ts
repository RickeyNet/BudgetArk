/**
 * BudgetArk - Desktop Storage Write Policy
 * File: src/platform/desktopStoragePolicy.ts
 *
 * The desktop main process runs every storage write through this check
 * before it touches the disk.
 *
 * Why it exists: encryptedStorage keeps a phone-era safety valve - when the
 * OS key store cannot return the master key, ordinary (non-secret) data is
 * written as plaintext so a broken Keystore does not lose the user's data.
 * A phone's app sandbox makes that tolerable. A desktop has no sandbox:
 * any program running as the user can read the app-data folder, so a
 * plaintext write there would silently break "encrypted on this device".
 * Desktop therefore fails closed for ALL data, not just secrets: a value
 * that is not a sealed V3 envelope is refused and the write rejects, which
 * the app surfaces as a save error.
 *
 * Pure and dependency-free so both the main process (bundled by esbuild)
 * and the app's Jest suite can import it. The prefix is duplicated from
 * encryptedStorage on purpose - importing that module would drag React
 * Native into the main process - and desktopStoragePolicy.test.ts fails if
 * the two ever disagree.
 */

/** Must equal ENCRYPTED_V3_PREFIX in src/storage/encryptedStorage.ts. */
const SEALED_PREFIX = "__ENCV3__:";

/**
 * The one plaintext value encryptedStorage writes by design: a "1" flag
 * noting the master key was created device-only. It carries no user data.
 */
const PLAINTEXT_MARKER_KEY = "@budgetark_master_key_device_only";
const PLAINTEXT_MARKER_VALUE = "1";

export const MAX_STORAGE_KEY_LENGTH = 120;
/** Generous ceiling; the largest real values are a few MB of sealed JSON. */
export const MAX_STORAGE_VALUE_LENGTH = 64 * 1024 * 1024;

export const isValidStorageKey = (key: unknown): key is string =>
  typeof key === "string" &&
  key.length > 0 &&
  key.length <= MAX_STORAGE_KEY_LENGTH;

/** True only for values desktop is allowed to put on disk. */
export const isWritableDesktopValue = (key: string, value: unknown): value is string => {
  if (typeof value !== "string") return false;
  if (value.length > MAX_STORAGE_VALUE_LENGTH) return false;
  if (key === PLAINTEXT_MARKER_KEY) return value === PLAINTEXT_MARKER_VALUE;
  return value.startsWith(SEALED_PREFIX) && value.length > SEALED_PREFIX.length;
};

export class PlaintextWriteRefusedError extends Error {
  constructor() {
    // No key name or value in the message: errors can end up in logs.
    super("Refused to store a value that is not encrypted");
    this.name = "PlaintextWriteRefusedError";
  }
}
