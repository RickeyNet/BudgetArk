/**
 * BudgetArk - Desktop Bridge Contract
 * File: src/platform/desktopBridge.ts
 *
 * The one typed seam between the app (running in Electron's sandboxed
 * renderer) and the desktop main process. The preload script
 * (desktop/preload/preload.ts) exposes an object of this shape as
 * `window.budgetarkDesktop`; the web stand-ins in src/platform/web/ are the
 * only code that reads it.
 *
 * Why it exists as its own file: the renderer has no Node access by design,
 * so everything privileged (the data file, the OS key store) is reached
 * through this narrow list. Keeping the list in one place makes "what can
 * the UI ask the main process to do?" answerable by reading one interface.
 * Do not add a general-purpose escape hatch (arbitrary fs, arbitrary fetch,
 * arbitrary IPC channel names) - every capability gets a named method.
 *
 * When the bridge is absent the app is running in a plain browser tab (the
 * `expo start --web` layout preview). The stand-ins then keep everything in
 * memory and persist nothing, so a browser preview can never leave
 * financial data in localStorage.
 */

export interface DesktopStorageBridge {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  multiSet(pairs: [string, string][]): Promise<void>;
}

/**
 * OS-backed secret store (Electron safeStorage: DPAPI on Windows, the
 * Secret Service / KWallet on Linux). Every method REJECTS when the OS
 * store is unavailable or would only obfuscate - there is no plaintext
 * fallback on this side of the bridge.
 */
export interface DesktopKeyStoreBridge {
  getItem(alias: string): Promise<string | null>;
  setItem(alias: string, value: string): Promise<void>;
  deleteItem(alias: string): Promise<void>;
}

export interface DesktopDocumentStat {
  kind: "file" | "directory" | "missing";
  /** Bytes for a file, 0 otherwise. */
  size: number;
}

export interface DesktopDocumentEntry {
  name: string;
  isDirectory: boolean;
  size: number;
}

/**
 * The app's private documents folder (auto-backups, receipt photos). Paths
 * are `[folder]` or `[folder, file]`, never absolute; the main process
 * decides where they land and refuses any write that is not a sealed
 * envelope (see desktopFilePolicy.ts).
 *
 * SYNCHRONOUS on purpose: these calls stand in for expo-file-system, whose
 * `File`/`Directory` API is synchronous (`file.exists`, `dir.list()`,
 * `file.write()`), and the callers are shared with the phones. Every method
 * throws on an invalid path or a refused write.
 */
export interface DesktopDocumentsBridge {
  stat(path: readonly string[]): DesktopDocumentStat;
  list(path: readonly string[]): DesktopDocumentEntry[];
  makeDirectory(path: readonly string[]): void;
  read(path: readonly string[]): string | null;
  write(path: readonly string[], value: string): void;
  remove(path: readonly string[]): void;
}

export interface DesktopOpenedFile {
  name: string;
  size: number;
  base64: string;
}

/**
 * Files the user moves in or out themselves, always through a native
 * dialog. The UI supplies content and a suggested name, never a location.
 */
export interface DesktopFilesBridge {
  /** Shows Save As. Resolves `saved: false` when the user cancels. */
  save(request: { suggestedName: string; base64: string }): Promise<{ saved: boolean }>;
  /** Shows Open for one file. Resolves null when the user cancels. */
  open(request: { extensions: readonly string[] }): Promise<DesktopOpenedFile | null>;
}

export interface DesktopNetRequest {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
}

export interface DesktopNetResponse {
  status: number;
  contentType: string;
  body: string;
}

export interface DesktopTellerExchange {
  host: string;
  port: number;
  certificatePem: string;
  privateKeyPem: string;
  /** One complete HTTP/1.1 request, as text. */
  request: string;
}

export type DesktopTellerReply =
  | { ok: true; base64: string }
  | { ok: false; reason: "network" | "tls" };

/**
 * Outbound network calls. This is NOT a general fetch: the main process
 * sends only requests that desktopEgressPolicy.ts recognises as one of the
 * app's existing destinations, and rejects everything else.
 */
export interface DesktopNetBridge {
  /** Rejects when the request is not allowlisted or the network fails. */
  request(spec: DesktopNetRequest): Promise<DesktopNetResponse>;
  /** One request/response over mutual TLS to Teller. Rejects if refused. */
  tellerExchange(spec: DesktopTellerExchange): Promise<DesktopTellerReply>;
}

export interface DesktopMessageRequest {
  title: string;
  message: string;
  /** Button labels in display order, at least one. */
  buttons: readonly string[];
  /** Index of the button Escape / closing the box selects, or -1 for none. */
  cancelIndex: number;
}

/**
 * The window itself: native message boxes, screenshot blocking, and the
 * operating system telling the app to lock.
 */
export interface DesktopWindowBridge {
  /**
   * Shows a native message box attached to the app window. Resolves the
   * index of the button pressed; closing the box resolves `cancelIndex`.
   * Rejects when the request is malformed.
   */
  showMessage(request: DesktopMessageRequest): Promise<number>;
  /**
   * True where the OS can keep this window out of screenshots and screen
   * recordings (Windows). False on Linux, where no such control exists -
   * the UI must say so instead of offering a switch that does nothing.
   */
  readonly captureBlockingSupported: boolean;
  /** Turns screenshot blocking on or off. Resolves whether it is now on. */
  setCaptureBlocked(blocked: boolean): Promise<boolean>;
  /**
   * Calls `listener` when the computer locks or goes to sleep. Returns the
   * function that stops listening. Carries no data in either direction.
   */
  onLockRequested(listener: () => void): () => void;
}

export interface DesktopBridge {
  /** Bumped when a method is removed or changes meaning. */
  readonly bridgeVersion: 1;
  readonly platform: "win32" | "linux" | "darwin";
  readonly storage: DesktopStorageBridge;
  readonly keyStore: DesktopKeyStoreBridge;
  readonly documents: DesktopDocumentsBridge;
  readonly files: DesktopFilesBridge;
  readonly net: DesktopNetBridge;
  readonly window: DesktopWindowBridge;
}

/** Reply envelope for the synchronous document channels. */
export type DesktopSyncReply<T> = { ok: true; value: T } | { ok: false };

/** Channel names shared by preload and main. Fixed list, never computed. */
export const DESKTOP_IPC = {
  storageGet: "budgetark:storage:get",
  storageSet: "budgetark:storage:set",
  storageRemove: "budgetark:storage:remove",
  storageMultiSet: "budgetark:storage:multiSet",
  keyGet: "budgetark:key:get",
  keySet: "budgetark:key:set",
  keyDelete: "budgetark:key:delete",
  documentStat: "budgetark:document:stat",
  documentList: "budgetark:document:list",
  documentMakeDirectory: "budgetark:document:makeDirectory",
  documentRead: "budgetark:document:read",
  documentWrite: "budgetark:document:write",
  documentRemove: "budgetark:document:remove",
  fileSave: "budgetark:file:save",
  fileOpen: "budgetark:file:open",
  netRequest: "budgetark:net:request",
  netTellerExchange: "budgetark:net:tellerExchange",
  windowShowMessage: "budgetark:window:showMessage",
  windowSetCaptureBlocked: "budgetark:window:setCaptureBlocked",
  /** Main to page, no payload: the computer locked or is going to sleep. */
  windowLockRequested: "budgetark:window:lockRequested",
} as const;

/** The bridge, or null in a plain browser tab. */
export const getDesktopBridge = (): DesktopBridge | null => {
  const candidate = (globalThis as { budgetarkDesktop?: DesktopBridge })
    .budgetarkDesktop;
  if (!candidate || candidate.bridgeVersion !== 1) return null;
  return candidate;
};
