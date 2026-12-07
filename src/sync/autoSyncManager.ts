/**
 * BudgetArk - Auto-Sync Manager
 * File: src/sync/autoSyncManager.ts
 *
 * Monitors WiFi network changes and triggers automatic sync
 * when both devices are on the configured "home" network.
 * Only fires when the app is in the foreground.
 */

import { AppState, AppStateStatus, Platform, PermissionsAndroid } from "react-native";
import NetInfo, { NetInfoState } from "@react-native-community/netinfo";
import { configureNetInfo } from "./netInfoConfig";
import { getPairingState } from "./pairingStorage";
import { syncNow } from "./syncOrchestrator";
import type { SyncResult } from "./types";

const COOLDOWN_MS = 30_000;

// Configure NetInfo at module load - must happen before any NetInfo.fetch()
// or addEventListener call anywhere in the app, so SSID is available on iOS.
configureNetInfo();

let lastSyncAttempt = 0;
let unsubscribeNetInfo: (() => void) | null = null;
let appStateListener: any = null;
let isMonitoring = false;
// Defense-in-depth against the NetInfo + AppState double-fire on foreground:
// even though `lastSyncAttempt` is updated synchronously below, leaving both
// callers gated only by COOLDOWN_MS lets the second one start a parallel
// sync if the first call's `await getPairingState()` suspended. This flag
// short-circuits any second entry while a sync is mid-flight.
let syncInProgress = false;

type AutoSyncCallback = (result: SyncResult) => void;

/**
 * Auto-sync keys off the home WiFi network's name. The desktop app (the
 * web build in Electron) cannot read it, so there it is not offered and
 * monitoring never starts; Sync Now works the same everywhere.
 */
export const isAutoSyncSupported = (): boolean => Platform.OS !== "web";
let onSyncComplete: AutoSyncCallback | null = null;

/**
 * Request ACCESS_FINE_LOCATION on Android (required for SSID reads).
 * Returns true if permission is granted.
 */
export const requestLocationPermission = async (): Promise<boolean> => {
  if (Platform.OS !== "android") return true;
  try {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: "Location Permission",
        message:
          "BudgetArk needs location access to read your WiFi network name for auto-sync. Your location is never stored or shared.",
        buttonPositive: "Allow",
        buttonNegative: "Deny",
      }
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
};

const attemptAutoSync = async (): Promise<void> => {
  if (syncInProgress) return;

  // Rate limit
  const now = Date.now();
  if (now - lastSyncAttempt < COOLDOWN_MS) return;
  lastSyncAttempt = now;

  // Only sync in foreground
  if (AppState.currentState !== "active") return;

  const pairing = await getPairingState();
  if (!pairing?.autoSyncEnabled || !pairing.homeSSID) return;

  // Check current SSID
  const netState = await NetInfo.fetch();
  const currentSSID = getSSID(netState);
  if (!currentSSID || currentSSID !== pairing.homeSSID) return;

  // Attempt sync
  syncInProgress = true;
  try {
    const result = await syncNow();
    onSyncComplete?.(result);
  } catch {
    // Silently fail for auto-sync - user didn't explicitly request it
  } finally {
    syncInProgress = false;
  }
};

const getSSID = (state: NetInfoState): string | null => {
  if (state.type === "wifi" && state.isConnected) {
    return (state.details as any)?.ssid ?? null;
  }
  return null;
};

/**
 * Start monitoring network changes for auto-sync triggers.
 */
export const startMonitoring = (callback?: AutoSyncCallback): void => {
  if (isMonitoring || !isAutoSyncSupported()) return;
  isMonitoring = true;
  onSyncComplete = callback ?? null;



  // Listen for network state changes
  unsubscribeNetInfo = NetInfo.addEventListener((state) => {
    if (state.type === "wifi" && state.isConnected) {
      attemptAutoSync();
    }
  });

  // Listen for app coming to foreground
  appStateListener = AppState.addEventListener(
    "change",
    (nextState: AppStateStatus) => {
      if (nextState === "active") {
        attemptAutoSync();
      }
    }
  );
};

/**
 * Stop monitoring for auto-sync.
 */
export const stopMonitoring = (): void => {
  isMonitoring = false;
  onSyncComplete = null;

  if (unsubscribeNetInfo) {
    unsubscribeNetInfo();
    unsubscribeNetInfo = null;
  }

  if (appStateListener) {
    appStateListener.remove();
    appStateListener = null;
  }
};

/**
 * Get the current WiFi SSID (requires location permission on Android).
 */
export const getCurrentSSID = async (): Promise<string | null> => {

  const state = await NetInfo.fetch();
  return getSSID(state);
};
