/**
 * BudgetArk - SecureStore stand-in (desktop / web)
 * File: src/platform/web/secureStore.ts
 *
 * Metro resolves `expo-secure-store` to this file on the web platform. It
 * covers exactly the calls encryptedStorage makes for the master key.
 *
 * Desktop: the key goes to the OS secret store through the bridge. If the
 * OS store is missing or can only obfuscate, the bridge rejects - this file
 * never catches that and never substitutes its own storage. (The desktop
 * shell additionally refuses to open the app window in that state, because
 * encryptedStorage's phone-era behaviour on a key-store failure is to write
 * non-secret data as plaintext, which desktop must not do.)
 *
 * Plain browser tab: the key lives in memory for the life of the tab, next
 * to data that also lives only in memory (see asyncStorage.ts).
 */

import { getDesktopBridge } from "../desktopBridge";

/** iOS keychain attribute; carried for API shape only, ignored here. */
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 6;

export type SecureStoreOptions = {
  keychainAccessible?: number;
};

const memory = new Map<string, string>();

export const getItemAsync = async (
  key: string,
  _options?: SecureStoreOptions
): Promise<string | null> => {
  const bridge = getDesktopBridge();
  if (bridge) return bridge.keyStore.getItem(key);
  return memory.has(key) ? (memory.get(key) as string) : null;
};

export const setItemAsync = async (
  key: string,
  value: string,
  _options?: SecureStoreOptions
): Promise<void> => {
  const bridge = getDesktopBridge();
  if (bridge) return bridge.keyStore.setItem(key, value);
  memory.set(key, value);
};

export const deleteItemAsync = async (
  key: string,
  _options?: SecureStoreOptions
): Promise<void> => {
  const bridge = getDesktopBridge();
  if (bridge) return bridge.keyStore.deleteItem(key);
  memory.delete(key);
};
