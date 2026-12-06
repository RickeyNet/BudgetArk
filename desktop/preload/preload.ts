/**
 * BudgetArk - Desktop Preload
 * File: desktop/preload/preload.ts
 *
 * Runs in the sandboxed renderer before the app's script and publishes the
 * bridge object as `window.budgetarkDesktop`. It is the only place the UI
 * and the main process touch, and it is deliberately dumb: each method
 * forwards its arguments to one fixed channel. `ipcRenderer` itself is
 * never exposed, so page code cannot invent channels - it can only call
 * what is listed in DesktopBridge. All validation happens in the main
 * process, which is the side that can be trusted.
 */

import { contextBridge, ipcRenderer } from "electron";
import { DESKTOP_IPC, type DesktopBridge } from "../../src/platform/desktopBridge";

const bridge: DesktopBridge = {
  bridgeVersion: 1,
  platform: process.platform as DesktopBridge["platform"],
  storage: {
    getItem: (key) => ipcRenderer.invoke(DESKTOP_IPC.storageGet, key),
    setItem: (key, value) => ipcRenderer.invoke(DESKTOP_IPC.storageSet, key, value),
    removeItem: (key) => ipcRenderer.invoke(DESKTOP_IPC.storageRemove, key),
    multiSet: (pairs) => ipcRenderer.invoke(DESKTOP_IPC.storageMultiSet, pairs),
  },
  keyStore: {
    getItem: (alias) => ipcRenderer.invoke(DESKTOP_IPC.keyGet, alias),
    setItem: (alias, value) => ipcRenderer.invoke(DESKTOP_IPC.keySet, alias, value),
    deleteItem: (alias) => ipcRenderer.invoke(DESKTOP_IPC.keyDelete, alias),
  },
};

contextBridge.exposeInMainWorld("budgetarkDesktop", bridge);
