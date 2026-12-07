/**
 * BudgetArk - Desktop File Access Policy
 * File: src/platform/desktopFilePolicy.ts
 *
 * The rules the desktop main process applies to every file request the UI
 * makes, kept pure so the app's Jest suite can test them and the main
 * process (bundled by esbuild) can import them without React Native.
 *
 * There are exactly three ways a file leaves or enters the app on desktop:
 *
 *  1. The private documents folder (auto-backups, receipt photos). The UI
 *     names a file by a short relative path; the main process decides where
 *     that lands. Only sealed V3 envelopes may be written there - the same
 *     fail-closed rule as desktopStoragePolicy, for the same reason: any
 *     program running as the user can read the app-data folder.
 *  2. "Save As": an export the user asked for, written to the one location
 *     the user picks in the native dialog. This is the desktop equivalent
 *     of the phone's share sheet, and the only path by which plaintext
 *     reaches the disk.
 *  3. "Open": one file the user picks in the native dialog, returned to the
 *     UI as bytes.
 *
 * The UI never supplies an absolute path for any of them.
 */

/** Must equal ENCRYPTED_V3_PREFIX in src/storage/encryptedStorage.ts. */
const SEALED_PREFIX = "__ENCV3__:";

/** Largest file read from or written to the private documents folder. */
export const MAX_DOCUMENT_LENGTH = 64 * 1024 * 1024;
/** Largest file the Open dialog will hand to the UI. */
export const MAX_OPEN_FILE_BYTES = 64 * 1024 * 1024;
/** Largest export accepted for Save As (raw bytes, before base64). */
export const MAX_SAVE_FILE_BYTES = 64 * 1024 * 1024;

const SEGMENT_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,118}[A-Za-z0-9])?$/;
/** Device names Windows resolves regardless of extension or folder. */
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

const isValidSegment = (segment: unknown): segment is string =>
  typeof segment === "string" &&
  SEGMENT_PATTERN.test(segment) &&
  !segment.includes("..") &&
  !WINDOWS_RESERVED.test(segment);

/**
 * A path inside the private documents folder: `[folder]` or
 * `[folder, file]`. Anything deeper, empty, or containing a character that
 * could escape the folder on any filesystem is refused.
 */
export const isValidDocumentPath = (
  segments: unknown
): segments is readonly string[] =>
  Array.isArray(segments) &&
  (segments.length === 1 || segments.length === 2) &&
  segments.every(isValidSegment);

/** True only for content desktop may put in the private documents folder. */
export const isSealedDocument = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > SEALED_PREFIX.length &&
  value.length <= MAX_DOCUMENT_LENGTH &&
  value.startsWith(SEALED_PREFIX);

export class UnsealedDocumentRefusedError extends Error {
  constructor() {
    // No file name or content in the message: errors can end up in logs.
    super("Refused to store a file that is not encrypted");
    this.name = "UnsealedDocumentRefusedError";
  }
}

export class InvalidDocumentPathError extends Error {
  constructor() {
    super("Invalid document path");
    this.name = "InvalidDocumentPathError";
  }
}

const FALLBACK_SAVE_NAME = "budgetark-export";
const MAX_SAVE_NAME_LENGTH = 100;

/**
 * Reduces a suggested export name to a bare file name. The result is only
 * the dialog's pre-filled suggestion - the user picks the real location -
 * but it must still never carry a folder, or the dialog would open
 * somewhere the UI chose.
 */
export const sanitizeSaveFileName = (name: unknown): string => {
  if (typeof name !== "string") return FALLBACK_SAVE_NAME;
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/^[.\s]+/, "")
    .replace(/[.\s]+$/, "")
    .slice(0, MAX_SAVE_NAME_LENGTH);
  if (cleaned.length === 0 || WINDOWS_RESERVED.test(cleaned)) {
    return FALLBACK_SAVE_NAME;
  }
  return cleaned;
};

const EXTENSION_PATTERN = /^[a-z0-9]{1,8}$/;

/** Lower-case extension without the dot, or "" when there is none. */
export const fileExtension = (name: string): string => {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  const extension = name.slice(dot + 1).toLowerCase();
  return EXTENSION_PATTERN.test(extension) ? extension : "";
};

/** Extensions the Open dialog may be asked to filter on. */
export const isValidExtensionList = (
  extensions: unknown
): extensions is readonly string[] =>
  Array.isArray(extensions) &&
  extensions.length <= 16 &&
  extensions.every(
    (extension) => typeof extension === "string" && EXTENSION_PATTERN.test(extension)
  );

const MIME_EXTENSIONS: Readonly<Record<string, readonly string[]>> = {
  "application/json": ["json"],
  "text/plain": ["txt"],
  "text/csv": ["csv"],
  "text/comma-separated-values": ["csv"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.ms-excel": ["xls"],
  "application/zip": ["zip"],
};

/**
 * Turns the MIME types a phone document picker is asked for into the file
 * extensions a desktop dialog filters on. An empty result means "no
 * filter" - returned for a wildcard or for any type this table does not
 * know, so an unknown type can never hide every file from the user.
 */
export const extensionsForMimeTypes = (
  types: string | readonly string[] | undefined
): string[] => {
  const list = types === undefined ? [] : typeof types === "string" ? [types] : types;
  const extensions: string[] = [];
  for (const type of list) {
    const known = MIME_EXTENSIONS[type];
    if (!known) return [];
    for (const extension of known) {
      if (!extensions.includes(extension)) extensions.push(extension);
    }
  }
  return extensions;
};

const EXTENSION_MIME: Readonly<Record<string, string>> = {
  json: "application/json",
  txt: "text/plain",
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  zip: "application/zip",
};

/** Best-effort MIME type for a picked file, from its name alone. */
export const mimeTypeForFileName = (name: string): string | undefined =>
  EXTENSION_MIME[fileExtension(name)];

/** Standard base64 with correct padding - nothing else is decoded. */
export const isStrictBase64 = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length % 4 === 0 &&
  /^[A-Za-z0-9+/]*={0,2}$/.test(value);
