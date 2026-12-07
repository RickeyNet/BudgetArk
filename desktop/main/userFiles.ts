/**
 * BudgetArk - Desktop Save As / Open
 * File: desktop/main/userFiles.ts
 *
 * The two moments a file crosses between BudgetArk and the rest of the
 * computer, both behind a native dialog the user has to answer:
 *
 *  - Save As is the desktop version of the phone's share sheet. The UI
 *    hands over the finished export and a suggested name; the file is
 *    written to the one place the user picks, and nowhere else - there is
 *    no temp copy on disk first.
 *  - Open reads the one file the user picks and returns its bytes.
 *
 * The UI never names a location. The dialogs are passed in (rather than
 * imported from Electron) so this is testable under plain Jest.
 */

import { promises as fs } from "fs";
import path from "path";
import type { DesktopOpenedFile } from "../../src/platform/desktopBridge";
import {
  MAX_OPEN_FILE_BYTES,
  MAX_SAVE_FILE_BYTES,
  fileExtension,
  isStrictBase64,
  isValidExtensionList,
  sanitizeSaveFileName,
} from "../../src/platform/desktopFilePolicy";

type FileFilter = { name: string; extensions: string[] };

/** The slice of Electron's `dialog` this module uses, minus the window. */
export interface UserFileDialogs {
  showSave(options: {
    defaultPath: string;
    filters: FileFilter[];
  }): Promise<{ canceled: boolean; filePath?: string }>;
  showOpen(options: {
    defaultPath: string;
    filters: FileFilter[];
  }): Promise<{ canceled: boolean; filePaths: string[] }>;
}

export class InvalidFileRequestError extends Error {
  constructor() {
    super("Invalid file request");
    this.name = "InvalidFileRequestError";
  }
}

export class FileTooLargeError extends Error {
  constructor() {
    super("That file is too large to open");
    this.name = "FileTooLargeError";
  }
}

const ALL_FILES: FileFilter = { name: "All files", extensions: ["*"] };

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null) {
    throw new InvalidFileRequestError();
  }
  return value as Record<string, unknown>;
};

export class UserFiles {
  /**
   * @param dialogs      native dialogs
   * @param startFolder  where dialogs open (the user's Documents folder)
   */
  constructor(
    private readonly dialogs: UserFileDialogs,
    private readonly startFolder: string
  ) {}

  async save(request: unknown): Promise<{ saved: boolean }> {
    const { suggestedName, base64 } = asRecord(request);
    // 4 base64 characters per 3 bytes; checked before decoding anything.
    if (
      !isStrictBase64(base64) ||
      base64.length > Math.ceil(MAX_SAVE_FILE_BYTES / 3) * 4
    ) {
      throw new InvalidFileRequestError();
    }
    const name = sanitizeSaveFileName(suggestedName);
    const extension = fileExtension(name);
    const result = await this.dialogs.showSave({
      defaultPath: path.join(this.startFolder, name),
      filters: extension
        ? [{ name: `${extension.toUpperCase()} file`, extensions: [extension] }, ALL_FILES]
        : [ALL_FILES],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    // 0600 on creation: exports are financial data, so other local accounts
    // get no access unless the user grants it. The dialog has already asked
    // about replacing an existing file.
    await fs.writeFile(result.filePath, Buffer.from(base64, "base64"), {
      mode: 0o600,
    });
    return { saved: true };
  }

  async open(request: unknown): Promise<DesktopOpenedFile | null> {
    const { extensions } = asRecord(request);
    if (!isValidExtensionList(extensions)) throw new InvalidFileRequestError();
    const result = await this.dialogs.showOpen({
      defaultPath: this.startFolder,
      filters:
        extensions.length > 0
          ? [{ name: "Supported files", extensions: [...extensions] }, ALL_FILES]
          : [ALL_FILES],
    });
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) return null;

    const handle = await fs.open(filePath, "r");
    try {
      // Size is checked on the open handle, so the file that was measured
      // is the file that is read.
      const info = await handle.stat();
      if (!info.isFile()) throw new InvalidFileRequestError();
      if (info.size > MAX_OPEN_FILE_BYTES) throw new FileTooLargeError();
      const bytes = await handle.readFile();
      if (bytes.length > MAX_OPEN_FILE_BYTES) throw new FileTooLargeError();
      return {
        name: path.basename(filePath),
        size: bytes.length,
        base64: bytes.toString("base64"),
      };
    } finally {
      await handle.close();
    }
  }
}
