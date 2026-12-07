/**
 * BudgetArk - Teller Connect Window Preload
 * File: desktop/preload/tellerPreload.ts
 *
 * Preload for the Teller Connect window only (desktop/main/tellerConnect.ts).
 * The shared Connect page reports its outcome by calling
 * `window.ReactNativeWebView.postMessage(json)` - the name the phones'
 * WebView provides. This gives the page an object of that name and nothing
 * else: one method that forwards one string to one fixed channel. The app's
 * own bridge (preload.ts) is never loaded here, so Teller's or a bank's
 * pages cannot reach storage, keys or files. The main process accepts the
 * message only from this window's top frame and checks it fail-closed.
 */

import { contextBridge, ipcRenderer } from "electron";
import { DESKTOP_IPC } from "../../src/platform/desktopBridge";

contextBridge.exposeInMainWorld("ReactNativeWebView", {
  postMessage: (data: unknown): void => {
    if (typeof data === "string") ipcRenderer.send(DESKTOP_IPC.tellerConnectMessage, data);
  },
});
