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
import {
  DESKTOP_IPC,
  type DesktopBridge,
  type DesktopSyncReply,
} from "../../src/platform/desktopBridge";
import { canBlockCapture } from "../../src/platform/desktopWindowPolicy";

/**
 * Synchronous call for the document channels. The main process always
 * answers with an envelope; a refusal becomes a plain throw with no detail.
 */
const callSync = <T>(channel: string, ...args: unknown[]): T => {
  const reply = ipcRenderer.sendSync(channel, ...args) as DesktopSyncReply<T> | undefined;
  if (!reply || !reply.ok) throw new Error("Document request refused");
  return reply.value;
};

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
  documents: {
    stat: (target) => callSync(DESKTOP_IPC.documentStat, target),
    list: (target) => callSync(DESKTOP_IPC.documentList, target),
    makeDirectory: (target) => callSync(DESKTOP_IPC.documentMakeDirectory, target),
    read: (target) => callSync(DESKTOP_IPC.documentRead, target),
    write: (target, value) => callSync(DESKTOP_IPC.documentWrite, target, value),
    remove: (target) => callSync(DESKTOP_IPC.documentRemove, target),
  },
  files: {
    save: (request) => ipcRenderer.invoke(DESKTOP_IPC.fileSave, request),
    open: (request) => ipcRenderer.invoke(DESKTOP_IPC.fileOpen, request),
  },
  net: {
    request: (spec) => ipcRenderer.invoke(DESKTOP_IPC.netRequest, spec),
    tellerExchange: (spec) => ipcRenderer.invoke(DESKTOP_IPC.netTellerExchange, spec),
  },
  window: {
    showMessage: (request) =>
      ipcRenderer.invoke(DESKTOP_IPC.windowShowMessage, request),
    captureBlockingSupported: canBlockCapture(process.platform),
    setCaptureBlocked: (blocked) =>
      ipcRenderer.invoke(DESKTOP_IPC.windowSetCaptureBlocked, blocked),
    onLockRequested: (listener) => {
      // The page's function is never handed the IPC event object.
      const handler = (): void => listener();
      ipcRenderer.on(DESKTOP_IPC.windowLockRequested, handler);
      return () => {
        ipcRenderer.removeListener(DESKTOP_IPC.windowLockRequested, handler);
      };
    },
  },
  teller: {
    connect: (request) => ipcRenderer.invoke(DESKTOP_IPC.tellerConnect, request),
    cancel: () => ipcRenderer.invoke(DESKTOP_IPC.tellerCancel),
  },
  sync: {
    listen: () => ipcRenderer.invoke(DESKTOP_IPC.syncListen),
    closeServer: (serverId) => ipcRenderer.invoke(DESKTOP_IPC.syncCloseServer, serverId),
    connect: (host, port) => ipcRenderer.invoke(DESKTOP_IPC.syncConnect, host, port),
    write: (socketId, base64) => ipcRenderer.invoke(DESKTOP_IPC.syncWrite, socketId, base64),
    destroy: (socketId) => ipcRenderer.invoke(DESKTOP_IPC.syncDestroy, socketId),
    publish: (request) => ipcRenderer.invoke(DESKTOP_IPC.syncPublish, request),
    unpublish: () => ipcRenderer.invoke(DESKTOP_IPC.syncUnpublish),
    browse: () => ipcRenderer.invoke(DESKTOP_IPC.syncBrowse),
    stopBrowse: () => ipcRenderer.invoke(DESKTOP_IPC.syncStopBrowse),
    localAddress: () => ipcRenderer.invoke(DESKTOP_IPC.syncLocalAddress),
    onEvent: (listener) => {
      // The page's function gets the event's data only, never the IPC event.
      const handler = (_event: unknown, payload: unknown): void =>
        listener(payload as Parameters<typeof listener>[0]);
      ipcRenderer.on(DESKTOP_IPC.syncEvent, handler);
      return () => {
        ipcRenderer.removeListener(DESKTOP_IPC.syncEvent, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld("budgetarkDesktop", bridge);
