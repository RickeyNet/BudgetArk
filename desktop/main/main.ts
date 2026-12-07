/**
 * BudgetArk - Desktop Main Process
 * File: desktop/main/main.ts
 *
 * Entry point of the Windows/Linux app. It owns everything the UI is not
 * trusted to do itself: the data folder, the OS key store, and the decision
 * about what may load, navigate, or leave the window. The UI is the same
 * React Native code as the phones, exported for web and loaded into a
 * sandboxed renderer with no Node access; it reaches this process only
 * through the named calls in src/platform/desktopBridge.ts.
 *
 * Startup is fail-closed: if the operating system cannot protect the
 * storage master key, the app shows why and quits without ever loading the
 * UI. It never runs "just without encryption".
 *
 * Nothing here logs: no console output in production, and never keys,
 * values or file contents (CLAUDE.md rule 14).
 */

import { readFile } from "fs/promises";
import path from "path";
import {
  BrowserWindow,
  app,
  dialog,
  ipcMain,
  net,
  powerMonitor,
  protocol,
  safeStorage,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from "electron";
import {
  DESKTOP_IPC,
  type DesktopSyncReply,
} from "../../src/platform/desktopBridge";
import {
  canBlockCapture,
  parseMessageRequest,
} from "../../src/platform/desktopWindowPolicy";
import { DocumentStore } from "./documentStore";
import { Egress } from "./egress";
import { FileStore } from "./fileStore";
import {
  KeyStore,
  KeyStoreUnavailableError,
  assertKeyStoreUsable,
  linuxPasswordStoreSwitch,
} from "./keyStore";
import {
  APP_ORIGIN,
  APP_SCHEME,
  CONTENT_SECURITY_POLICY,
  isAppUrl,
  isSafeExternalUrl,
  resolveAppFile,
} from "./staticFiles";
import { LanSync } from "./lanSync";
import { TellerConnectWindows, tellerPreloadPath } from "./tellerConnect";
import { UserFiles } from "./userFiles";

/** The exported web build, copied next to the compiled main script. */
const WEB_ROOT = path.join(__dirname, "..", "web-dist");
const PRELOAD = path.join(__dirname, "preload.js");

/** The app icon, copied beside the archive by electron-builder.yml. */
const WINDOW_ICON = path.join(process.resourcesPath, "icon.png");

/** Must match appId in electron-builder.yml: Windows ties the two together. */
const WINDOWS_APP_ID = "com.budgetark.desktop";

// Every renderer is sandboxed, including any created by mistake later.
app.enableSandbox();

if (app.isPackaged) {
  // An installed app is not a debugging target. Chromium's remote-debugging
  // switches would let any local program read and drive the open window,
  // PIN lock or not; the Node inspector is already off (electron-builder.yml).
  app.commandLine.removeSwitch("remote-debugging-port");
  app.commandLine.removeSwitch("remote-debugging-pipe");
} else if (!app.commandLine.hasSwitch("user-data-dir")) {
  // A development run keeps its data apart from an installed copy on the
  // same machine, so test entries never land in real finances.
  app.setPath("userData", path.join(app.getPath("appData"), "BudgetArk-dev"));
}

if (process.platform === "win32") app.setAppUserModelId(WINDOWS_APP_ID);

// Must run before `ready`: see linuxPasswordStoreSwitch.
const passwordStore = linuxPasswordStoreSwitch(process.platform, process.env);
if (passwordStore) app.commandLine.appendSwitch("password-store", passwordStore);

// `standard` + `secure` give the page a real origin and a secure context
// (WebCrypto needs one for PBKDF2). Must be registered before `ready`.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

const serveApp = async (request: Request): Promise<Response> => {
  const securityHeaders = {
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  const resolved = resolveAppFile(WEB_ROOT, request.url);
  if (!resolved || request.method !== "GET") {
    return new Response(null, { status: 404, headers: securityHeaders });
  }
  try {
    const body = await readFile(resolved.filePath);
    return new Response(new Uint8Array(body), {
      status: 200,
      headers: { ...securityHeaders, "Content-Type": resolved.contentType },
    });
  } catch {
    return new Response(null, { status: 404, headers: securityHeaders });
  }
};

/**
 * Only the app's own top-level page may call the bridge. A frame from any
 * other origin (there should never be one) is refused.
 */
const assertTrustedSender = (event: IpcMainInvokeEvent | IpcMainEvent): void => {
  const frame = event.senderFrame;
  if (!frame || frame.parent !== null || !isAppUrl(frame.url)) {
    throw new Error("Untrusted caller");
  }
};

const registerBridge = (
  store: FileStore,
  keys: KeyStore,
  documents: DocumentStore,
  egress: Egress,
  teller: TellerConnectWindows,
  lanSync: LanSync
): void => {
  const handle = (
    channel: string,
    handler: (...args: unknown[]) => Promise<unknown>
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      assertTrustedSender(event);
      return handler(...args);
    });
  };

  // Arguments arrive from the renderer untyped; FileStore and KeyStore
  // validate every key, alias and value themselves and throw on mismatch.
  handle(DESKTOP_IPC.storageGet, (key) => store.getItem(key as string));
  handle(DESKTOP_IPC.storageSet, (key, value) =>
    store.setItem(key as string, value as string)
  );
  handle(DESKTOP_IPC.storageRemove, (key) => store.removeItem(key as string));
  handle(DESKTOP_IPC.storageMultiSet, (pairs) => {
    if (
      !Array.isArray(pairs) ||
      !pairs.every((pair) => Array.isArray(pair) && pair.length === 2)
    ) {
      throw new Error("Invalid multiSet payload");
    }
    return store.multiSet(pairs as [string, string][]);
  });
  handle(DESKTOP_IPC.keyGet, (alias) => keys.getItem(alias as string));
  handle(DESKTOP_IPC.keySet, (alias, value) =>
    keys.setItem(alias as string, value as string)
  );
  handle(DESKTOP_IPC.keyDelete, (alias) => keys.deleteItem(alias as string));

  // The document channels are synchronous (see DesktopDocumentsBridge). A
  // reply is ALWAYS set - an unanswered sendSync would freeze the page -
  // and a failure carries no detail back, only that it failed.
  const handleSync = (
    channel: string,
    handler: (...args: unknown[]) => unknown
  ): void => {
    ipcMain.on(channel, (event, ...args) => {
      let reply: DesktopSyncReply<unknown> = { ok: false };
      try {
        assertTrustedSender(event);
        reply = { ok: true, value: handler(...args) };
      } catch {
        reply = { ok: false };
      }
      event.returnValue = reply;
    });
  };

  // DocumentStore validates every path and refuses unsealed content.
  handleSync(DESKTOP_IPC.documentStat, (target) => documents.stat(target));
  handleSync(DESKTOP_IPC.documentList, (target) => documents.list(target));
  handleSync(DESKTOP_IPC.documentMakeDirectory, (target) =>
    documents.makeDirectory(target)
  );
  handleSync(DESKTOP_IPC.documentRead, (target) => documents.read(target));
  handleSync(DESKTOP_IPC.documentWrite, (target, value) =>
    documents.write(target, value)
  );
  handleSync(DESKTOP_IPC.documentRemove, (target) => documents.remove(target));

  // Save As / Open: the dialog is attached to the window that asked, and
  // the user's answer is the only source of a file location.
  const userFilesFor = (event: IpcMainInvokeEvent): UserFiles => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) throw new Error("No window");
    return new UserFiles(
      {
        showSave: (options) => dialog.showSaveDialog(win, options),
        showOpen: (options) =>
          dialog.showOpenDialog(win, { ...options, properties: ["openFile"] }),
      },
      app.getPath("documents")
    );
  };
  ipcMain.handle(DESKTOP_IPC.fileSave, (event, request) => {
    assertTrustedSender(event);
    return userFilesFor(event).save(request);
  });
  ipcMain.handle(DESKTOP_IPC.fileOpen, (event, request) => {
    assertTrustedSender(event);
    return userFilesFor(event).open(request);
  });

  // Egress validates each request against the allowlist and throws on
  // anything else; the page has no other way to reach the network.
  handle(DESKTOP_IPC.netRequest, (spec) => egress.request(spec));
  handle(DESKTOP_IPC.netTellerExchange, (spec) => egress.tellerExchange(spec));

  const windowFor = (event: IpcMainInvokeEvent): BrowserWindow => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) throw new Error("No window");
    return win;
  };

  // The desktop form of the phone's system alert (confirmations, errors).
  // The text is shown and forgotten: never logged, never stored.
  ipcMain.handle(DESKTOP_IPC.windowShowMessage, async (event, request) => {
    assertTrustedSender(event);
    const parsed = parseMessageRequest(request);
    if (!parsed) throw new Error("Invalid message request");
    // Windows reads "&" in a label as a keyboard-shortcut marker.
    const buttons = parsed.buttons.map((label) =>
      process.platform === "win32" ? label.replace(/&/g, "&&") : label
    );
    const { response } = await dialog.showMessageBox(windowFor(event), {
      type: "none",
      title: "BudgetArk",
      message: parsed.title || parsed.message,
      detail: parsed.title ? parsed.message : undefined,
      buttons,
      noLink: true,
      // With no cancel button, closing the box must not count as pressing
      // one: an index past the end is reported, which the page reads as
      // "dismissed".
      cancelId: parsed.cancelIndex >= 0 ? parsed.cancelIndex : buttons.length,
      // Enter picks the cancel button when there is one, so a destructive
      // confirmation is never one stray keypress away.
      defaultId: parsed.cancelIndex >= 0 ? parsed.cancelIndex : 0,
    });
    return response;
  });

  // Teller Connect: a separate, sandboxed window (tellerConnect.ts), modal
  // to the app window that asked. The request is validated there.
  ipcMain.handle(DESKTOP_IPC.tellerConnect, (event, request) => {
    assertTrustedSender(event);
    return teller.open(windowFor(event), request);
  });
  ipcMain.handle(DESKTOP_IPC.tellerCancel, (event) => {
    assertTrustedSender(event);
    teller.cancel();
  });

  // Partner sync over the LAN (lanSync.ts): sockets and mDNS held here,
  // bytes relayed to the page, which runs the unchanged sync protocol.
  // Every call ties the sockets to the calling page, so they all close
  // when it reloads or goes away.
  const handleLanSync = (
    channel: string,
    handler: (...args: unknown[]) => unknown
  ): void => {
    ipcMain.handle(channel, async (event, ...args) => {
      assertTrustedSender(event);
      lanSync.attach(event.sender);
      return handler(...args);
    });
  };
  handleLanSync(DESKTOP_IPC.syncListen, () => lanSync.listen());
  handleLanSync(DESKTOP_IPC.syncCloseServer, (serverId) => lanSync.closeServer(serverId));
  handleLanSync(DESKTOP_IPC.syncConnect, (host, port) => lanSync.connect(host, port));
  handleLanSync(DESKTOP_IPC.syncWrite, (socketId, base64) => lanSync.write(socketId, base64));
  handleLanSync(DESKTOP_IPC.syncDestroy, (socketId) => lanSync.destroy(socketId));
  handleLanSync(DESKTOP_IPC.syncPublish, (request) => lanSync.publish(request));
  handleLanSync(DESKTOP_IPC.syncUnpublish, () => lanSync.unpublish());
  handleLanSync(DESKTOP_IPC.syncBrowse, () => lanSync.browse());
  handleLanSync(DESKTOP_IPC.syncStopBrowse, () => lanSync.stopBrowse());
  handleLanSync(DESKTOP_IPC.syncLocalAddress, () => lanSync.localAddress());

  // Privacy mode. Where the OS cannot enforce it the answer is `false`,
  // never a pretend success.
  ipcMain.handle(DESKTOP_IPC.windowSetCaptureBlocked, (event, blocked) => {
    assertTrustedSender(event);
    if (typeof blocked !== "boolean") throw new Error("Invalid request");
    if (!canBlockCapture(process.platform)) return false;
    windowFor(event).setContentProtection(blocked);
    return blocked;
  });
};

/**
 * Tells the page to show its PIN screen when the computer locks or goes to
 * sleep, so an unlocked BudgetArk is not what greets whoever wakes it. The
 * page decides what to do (nothing, when no PIN is set); the signal carries
 * no data. `lock-screen` exists on Windows only - on Linux the page's own
 * inactivity timer and the sleep signal cover it.
 */
const forwardLockSignals = (): void => {
  const requestLock = (): void => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(DESKTOP_IPC.windowLockRequested);
      }
    }
  };
  powerMonitor.on("lock-screen", requestLock);
  powerMonitor.on("suspend", requestLock);
};

const createWindow = (): BrowserWindow => {
  const win = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 380,
    minHeight: 600,
    show: false,
    backgroundColor: "#111411",
    autoHideMenuBar: true,
    // X11 only: Wayland and Windows take the icon from the installed app.
    ...(app.isPackaged && process.platform === "linux" ? { icon: WINDOW_ICON } : {}),
    webPreferences: {
      preload: PRELOAD,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
      spellcheck: false, // spellcheck can send typed text to a remote service
    },
  });

  // The window shows exactly one page. Anything else is refused; https and
  // mailto links are handed to the OS browser / mail client instead.
  win.webContents.on("will-navigate", (event, target) => {
    if (!isAppUrl(target)) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-attach-webview", (event) => event.preventDefault());

  win.once("ready-to-show", () => win.show());
  void win.loadURL(`${APP_ORIGIN}/`);
  return win;
};

const refuseToStart = (error: unknown): void => {
  const weakBackend =
    error instanceof KeyStoreUnavailableError && error.reason === "weak-backend";
  dialog.showErrorBox(
    "BudgetArk can't protect your data on this computer",
    process.platform === "linux"
      ? "BudgetArk encrypts everything it stores with a key kept in your " +
          "desktop's password manager (GNOME Keyring, KWallet, or another " +
          "Secret Service provider)." +
          (weakBackend
            ? " This session only offers unencrypted storage."
            : " None is available in this session.") +
          "\n\nInstall and unlock one, then start BudgetArk again. Nothing " +
          "has been stored."
      : "BudgetArk encrypts everything it stores with a key protected by " +
          "your Windows account, and that protection is not available " +
          "right now.\n\nNothing has been stored."
  );
  app.exit(1);
};

/**
 * Chromium's process sandbox is part of how the UI is kept away from the
 * data folder and the key store. An AppImage on a system that forbids
 * unprivileged user namespaces can only start with `--no-sandbox`, and its
 * launcher adds the switch by itself. Running anyway would be "just
 * without the sandbox", so the app stops and says which download works.
 */
const refuseUnsandboxed = (): void => {
  dialog.showErrorBox(
    "BudgetArk won't run without its sandbox",
    "This copy of BudgetArk was started with the sandbox switched off " +
      "(--no-sandbox). The sandbox keeps the part of the app that draws " +
      "the screen away from your files and your encryption key.\n\n" +
      (process.platform === "linux"
        ? "Some Linux systems cannot sandbox an AppImage. Install the " +
          ".deb or pacman package of BudgetArk instead; it sets the " +
          "sandbox up when it is installed."
        : "Start BudgetArk from its normal shortcut.") +
      "\n\nNothing has been opened."
  );
  app.exit(1);
};

const start = async (): Promise<void> => {
  // process.argv, not app.commandLine: enableSandbox() removes the switch
  // from the latter, but by then the helper processes have already been
  // started without their namespace isolation (observed on Electron 45).
  if (app.isPackaged && process.argv.includes("--no-sandbox")) {
    refuseUnsandboxed();
    return;
  }

  // Deny every web permission (camera, mic, location, notifications...).
  // Features that need one get an explicit, reviewed exception later.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false)
  );
  session.defaultSession.setPermissionCheckHandler(() => false);

  try {
    await assertKeyStoreUsable(safeStorage, process.platform);
  } catch (error) {
    refuseToStart(error);
    return;
  }

  const dataDir = app.getPath("userData");
  registerBridge(
    new FileStore(path.join(dataDir, "storage")),
    new KeyStore(path.join(dataDir, "keys"), safeStorage, process.platform),
    new DocumentStore(path.join(dataDir, "documents")),
    // Chromium's network stack: honours the system proxy and trust store.
    new Egress((url, init) => net.fetch(url, init)),
    new TellerConnectWindows(tellerPreloadPath(__dirname), !app.isPackaged),
    new LanSync()
  );
  protocol.handle(APP_SCHEME, serveApp);
  forwardLockSignals();
  createWindow();
};

if (!app.requestSingleInstanceLock()) {
  // Two instances would race each other's writes to the same data folder.
  app.quit();
} else {
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(start);
}
