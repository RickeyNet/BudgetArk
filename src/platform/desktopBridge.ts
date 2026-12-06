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

export interface DesktopBridge {
  /** Bumped when a method is removed or changes meaning. */
  readonly bridgeVersion: 1;
  readonly platform: "win32" | "linux" | "darwin";
  readonly storage: DesktopStorageBridge;
  readonly keyStore: DesktopKeyStoreBridge;
}

/** Channel names shared by preload and main. Fixed list, never computed. */
export const DESKTOP_IPC = {
  storageGet: "budgetark:storage:get",
  storageSet: "budgetark:storage:set",
  storageRemove: "budgetark:storage:remove",
  storageMultiSet: "budgetark:storage:multiSet",
  keyGet: "budgetark:key:get",
  keySet: "budgetark:key:set",
  keyDelete: "budgetark:key:delete",
} as const;

/** The bridge, or null in a plain browser tab. */
export const getDesktopBridge = (): DesktopBridge | null => {
  const candidate = (globalThis as { budgetarkDesktop?: DesktopBridge })
    .budgetarkDesktop;
  if (!candidate || candidate.bridgeVersion !== 1) return null;
  return candidate;
};
