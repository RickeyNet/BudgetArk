/**
 * BudgetArk - Teller Connect Enrollment (desktop / web)
 * File: src/components/TellerConnectModal.web.tsx
 *
 * Metro picks this file instead of TellerConnectModal.tsx for the web bundle
 * the Windows/Linux shell loads. The phones host Teller Connect in a WebView
 * inside the app; the desktop app's page may not embed outside content, so
 * the main process opens the same Connect page in a separate sandboxed
 * window (desktop/main/tellerConnect.ts) and this sheet just waits for it:
 * it says where to look, offers Cancel, and passes the outcome on through
 * the same callbacks as the phone sheet.
 *
 * The outcome is checked again here (readTellerConnectOutcome, fail-closed)
 * before anything reaches onSuccess and the secrets store. The token never
 * leaves the device.
 *
 * Same props as the phone sheet, so AddConnectionModal mounts either one
 * unchanged.
 */

import React, { useEffect, useMemo, useRef } from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ConfirmHost from "./ConfirmHost";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import { getDesktopBridge } from "../platform/desktopBridge";
import {
  readTellerConnectOutcome,
  type TellerEnvironment,
} from "../services/connections/tellerConnectPage";

export type { TellerEnvironment };

interface TellerConnectModalProps {
  visible: boolean;
  applicationId: string;
  environment?: TellerEnvironment;
  onClose: () => void;
  onSuccess: (enrollment: { enrollmentId: string; accessToken: string }) => void;
  onFailure: (message: string) => void;
}

const TellerConnectModal: React.FC<TellerConnectModalProps> = ({
  visible,
  applicationId,
  environment = "development",
  onClose,
  onSuccess,
  onFailure,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // The callbacks change identity on every parent render; the window must
  // be opened once per showing, so they are read through a ref.
  const callbacks = useRef({ onClose, onSuccess, onFailure, t });
  useEffect(() => {
    callbacks.current = { onClose, onSuccess, onFailure, t };
  }, [onClose, onSuccess, onFailure, t]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const failed = (): void => {
      if (active) callbacks.current.onFailure(callbacks.current.t("modals.connections.teller.failure"));
    };
    const teller = getDesktopBridge()?.teller;
    if (!teller) {
      failed();
      return;
    }
    teller
      .connect({ applicationId, environment })
      .then((reply) => {
        if (!active) return;
        const outcome = readTellerConnectOutcome(reply);
        const { onClose: close, onSuccess: succeed, onFailure: fail, t: translate } =
          callbacks.current;
        if (outcome?.type === "success") {
          succeed({ enrollmentId: outcome.enrollmentId, accessToken: outcome.accessToken });
        } else if (outcome?.type === "failure") {
          fail(outcome.message ?? translate("modals.connections.teller.failure"));
        } else {
          close();
        }
      })
      .catch(failed);
    return () => {
      // Hidden or unmounted while the window is up: take the window down too.
      active = false;
      void teller.cancel().catch(() => {});
    };
  }, [visible, applicationId, environment]);

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{t("modals.connections.teller.title")}</Text>
          <Text style={styles.body}>{t("modals.connections.teller.desktopWaiting")}</Text>
          <TouchableOpacity
            style={styles.cancel}
            onPress={() => {
              void getDesktopBridge()?.teller.cancel().catch(() => {});
            }}
            accessibilityRole="button"
          >
            <Text style={styles.cancelText}>{t("common.cancel")}</Text>
          </TouchableOpacity>
        </View>
      </View>
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    },
    card: {
      width: "100%",
      maxWidth: 420,
      backgroundColor: colors.card,
      borderColor: colors.cardBorder,
      borderWidth: 1,
      borderRadius: 16,
      padding: 20,
      gap: 12,
    },
    title: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
    },
    body: {
      color: colors.textDim,
      fontSize: 14,
      lineHeight: 20,
    },
    cancel: {
      alignSelf: "flex-end",
      paddingVertical: 8,
      paddingHorizontal: 12,
    },
    cancelText: {
      color: colors.accent,
      fontSize: 15,
      fontWeight: "600",
    },
  });

export default React.memo(TellerConnectModal);
