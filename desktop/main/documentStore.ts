/**
 * BudgetArk - Desktop Document Store
 * File: desktop/main/documentStore.ts
 *
 * The desktop home of the files the phones keep under their private
 * Documents directory: scheduled auto-backups and receipt photos. Both are
 * already sealed with the storage master key before they are written, and
 * this store enforces that - a write that is not a sealed envelope is
 * refused, so this module can never be where plaintext reaches the disk.
 *
 * Synchronous on purpose: it stands behind expo-file-system's synchronous
 * `File`/`Directory` API (see DesktopDocumentsBridge). The files are small
 * (a sealed JSON export or one JPEG) and the calls are rare, so a blocking
 * read or write is not felt.
 *
 * No Electron import: the folder is passed in, which keeps this testable
 * under plain Jest.
 */

import { randomBytes } from "crypto";
import fs from "fs";
import path from "path";
import type {
  DesktopDocumentEntry,
  DesktopDocumentStat,
} from "../../src/platform/desktopBridge";
import {
  InvalidDocumentPathError,
  MAX_DOCUMENT_LENGTH,
  UnsealedDocumentRefusedError,
  isSealedDocument,
  isValidDocumentPath,
} from "../../src/platform/desktopFilePolicy";

const TEMP_EXT = ".tmp";

const isMissing = (error: unknown): boolean => {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
};

export class DocumentStore {
  constructor(private readonly root: string) {}

  private resolve(segments: unknown): string {
    if (!isValidDocumentPath(segments)) throw new InvalidDocumentPathError();
    return path.join(this.root, ...segments);
  }

  /**
   * lstat, never stat: a symlink planted inside the folder is reported as
   * missing rather than followed out of it.
   */
  private lstat(target: string): fs.Stats | null {
    try {
      return fs.lstatSync(target);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  stat(segments: unknown): DesktopDocumentStat {
    const info = this.lstat(this.resolve(segments));
    if (info?.isFile()) return { kind: "file", size: info.size };
    if (info?.isDirectory()) return { kind: "directory", size: 0 };
    return { kind: "missing", size: 0 };
  }

  /** Entries of a folder. In-flight temp files and odd names are skipped. */
  list(segments: unknown): DesktopDocumentEntry[] {
    const dir = this.resolve(segments);
    if (!this.lstat(dir)?.isDirectory()) return [];
    const entries: DesktopDocumentEntry[] = [];
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith(TEMP_EXT)) continue;
      if (!isValidDocumentPath([name])) continue;
      const info = this.lstat(path.join(dir, name));
      if (info?.isFile()) {
        entries.push({ name, isDirectory: false, size: info.size });
      } else if (info?.isDirectory()) {
        entries.push({ name, isDirectory: true, size: 0 });
      }
    }
    return entries;
  }

  makeDirectory(segments: unknown): void {
    // 0700: other local accounts cannot list or read the folder.
    fs.mkdirSync(this.resolve(segments), { recursive: true, mode: 0o700 });
  }

  read(segments: unknown): string | null {
    const file = this.resolve(segments);
    const info = this.lstat(file);
    if (!info?.isFile()) return null;
    if (info.size > MAX_DOCUMENT_LENGTH) return null;
    return fs.readFileSync(file, "utf8");
  }

  /**
   * Temp file + rename, so a crash leaves the old file or the new one,
   * never a torn one. Files live inside a folder: a bare `[name]` is not a
   * writable path.
   */
  write(segments: unknown, value: unknown): void {
    const file = this.resolve(segments);
    if ((segments as readonly string[]).length !== 2) {
      throw new InvalidDocumentPathError();
    }
    if (!isSealedDocument(value)) throw new UnsealedDocumentRefusedError();
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${randomBytes(6).toString("hex")}${TEMP_EXT}`;
    try {
      const handle = fs.openSync(temp, "wx", 0o600);
      try {
        fs.writeFileSync(handle, value, "utf8");
        fs.fsyncSync(handle);
      } finally {
        fs.closeSync(handle);
      }
      fs.renameSync(temp, file);
    } catch (error) {
      fs.rmSync(temp, { force: true });
      throw error;
    }
  }

  /** Removes a file, or a folder with everything in it. Missing is fine. */
  remove(segments: unknown): void {
    fs.rmSync(this.resolve(segments), { recursive: true, force: true });
  }
}
