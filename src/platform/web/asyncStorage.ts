/**
 * BudgetArk - AsyncStorage stand-in (desktop / web)
 * File: src/platform/web/asyncStorage.ts
 *
 * Metro resolves `@react-native-async-storage/async-storage` to this file on
 * the web platform (see metro.config.js). It is NOT a second storage layer:
 * its only consumer is still src/storage/encryptedStorage.ts, which hands it
 * values that are already AES-256 + HMAC sealed. Nothing else may import it.
 *
 * In the desktop app the calls go over the bridge to a file in the user's
 * app-data folder, owned by the main process. In a plain browser tab there
 * is no bridge, and values live in a Map that dies with the tab -
 * deliberately not localStorage, so a layout preview never persists
 * anything.
 */

import { getDesktopBridge } from "../desktopBridge";

const memory = new Map<string, string>();

const AsyncStorage = {
  getItem: async (key: string): Promise<string | null> => {
    const bridge = getDesktopBridge();
    if (bridge) return bridge.storage.getItem(key);
    return memory.has(key) ? (memory.get(key) as string) : null;
  },

  setItem: async (key: string, value: string): Promise<void> => {
    const bridge = getDesktopBridge();
    if (bridge) return bridge.storage.setItem(key, value);
    memory.set(key, value);
  },

  removeItem: async (key: string): Promise<void> => {
    const bridge = getDesktopBridge();
    if (bridge) return bridge.storage.removeItem(key);
    memory.delete(key);
  },

  multiSet: async (pairs: readonly (readonly [string, string])[]): Promise<void> => {
    const bridge = getDesktopBridge();
    if (bridge) {
      return bridge.storage.multiSet(pairs.map(([k, v]) => [k, v]));
    }
    for (const [k, v] of pairs) memory.set(k, v);
  },
};

export default AsyncStorage;
