/**
 * BudgetArk - Desktop screenshot blocking
 * File: src/platform/desktopCapture.ts
 *
 * Privacy mode on a computer. Phones block screenshots with FLAG_SECURE
 * (Android) or the screen guard (iOS); the desktop app asks the main
 * process to exclude its window from capture.
 *
 * That only exists on Windows. Linux gives an app no way to keep itself
 * out of a screenshot, so there the guard is null and the Settings row
 * says the feature is unavailable. A switch that reads "blocked" while
 * nothing is blocked would be a broken promise, so this file never
 * reports success the OS did not give.
 */

import { getDesktopBridge } from "./desktopBridge";

/** Same two calls as the phones' native privacy modules. */
export type CaptureGuard = {
  enable(): void;
  disable(): void;
};

/** True only on a desktop whose OS really blocks capture. */
export const desktopCanBlockCapture = (): boolean =>
  getDesktopBridge()?.window.captureBlockingSupported === true;

/**
 * The desktop guard, or null on phones, in a browser tab, and on a desktop
 * that cannot block capture.
 */
export const getDesktopCaptureGuard = (): CaptureGuard | null => {
  const bridge = getDesktopBridge();
  if (!bridge || bridge.window.captureBlockingSupported !== true) return null;
  const apply = (blocked: boolean): void => {
    // Best effort, like the native modules: nothing to tell the user here.
    bridge.window.setCaptureBlocked(blocked).catch(() => {});
  };
  return { enable: () => apply(true), disable: () => apply(false) };
};
