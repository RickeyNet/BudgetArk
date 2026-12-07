/**
 * BudgetArk - expo-sharing stand-in (desktop / web)
 * File: src/platform/web/sharing.ts
 *
 * Metro resolves `expo-sharing` to this file on the web platform. A desktop
 * has no share sheet; the equivalent of "hand this export to the app I
 * pick" is "save it where I pick". So `shareAsync` takes the export out of
 * memory (fileSystem.ts keeps `Paths.cache` in memory) and gives it to the
 * main process, which shows the native Save As dialog and writes the file
 * to the chosen location only.
 *
 * Like the phone share sheet, cancelling resolves normally - callers cannot
 * tell "saved" from "cancelled" on any platform and do not try to.
 *
 * In a plain browser tab there is no bridge, and sharing reports itself
 * unavailable rather than falling back to a browser download: the layout
 * preview must never write financial data to a Downloads folder.
 */

import { getDesktopBridge } from "../desktopBridge";
import { bytesToBase64, readMemoryFile } from "./fileSystem";

export type SharingOptions = {
  mimeType?: string;
  dialogTitle?: string;
  UTI?: string;
};

export const isAvailableAsync = async (): Promise<boolean> =>
  getDesktopBridge() !== null;

export const shareAsync = async (
  uri: string,
  _options: SharingOptions = {}
): Promise<void> => {
  const bridge = getDesktopBridge();
  if (!bridge) throw new Error("Sharing is not available here.");
  const bytes = readMemoryFile(uri);
  // Only exports built in memory can be saved. Files in the private
  // documents folder are sealed with this computer's key and are not
  // exportable through this path.
  if (!bytes) throw new Error("That file cannot be saved.");
  const name = uri.split("/").filter(Boolean).pop() ?? "";
  await bridge.files.save({ suggestedName: name, base64: bytesToBase64(bytes) });
};
