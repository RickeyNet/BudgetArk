/**
 * BudgetArk - Confirm Host (shows `showConfirm` dialogs)
 * File: src/components/ConfirmHost.tsx
 *
 * `showConfirm(title, message, buttons)` is the app-wide replacement for
 * the system `Alert.alert`: same arguments, but the themed ConfirmDialogCard.
 * `<ConfirmHost />` is what shows it. Mount one at the app root and one
 * inside every `<Modal>` (see utils/confirmDialog for why the dialog must
 * be nested in the topmost sheet, and the test that enforces it).
 *
 * A button's handler runs only after the dialog has gone: handlers often
 * open a sheet or the share sheet, and iOS silently refuses to present
 * anything while a Modal is still dismissing.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform } from "react-native";
import { t } from "../i18n/translate";
import {
  backButtonOf,
  planConfirm,
  registerConfirmHost,
  topConfirmPresenter,
  type ConfirmButton,
  type ConfirmRequest,
} from "../utils/confirmDialog";
import ConfirmDialogCard from "./ConfirmDialogCard";

/** How long to wait for iOS to report the dialog gone before running the handler anyway. */
const DISMISS_FALLBACK_MS = 450;

/**
 * Show the themed confirmation / message dialog. Drop-in for `Alert.alert`.
 * Without `buttons` it is a message with a single OK.
 */
export const showConfirm = (
  title: string,
  message?: string,
  buttons?: readonly ConfirmButton[]
): void => {
  const request = planConfirm(title, message, buttons, t("common.ok"));
  const present = topConfirmPresenter();
  if (present) {
    present(request);
    return;
  }
  // No host mounted: never lose a confirmation - fall back to the system one.
  Alert.alert(request.title, request.message, request.buttons);
};

const ConfirmHost: React.FC = () => {
  /** Requests waiting their turn; the first one is on screen. */
  const [queue, setQueue] = useState<ConfirmRequest[]>([]);
  /** True between a button press and the dialog having gone. */
  const [closing, setClosing] = useState(false);
  /** The pressed button's handler, held until the dialog has gone. */
  const pending = useRef<(() => void) | null>(null);
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      registerConfirmHost((request) => {
        setQueue((prev) => [...prev, request]);
      }),
    []
  );

  useEffect(
    () => () => {
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    },
    []
  );

  const current = queue[0];

  /** Runs the held handler once, then shows the next queued request. */
  const settle = useCallback(() => {
    if (fallbackTimer.current) {
      clearTimeout(fallbackTimer.current);
      fallbackTimer.current = null;
    }
    const run = pending.current;
    pending.current = null;
    setQueue((prev) => prev.slice(1));
    setClosing(false);
    run?.();
  }, []);

  const choose = useCallback(
    (button: ConfirmButton) => {
      if (pending.current !== null) return; // a double tap
      pending.current = button.onPress ?? (() => undefined);
      setClosing(true);
      if (Platform.OS === "ios") {
        // onDismiss is the real signal; the timer covers it never firing.
        fallbackTimer.current = setTimeout(settle, DISMISS_FALLBACK_MS);
      } else {
        settle();
      }
    },
    [settle]
  );

  const handleBack = useCallback(() => {
    if (!current) return;
    const button = backButtonOf(current);
    if (button) choose(button);
  }, [choose, current]);

  const handleDismiss = useCallback(() => {
    if (pending.current !== null) settle();
  }, [settle]);

  const buttons = useMemo(
    () =>
      (current?.buttons ?? []).map((button) => ({
        text: button.text ?? t("common.ok"),
        style: button.style,
        onPress: () => choose(button),
      })),
    [choose, current]
  );

  if (!current) return null;

  return (
    <ConfirmDialogCard
      visible={!closing}
      title={current.title}
      message={current.message}
      buttons={buttons}
      onRequestClose={handleBack}
      onDismiss={handleDismiss}
    />
  );
};

export default ConfirmHost;
