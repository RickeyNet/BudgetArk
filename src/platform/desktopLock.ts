/**
 * BudgetArk - Desktop lock triggers
 * File: src/platform/desktopLock.ts
 *
 * When the app PIN should come back on a computer. A phone locks when the
 * app leaves the screen; a desktop window can sit open and visible for
 * hours, so that rule alone would leave an unlocked BudgetArk on a desk.
 * On top of the shared "hidden for a while" rule in AppLockGate, the
 * desktop app asks for the PIN again when:
 *
 *  - the computer locks or goes to sleep (told by the main process), or
 *  - nobody has touched BudgetArk's window for DESKTOP_IDLE_LOCK_MS.
 *
 * The inactivity clock is kept here, in the page, on purpose: the system's
 * own idle time is not reported reliably on every Linux desktop, and a
 * lock that silently never fires is worse than a simple one that does.
 *
 * On phones there is no desktop bridge and `subscribeToDesktopLock` does
 * nothing at all.
 */

import { getDesktopBridge } from "./desktopBridge";

/** Unused for this long, the desktop app asks for the PIN again. */
export const DESKTOP_IDLE_LOCK_MS = 5 * 60_000;
/** How often the inactivity clock is looked at. */
const IDLE_CHECK_MS = 15_000;

const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

export type IdleWatch = {
  /** The user did something. */
  touch(): void;
  /** True once per stretch of inactivity, when it reaches the timeout. */
  check(): boolean;
};

/**
 * The inactivity clock. Reads the wall clock rather than counting ticks,
 * so time that passed while the computer slept counts as inactivity.
 */
export const createIdleWatch = (
  timeoutMs: number,
  now: () => number
): IdleWatch => {
  let lastActivity = now();
  let fired = false;
  return {
    touch: () => {
      lastActivity = now();
      fired = false;
    },
    check: () => {
      if (fired || now() - lastActivity < timeoutMs) return false;
      fired = true;
      return true;
    },
  };
};

/**
 * Calls `onLock` whenever the desktop app should show its PIN screen.
 * Returns the function that stops listening. The caller decides whether
 * there is anything to lock (no PIN set means nothing happens).
 */
export const subscribeToDesktopLock = (onLock: () => void): (() => void) => {
  const bridge = getDesktopBridge();
  if (!bridge || typeof document === "undefined") return () => {};

  const watch = createIdleWatch(DESKTOP_IDLE_LOCK_MS, Date.now);
  const touch = (): void => watch.touch();
  for (const name of ACTIVITY_EVENTS) {
    document.addEventListener(name, touch, { capture: true, passive: true });
  }
  const timer = setInterval(() => {
    if (watch.check()) onLock();
  }, IDLE_CHECK_MS);
  const stopListening = bridge.window.onLockRequested(onLock);

  return () => {
    for (const name of ACTIVITY_EVENTS) {
      document.removeEventListener(name, touch, { capture: true });
    }
    clearInterval(timer);
    stopListening();
  };
};
