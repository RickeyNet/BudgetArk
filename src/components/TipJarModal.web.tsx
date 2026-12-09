/**
 * BudgetArk - Buy Me a Coffee sheet (desktop / web)
 * File: src/components/TipJarModal.web.tsx
 *
 * Metro picks this file instead of TipJarModal.tsx for the web bundle the
 * Windows/Linux shell loads. The phone sheet sells store tips through
 * expo-iap; a desktop has no store, so this one offers the developer's own
 * payment pages (platform/web/supportLinks) and opens the chosen one in the
 * user's browser.
 *
 * Privacy: the app sends nothing. The link goes to the OS browser (the
 * desktop shell refuses to load it in the app window), so BudgetArk never
 * sees whether a payment happened - which is also why there is no
 * thank-you state or "add to budget" offer here.
 *
 * Same props as the phone sheet, so SupportSection and TipJarProvider mount
 * either one unchanged.
 */

import React, { useCallback, useMemo, useState } from "react";
import { Linking, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ConfirmHost from "./ConfirmHost";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import { SUPPORT_LINKS, type SupportLink } from "../platform/web/supportLinks";

interface TipJarModalProps {
  onClose: () => void;
}

const TipJarModal: React.FC<TipJarModalProps> = ({ onClose }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [failed, setFailed] = useState(false);

  const handleOpen = useCallback((link: SupportLink) => {
    setFailed(false);
    Linking.openURL(link.url).catch(() => setFailed(true));
  }, []);

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} onPress={() => {}}>
          <View style={styles.card}>
            <Text style={styles.title}>{t("modals.engage.tipJar.title")}</Text>
            <Text style={styles.subtitle}>{t("modals.engage.tipJar.intro")}</Text>

            {SUPPORT_LINKS.length === 0 ? (
              <Text style={styles.notice}>{t("modals.engage.tipJar.unavailable")}</Text>
            ) : (
              <View style={styles.linkList}>
                {SUPPORT_LINKS.map((link) => (
                  <TouchableOpacity
                    key={link.id}
                    style={styles.linkRow}
                    onPress={() => handleOpen(link)}
                    accessibilityRole="link"
                    accessibilityLabel={t("modals.engage.tipJar.desktop.openService", {
                      service: link.name,
                    })}
                  >
                    <Text style={styles.linkEmoji}>☕</Text>
                    <Text style={styles.linkLabel}>{link.name}</Text>
                    <Text style={styles.linkArrow}>↗</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {failed ? (
              <Text style={styles.errorText}>
                {t("modals.engage.tipJar.desktop.openFailed")}
              </Text>
            ) : null}

            <Text style={styles.privacyText}>
              {t("modals.engage.tipJar.desktop.privacy")}
            </Text>

            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeText}>{t("common.close")}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.overlayStrong,
      justifyContent: "center",
      alignItems: "center",
      padding: 24,
    },
    card: {
      width: 420,
      maxWidth: "100%",
      backgroundColor: colors.card,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      padding: 24,
      gap: 16,
    },
    title: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textDim,
      lineHeight: 20,
    },
    notice: {
      fontSize: 14,
      color: colors.textDim,
      textAlign: "center",
      paddingVertical: 24,
    },
    linkList: {
      gap: 10,
    },
    linkRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    linkEmoji: {
      fontSize: 22,
    },
    linkLabel: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
    },
    linkArrow: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.accent,
    },
    errorText: {
      fontSize: 13,
      color: colors.warning,
      textAlign: "center",
    },
    privacyText: {
      fontSize: 12,
      color: colors.textMuted,
      textAlign: "center",
      lineHeight: 17,
    },
    closeButton: {
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
    },
    closeText: {
      color: colors.textDim,
      fontSize: 15,
      fontWeight: "600",
    },
  });

export default React.memo(TipJarModal);
