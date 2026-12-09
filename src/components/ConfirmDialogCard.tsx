/**
 * BudgetArk - Confirm Dialog Card (the one look for every confirmation window)
 * File: src/components/ConfirmDialogCard.tsx
 *
 * The centered card - title, message, buttons - that every confirmation
 * and message in the app is drawn with (user request: all confirmation
 * windows match and share one piece of code). Not used directly: screens
 * call `showConfirm(...)` (components/ConfirmHost) or render
 * `<ConfirmDialog />` (components/ConfirmDialog), and both draw this.
 *
 * Button looks come from `style`: "cancel" is outlined, "destructive" is
 * the danger fill, anything else the accent fill. Two buttons sit side by
 * side; three or more stack so long labels still fit.
 */

import React, { useMemo } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import type { ConfirmButton } from "../utils/confirmDialog";

export interface ConfirmDialogButton extends ConfirmButton {
  /** Greyed out and not pressable (while the action it started is running). */
  disabled?: boolean;
}

export interface ConfirmDialogCardProps {
  visible: boolean;
  title: string;
  message?: string;
  buttons: readonly ConfirmDialogButton[];
  /** Hardware Back / Escape. Leave out for a dialog Back must not close. */
  onRequestClose?: () => void;
  /** iOS: the dialog has finished going away. */
  onDismiss?: () => void;
  /** Bulleted lines under the message (the points of a disclosure). */
  points?: readonly string[];
  /** Extra content between the message and the buttons. */
  children?: React.ReactNode;
  /** Rendered inside the Modal, over the card (ConfirmDialog passes its host). */
  hostSlot?: React.ReactNode;
}

const noop = () => undefined;

const ConfirmDialogCard: React.FC<ConfirmDialogCardProps> = ({
  visible,
  title,
  message,
  buttons,
  onRequestClose,
  onDismiss,
  points,
  children,
  hostSlot,
}) => {
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);
  const stacked = buttons.length > 2;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onRequestClose ?? noop}
      onDismiss={onDismiss}
    >
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityRole="alert" accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {message || children || points?.length ? (
            <ScrollView style={styles.body} bounces={false}>
              {message ? <Text style={styles.message}>{message}</Text> : null}
              {points?.map((point) => (
                <Text key={point} style={[styles.message, styles.point]}>
                  • {point}
                </Text>
              ))}
              {children}
            </ScrollView>
          ) : null}
          <View style={stacked ? styles.buttonsStacked : styles.buttonsRow}>
            {buttons.map((button, index) => {
              const cancel = button.style === "cancel";
              const destructive = button.style === "destructive";
              return (
                <TouchableOpacity
                  key={`${index}-${button.text ?? ""}`}
                  style={[
                    styles.button,
                    !stacked && styles.buttonInRow,
                    cancel
                      ? styles.buttonCancel
                      : destructive
                        ? styles.buttonDanger
                        : styles.buttonPrimary,
                    button.disabled && styles.buttonDisabled,
                  ]}
                  onPress={button.onPress}
                  disabled={button.disabled}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !!button.disabled }}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      cancel
                        ? styles.buttonCancelText
                        : destructive
                          ? styles.buttonDangerText
                          : styles.buttonPrimaryText,
                    ]}
                  >
                    {button.text ?? ""}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
      {hostSlot}
    </Modal>
  );
};

/**
 * The dialog's frame as plain style objects: scrim, card, title, message
 * and button shapes. The few sheets that are forms rather than
 * confirmations (export password, spreadsheet pickers, plan contribution)
 * build their own body but take their frame from here, so they cannot
 * drift from the confirmation window.
 */
export const confirmDialogFrame = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return {
    overlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: "center",
      alignItems: "center",
      padding: tokens.padLg,
    },
    card: {
      width: "100%",
      maxWidth: 420,
      backgroundColor: colors.card,
      borderColor: colors.cardBorder,
      borderWidth: 1,
      borderRadius: tokens.radius,
      padding: tokens.padLg,
    },
    title: {
      fontSize: scale(17),
      fontWeight: "700",
      color: colors.text,
    },
    message: {
      fontSize: scale(14),
      lineHeight: scale(20),
      color: colors.textDim,
    },
    button: {
      minHeight: 46,
      paddingHorizontal: tokens.pad,
      paddingVertical: tokens.padSm,
      borderRadius: tokens.radius,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonCancel: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    buttonText: {
      fontSize: scale(15),
      fontWeight: "700",
      textAlign: "center",
    },
    buttonCancelText: { color: colors.textDim, fontWeight: "600" },
  } as const;
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const frame = confirmDialogFrame(colors, tokens);
  return StyleSheet.create({
    overlay: frame.overlay,
    card: { ...frame.card, maxHeight: "80%", gap: tokens.gap },
    title: frame.title,
    body: { flexGrow: 0 },
    message: frame.message,
    point: { marginTop: tokens.gapSm },
    buttonsRow: {
      flexDirection: "row",
      gap: tokens.gap,
      marginTop: tokens.gapSm,
    },
    buttonsStacked: {
      gap: tokens.gapSm,
      marginTop: tokens.gapSm,
    },
    button: frame.button,
    buttonInRow: { flex: 1 },
    buttonPrimary: { backgroundColor: colors.accent },
    buttonDanger: { backgroundColor: colors.danger },
    buttonCancel: frame.buttonCancel,
    buttonDisabled: { opacity: 0.4 },
    buttonText: frame.buttonText,
    buttonPrimaryText: { color: colors.accentButtonText },
    buttonDangerText: { color: colors.dangerButtonText },
    buttonCancelText: frame.buttonCancelText,
  });
};

export default ConfirmDialogCard;
