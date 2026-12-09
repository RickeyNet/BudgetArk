/**
 * BudgetArk - Teller Connect Enrollment
 * File: src/components/TellerConnectModal.tsx
 *
 * Hosts Teller Connect (Teller's bank-login widget) in a WebView using the
 * USER'S OWN application id. On a successful enrollment Teller hands back an
 * access token + enrollment id, which the widget posts to React Native via
 * window.ReactNativeWebView.postMessage. The token never leaves the device.
 *
 * The widget is loaded from Teller's CDN inside a minimal inline HTML page;
 * baseUrl is set to an https origin because connect.js refuses to boot on
 * non-secure origins. The page and the message check are shared with the
 * desktop app (services/connections/tellerConnectPage.ts), which opens the
 * same page in a window of its own (TellerConnectModal.web.tsx).
 */

import React, { useCallback, useMemo } from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ConfirmHost from "./ConfirmHost";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import {
  TELLER_CONNECT_BASE_URL,
  buildTellerConnectHtml,
  parseTellerConnectMessage,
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

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      // Fail-closed shape check (rule 15), shared with the desktop window:
      // both credentials must be non-empty strings before anything is
      // persisted into the secrets map; anything unrecognised is ignored.
      const outcome = parseTellerConnectMessage(event.nativeEvent.data);
      if (outcome?.type === "success") {
        onSuccess({ enrollmentId: outcome.enrollmentId, accessToken: outcome.accessToken });
      } else if (outcome?.type === "failure") {
        onFailure(outcome.message ?? t("modals.connections.teller.failure"));
      } else if (outcome?.type === "exit") {
        onClose();
      }
    },
    [onClose, onFailure, onSuccess, t],
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("modals.connections.teller.title")}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.closeText}>{t("common.close")}</Text>
          </TouchableOpacity>
        </View>
        {visible ? (
          <WebView
            source={{
              html: buildTellerConnectHtml(applicationId, environment),
              baseUrl: TELLER_CONNECT_BASE_URL,
            }}
            originWhitelist={["https://*"]}
            onMessage={handleMessage}
            javaScriptEnabled
            domStorageEnabled
            style={styles.webview}
          />
        ) : null}
      </View>
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingTop: 56,
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    title: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
    },
    closeText: {
      color: colors.accent,
      fontSize: 15,
      fontWeight: "600",
    },
    webview: {
      flex: 1,
      backgroundColor: "transparent",
    },
  });

export default React.memo(TellerConnectModal);
