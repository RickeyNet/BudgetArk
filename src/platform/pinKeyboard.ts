/**
 * BudgetArk - PIN entry from a physical keyboard
 * File: src/platform/pinKeyboard.ts
 *
 * The PIN pad is on-screen buttons, because on a phone that keeps the
 * system keyboard (and its autofill and clipboard) away from the PIN. On a
 * desktop there is no system keyboard to avoid, and clicking nine round
 * buttons with a mouse to unlock a finance app is absurd. This lets the
 * number keys, Backspace and Enter drive the same pad.
 *
 * Still not a text field: keys are read one at a time and never held
 * anywhere but the pad's own state, so there is nothing for autofill, a
 * password manager or paste to reach.
 *
 * On phones there is no desktop bridge and `subscribeToPinKeys` does
 * nothing.
 */

import { getDesktopBridge } from "./desktopBridge";

export type PinKey =
  | { kind: "digit"; digit: string }
  | { kind: "backspace" }
  | { kind: "submit" };

type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
};

/**
 * What a key press means to the PIN pad, or null when it is not for it.
 * Shortcuts (Ctrl/Alt/Meta held) and held-down repeats are ignored, so a
 * key resting under a book cannot fill in a PIN or burn through attempts.
 */
export const pinKeyFor = (event: KeyLike): PinKey | null => {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (event.repeat || event.isComposing) return null;
  if (/^[0-9]$/.test(event.key)) return { kind: "digit", digit: event.key };
  if (event.key === "Backspace") return { kind: "backspace" };
  if (event.key === "Enter") return { kind: "submit" };
  return null;
};

/**
 * Sends keyboard presses meant for the PIN pad to `onKey` while the pad is
 * on screen. Returns the function that stops listening.
 */
export const subscribeToPinKeys = (
  onKey: (key: PinKey) => void
): (() => void) => {
  if (!getDesktopBridge() || typeof document === "undefined") return () => {};
  const handler = (event: KeyboardEvent): void => {
    const key = pinKeyFor(event);
    if (!key) return;
    // Capture phase, and the key stops here: otherwise Enter would also
    // "press" whichever button happens to have keyboard focus (Cancel).
    event.preventDefault();
    event.stopPropagation();
    onKey(key);
  };
  document.addEventListener("keydown", handler, true);
  return () => document.removeEventListener("keydown", handler, true);
};
