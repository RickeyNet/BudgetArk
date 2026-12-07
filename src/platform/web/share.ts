/**
 * BudgetArk - Share stand-in (desktop / web)
 * File: src/platform/web/share.ts
 *
 * React Native's `Share.share({ message })` opens the phone's share sheet
 * with a piece of text. react-native-web's version needs the browser Web
 * Share API, which the desktop shell does not have, so the button did
 * nothing. A desktop has no share sheet; as with file exports (sharing.ts)
 * the equivalent is "save it where I pick": the text goes to the main
 * process, which shows the native Save As dialog and writes a .txt file to
 * the chosen location only.
 *
 * Cancelling resolves as dismissed, like the phone sheet. In a plain
 * browser tab there is no bridge and sharing rejects rather than falling
 * back to a browser download: the layout preview must never write
 * financial data to a Downloads folder.
 */

import { getDesktopBridge } from "../desktopBridge";
import { bytesToBase64 } from "./fileSystem";

export type ShareContent = { message?: string; title?: string; url?: string };
export type ShareAction = { action: "sharedAction" | "dismissedAction" };

const SUGGESTED_NAME = "budgetark-summary.txt";

/** The text a share would carry: message, then url, each on its own line. */
export const shareText = (content: ShareContent): string =>
  [content.message, content.url]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join("\n");

export const Share = {
  sharedAction: "sharedAction" as const,
  dismissedAction: "dismissedAction" as const,
  share: async (content: ShareContent): Promise<ShareAction> => {
    const bridge = getDesktopBridge();
    if (!bridge) throw new Error("Sharing is not available here.");
    const text = shareText(content);
    if (text === "") throw new Error("Nothing to share.");
    const { saved } = await bridge.files.save({
      suggestedName: SUGGESTED_NAME,
      // Trailing newline: it is a text file now, not a chat message.
      base64: bytesToBase64(new TextEncoder().encode(`${text}\n`)),
    });
    return { action: saved ? "sharedAction" : "dismissedAction" };
  },
};

export default Share;
