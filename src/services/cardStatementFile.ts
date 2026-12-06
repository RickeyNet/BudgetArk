/**
 * BudgetArk - Card statement file picker
 * File: src/services/cardStatementFile.ts
 *
 * The side-effecting half of the Card insights statement import: lets the
 * user choose a CSV, reads it from the picker's cache copy and hands the
 * text to the pure reader (utils/cardStatementImport). Kept apart so the
 * reading and the deciding stay testable on Node.
 *
 * The file never leaves the device and nothing from it is stored here;
 * only the lines Card insights recognises are kept, by the caller, and
 * only after the user confirms the preview. No amounts or descriptions
 * are logged (security rule 14).
 */

import { File as ExpoFile } from "expo-file-system";

import { getRememberedStatementMapping } from "../storage/statementImportMappingsStorage";
import {
  MAX_STATEMENT_FILE_BYTES,
  parseStatementCsv,
  statementHeaderSignature,
} from "../utils/bankCsvImport";
import {
  readStatementLines,
  type StatementLine,
} from "../utils/cardStatementImport";
import { openDocumentPicker } from "../utils/importData";

export type CardStatementFileResult =
  | { kind: "canceled" }
  | { kind: "ok"; lines: StatementLine[]; skippedRows: number }
  | {
      kind: "error";
      reason: "tooLarge" | "unreadable" | "empty" | "columns" | "tooManyRows";
    };

export const pickCardStatementFile = async (): Promise<CardStatementFileResult> => {
  let text: string;
  try {
    const picked = await openDocumentPicker({
      type: ["text/csv", "text/comma-separated-values", "text/plain"],
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return { kind: "canceled" };
    const asset = picked.assets[0];
    if (!asset?.uri) return { kind: "error", reason: "unreadable" };
    if (typeof asset.size === "number" && asset.size > MAX_STATEMENT_FILE_BYTES) {
      return { kind: "error", reason: "tooLarge" };
    }
    text = await new ExpoFile(asset.uri).text();
  } catch {
    return { kind: "error", reason: "unreadable" };
  }
  if (text.length > MAX_STATEMENT_FILE_BYTES) return { kind: "error", reason: "tooLarge" };

  // A layout the user already confirmed in the Review Inbox import is
  // read the same way here. Failing to look one up only means guessing.
  let remembered: Awaited<ReturnType<typeof getRememberedStatementMapping>> = null;
  try {
    remembered = await getRememberedStatementMapping(
      statementHeaderSignature(parseStatementCsv(text))
    );
  } catch {
    remembered = null;
  }
  try {
    const read = readStatementLines(text, remembered?.mapping);
    return read.ok
      ? { kind: "ok", lines: read.lines, skippedRows: read.skippedRows }
      : { kind: "error", reason: read.reason };
  } catch {
    return { kind: "error", reason: "unreadable" };
  }
};
