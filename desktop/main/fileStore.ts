/**
 * BudgetArk - Desktop File Store
 * File: desktop/main/fileStore.ts
 *
 * The desktop counterpart of the phone's AsyncStorage database: one file
 * per storage key inside the app-data folder. It stores only what
 * encryptedStorage hands it - sealed envelopes - and enforces that with
 * desktopStoragePolicy on every write, so this module can never be the
 * place where plaintext reaches the disk.
 *
 * One file per key (not one big JSON file) so a write touches only its own
 * key, and each write is temp-file + rename so a crash or power cut leaves
 * either the old value or the new one, never a torn file.
 *
 * No Electron import: the directory is passed in, which keeps this testable
 * under plain Jest.
 */

import { randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import {
  PlaintextWriteRefusedError,
  isValidStorageKey,
  isWritableDesktopValue,
} from "../../src/platform/desktopStoragePolicy";

const VALUE_EXT = ".val";
const TEMP_EXT = ".tmp";

export class InvalidStorageKeyError extends Error {
  constructor() {
    super("Invalid storage key");
    this.name = "InvalidStorageKeyError";
  }
}

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

export class FileStore {
  private ready: Promise<void> | null = null;

  constructor(private readonly dir: string) {}

  /**
   * Hex of the key's UTF-8 bytes. Unlike the raw key this is safe on every
   * filesystem (no reserved characters, no path separators, no traversal)
   * and cannot collide on case-insensitive volumes.
   */
  private fileFor(key: string): string {
    if (!isValidStorageKey(key)) throw new InvalidStorageKeyError();
    return path.join(this.dir, Buffer.from(key, "utf8").toString("hex") + VALUE_EXT);
  }

  private ensureDir(): Promise<void> {
    if (!this.ready) {
      // 0700: other local accounts cannot list or read the folder. (Other
      // programs running as this user still can - which is exactly why
      // only sealed values are written.)
      this.ready = fs
        .mkdir(this.dir, { recursive: true, mode: 0o700 })
        .then(() => undefined);
      this.ready.catch(() => {
        this.ready = null;
      });
    }
    return this.ready;
  }

  private async writeTemp(target: string, value: string): Promise<string> {
    const temp = `${target}.${randomBytes(6).toString("hex")}${TEMP_EXT}`;
    const handle = await fs.open(temp, "wx", 0o600);
    try {
      await handle.writeFile(value, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    return temp;
  }

  async getItem(key: string): Promise<string | null> {
    const file = this.fileFor(key);
    try {
      return await fs.readFile(file, "utf8");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    const file = this.fileFor(key);
    if (!isWritableDesktopValue(key, value)) throw new PlaintextWriteRefusedError();
    await this.ensureDir();
    const temp = await this.writeTemp(file, value);
    try {
      await fs.rename(temp, file);
    } catch (error) {
      await fs.rm(temp, { force: true });
      throw error;
    }
  }

  async removeItem(key: string): Promise<void> {
    await fs.rm(this.fileFor(key), { force: true });
  }

  /**
   * Validates every pair, writes every temp file, and only then renames
   * them into place - so a refused or failed pair leaves all keys as they
   * were. (A crash between two renames can still apply a prefix of the
   * batch; each individual key is always whole.)
   */
  async multiSet(pairs: readonly (readonly [string, string])[]): Promise<void> {
    const targets = pairs.map(([key, value]) => {
      const file = this.fileFor(key);
      if (!isWritableDesktopValue(key, value)) throw new PlaintextWriteRefusedError();
      return { file, value };
    });
    await this.ensureDir();
    const temps: string[] = [];
    try {
      for (const { file, value } of targets) {
        temps.push(await this.writeTemp(file, value));
      }
      for (let i = 0; i < targets.length; i++) {
        await fs.rename(temps[i], targets[i].file);
      }
    } catch (error) {
      await Promise.all(temps.map((temp) => fs.rm(temp, { force: true })));
      throw error;
    }
  }
}
