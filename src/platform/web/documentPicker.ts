/**
 * BudgetArk - expo-document-picker stand-in (desktop / web)
 * File: src/platform/web/documentPicker.ts
 *
 * Metro resolves `expo-document-picker` to this file on the web platform.
 * `getDocumentAsync` asks the main process to show the native Open dialog,
 * then holds the chosen file's bytes in memory (fileSystem.ts) and returns
 * a URI the app's existing `new File(uri).text()` / `.base64()` calls can
 * read. The UI never sees or supplies a real path.
 *
 * The dialog is opened by the main process rather than a hidden
 * `<input type="file">` deliberately: a browser only opens a file input
 * shortly after a click, and several import flows reach the picker after
 * a confirmation and a wait. A picker that silently fails to open is the
 * "picking in progress" hang the phone code already works around.
 *
 * In a plain browser tab there is no bridge and picking reports a cancel.
 */

import { getDesktopBridge } from "../desktopBridge";
import { extensionsForMimeTypes, mimeTypeForFileName } from "../desktopFilePolicy";
import { base64ToBytes, registerPickedFile } from "./fileSystem";

export type DocumentPickerOptions = {
  type?: string | string[];
  copyToCacheDirectory?: boolean;
  multiple?: boolean;
};

export type DocumentPickerAsset = {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
  lastModified: number;
};

export type DocumentPickerResult =
  | { canceled: true; assets: null }
  | { canceled: false; assets: DocumentPickerAsset[] };

export const getDocumentAsync = async (
  options: DocumentPickerOptions = {}
): Promise<DocumentPickerResult> => {
  const bridge = getDesktopBridge();
  if (!bridge) return { canceled: true, assets: null };

  const opened = await bridge.files.open({
    extensions: extensionsForMimeTypes(options.type),
  });
  if (opened === null) return { canceled: true, assets: null };

  // Shape-check the reply rather than trusting it: a malformed answer must
  // surface as an error, not as an empty file the importer then "reads".
  if (
    typeof opened.name !== "string" ||
    typeof opened.base64 !== "string" ||
    typeof opened.size !== "number"
  ) {
    throw new Error("The selected file could not be read.");
  }

  const bytes = base64ToBytes(opened.base64);
  return {
    canceled: false,
    assets: [
      {
        uri: registerPickedFile(opened.name, bytes),
        name: opened.name,
        size: bytes.length,
        mimeType: mimeTypeForFileName(opened.name),
        lastModified: Date.now(),
      },
    ],
  };
};
