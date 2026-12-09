/**
 * BudgetArk - Confirm dialog (the one confirmation / message window)
 * File: src/utils/confirmDialog.ts
 *
 * Every "Delete this?" and every "Couldn't save" in the app used to be a
 * system `Alert.alert`, which ignores the app's theme (user report: the
 * remove confirmation was a phone pop-up). `showConfirm()` (components/ConfirmHost) takes the same
 * arguments and shows the themed dialog instead - one piece of code for
 * every confirmation window.
 *
 * A dialog has to be drawn by a `ConfirmHost` (components/ConfirmHost).
 * One is mounted at the app root and one inside EVERY Modal, and the
 * request goes to the host mounted last - the topmost open sheet. That is
 * deliberate: iOS presents a Modal from the view controller it is rendered
 * in, so a dialog rendered at the root while a sheet is open is silently
 * never shown. `confirmHostCoverage.test.ts` fails if a file with a Modal
 * has no host.
 *
 * No host at all (it should never happen) falls back to the system alert:
 * a confirmation that cannot be shown must never be lost, and must never
 * count as "yes".
 *
 * This file is the pure part - the host registry and the request shape -
 * with no React or React Native imports, so it runs under plain Node Jest.
 */

export type ConfirmButtonStyle = "default" | "cancel" | "destructive";

export interface ConfirmButton {
  text?: string;
  onPress?: () => void;
  style?: ConfirmButtonStyle;
}

export interface ConfirmRequest {
  title: string;
  message?: string;
  /** Never empty: a call without buttons gets a single OK. */
  buttons: ConfirmButton[];
}

/** A dialog is showing at most 3 buttons, like the system alert on Android. */
export const MAX_CONFIRM_BUTTONS = 3;

export const planConfirm = (
  title: string,
  message: string | undefined,
  buttons: readonly ConfirmButton[] | undefined,
  okLabel: string
): ConfirmRequest => ({
  title,
  message: message || undefined,
  buttons:
    buttons && buttons.length > 0
      ? buttons.slice(0, MAX_CONFIRM_BUTTONS)
      : [{ text: okLabel }],
});

/**
 * The button a hardware Back press stands for: the cancel button, else the
 * only button. A dialog offering two real choices and no cancel is not
 * dismissable by Back - Back must never pick a side.
 */
export const backButtonOf = (request: ConfirmRequest): ConfirmButton | undefined =>
  request.buttons.find((button) => button.style === "cancel") ??
  (request.buttons.length === 1 ? request.buttons[0] : undefined);

/** Two buttons sit side by side; three stack so long labels still fit. */
export const stacksButtons = (request: ConfirmRequest): boolean =>
  request.buttons.length > 2;

export type ConfirmPresenter = (request: ConfirmRequest) => void;

interface HostEntry {
  id: number;
  present: ConfirmPresenter;
}

const hosts: HostEntry[] = [];
let nextHostId = 1;

/** Called by a mounted ConfirmHost; returns its unregister function. */
export const registerConfirmHost = (present: ConfirmPresenter): (() => void) => {
  const entry: HostEntry = { id: nextHostId++, present };
  hosts.push(entry);
  return () => {
    const index = hosts.findIndex((host) => host.id === entry.id);
    if (index >= 0) hosts.splice(index, 1);
  };
};

/** The host that should draw the next dialog: the one mounted last. */
export const topConfirmPresenter = (): ConfirmPresenter | undefined =>
  hosts.length > 0 ? hosts[hosts.length - 1].present : undefined;

/** Test hook. */
export const resetConfirmHostsForTest = (): void => {
  hosts.length = 0;
};
