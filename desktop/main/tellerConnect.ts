/**
 * BudgetArk - Teller Connect Window
 * File: desktop/main/tellerConnect.ts
 *
 * Opens Teller Connect (Teller's bank-login widget, with the user's own
 * application id) in a window of its own, for the desktop "Link with
 * Teller" step. Phones show the same page in a WebView inside the app; the
 * desktop app's page cannot embed it (its CSP forbids outside content, on
 * purpose), and should not: the bank's login page has no business sharing a
 * process or storage with the app.
 *
 * So the window is held apart:
 *  - its own in-memory session ("teller-connect"), wiped when the window
 *    closes, so no bank cookie or Teller state outlives the sign-in;
 *  - sandboxed, no Node, and the app's bridge preload is NOT loaded - only
 *    tellerPreload.ts, which can send one string to one channel;
 *  - every web permission denied, requests limited to https / wss / local
 *    (desktopTellerPolicy.ts), no navigation away from the page, pop-ups
 *    only for https (or blank, then https) and only inside the same session;
 *  - modal to the app window, so the app waits for the answer.
 *
 * The outcome message is accepted only from this window's top frame and is
 * parsed fail-closed (parseTellerConnectMessage) before the page is told.
 * The access token passes through here to the page and is never logged.
 *
 * This adds no network destination beyond the phones' (CLAUDE.md rule 4):
 * Teller is on the allowlist, and the window loads exactly what the phones'
 * WebView loads.
 */

import path from "path";
import {
  BrowserWindow,
  ipcMain,
  session,
  type IpcMainEvent,
  type Session,
} from "electron";
import {
  DESKTOP_IPC,
  type DesktopTellerConnectReply,
} from "../../src/platform/desktopBridge";
import {
  isAllowedTellerPopup,
  isAllowedTellerWindowRequest,
  parseTellerConnectRequest,
} from "../../src/platform/desktopTellerPolicy";
import {
  TELLER_CONNECT_BASE_URL,
  buildTellerConnectHtml,
  parseTellerConnectMessage,
} from "../../src/services/connections/tellerConnectPage";

/** In-memory (no "persist:" prefix): nothing of it is written to disk. */
const PARTITION = "teller-connect";

type Pending = {
  window: BrowserWindow;
  settle: (reply: DesktopTellerConnectReply) => void;
};

export class TellerConnectWindows {
  private pending: Pending | null = null;
  private sessionReady: Session | null = null;

  constructor(
    private readonly preloadPath: string,
    private readonly devTools: boolean
  ) {
    ipcMain.on(DESKTOP_IPC.tellerConnectMessage, (event, raw) => this.onMessage(event, raw));
  }

  /** Opens the window; resolves with its outcome (closing it is "exit"). */
  open(parent: BrowserWindow, request: unknown): Promise<DesktopTellerConnectReply> {
    const parsed = parseTellerConnectRequest(request);
    if (!parsed) return Promise.reject(new Error("Invalid Teller Connect request"));
    if (this.pending) {
      this.pending.window.focus();
      return Promise.reject(new Error("Teller Connect is already open"));
    }

    const ses = this.tellerSession();
    const win = new BrowserWindow({
      parent,
      modal: true,
      width: 460,
      height: 720,
      minWidth: 360,
      minHeight: 560,
      show: false,
      title: "Teller Connect",
      autoHideMenuBar: true,
      backgroundColor: "#ffffff",
      webPreferences: {
        session: ses,
        preload: this.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        webviewTag: false,
        devTools: this.devTools,
        spellcheck: false,
      },
    });
    this.holdApart(win, ses);

    return new Promise<DesktopTellerConnectReply>((resolve) => {
      let settled = false;
      const settle = (reply: DesktopTellerConnectReply): void => {
        if (settled) return;
        settled = true;
        this.pending = null;
        resolve(reply);
        if (!win.isDestroyed()) win.close();
      };
      this.pending = { window: win, settle };
      // Closing mid-load makes loadURL reject; that is the user leaving,
      // not Teller failing.
      let closing = false;
      win.on("close", () => {
        closing = true;
      });
      win.on("closed", () => {
        settle({ type: "exit" });
        // Nothing from the sign-in survives it: cookies, storage, cache.
        void ses.clearStorageData().catch(() => {});
        void ses.clearCache().catch(() => {});
      });
      win.once("ready-to-show", () => win.show());
      const html = buildTellerConnectHtml(parsed.applicationId, parsed.environment);
      void win
        .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`, {
          baseURLForDataURL: TELLER_CONNECT_BASE_URL,
        })
        .catch(() => settle(closing || win.isDestroyed() ? { type: "exit" } : { type: "failure" }));
    });
  }

  /** Closes the window if open; its `open` resolves "exit". */
  cancel(): void {
    const current = this.pending;
    if (current && !current.window.isDestroyed()) current.window.close();
  }

  private onMessage(event: IpcMainEvent, raw: unknown): void {
    const current = this.pending;
    if (!current || current.window.isDestroyed()) return;
    // Only the Connect page itself - not a frame inside it, not a pop-up.
    if (event.sender !== current.window.webContents) return;
    if (event.senderFrame !== current.window.webContents.mainFrame) return;
    const outcome = parseTellerConnectMessage(raw);
    if (outcome) current.settle(outcome);
  }

  /** The session's rules, set once: it is reused, and wiped after each use. */
  private tellerSession(): Session {
    if (this.sessionReady) return this.sessionReady;
    const ses = session.fromPartition(PARTITION, { cache: false });
    ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.webRequest.onBeforeRequest((details, callback) =>
      callback({ cancel: !isAllowedTellerWindowRequest(details.url) })
    );
    ses.on("will-download", (event) => event.preventDefault());
    this.sessionReady = ses;
    return ses;
  }

  /** Navigation and pop-up rules for the Connect window and its pop-ups. */
  private holdApart(win: BrowserWindow, ses: Session): void {
    const contents = win.webContents;
    // The Connect page is the only top-level page; the widget runs in an
    // iframe inside it.
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) =>
      isAllowedTellerPopup(url)
        ? {
            action: "allow",
            overrideBrowserWindowOptions: {
              parent: win,
              autoHideMenuBar: true,
              webPreferences: {
                session: ses,
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
                webviewTag: false,
                devTools: this.devTools,
                spellcheck: false,
              },
            },
          }
        : { action: "deny" }
    );
    contents.on("did-create-window", (popup) => {
      // A bank's login pop-up may move between its own https pages, and
      // nowhere else; it opens nothing further.
      popup.webContents.on("will-navigate", (event, target) => {
        if (!target.startsWith("https://")) event.preventDefault();
      });
      popup.webContents.on("will-redirect", (event, target) => {
        if (!target.startsWith("https://")) event.preventDefault();
      });
      popup.webContents.on("will-attach-webview", (event) => event.preventDefault());
      popup.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    });
  }
}

/** Where the bundled Teller window preload sits next to main.js. */
export const tellerPreloadPath = (buildDir: string): string =>
  path.join(buildDir, "tellerPreload.js");
