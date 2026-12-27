/**
 * BudgetArk - one-time notice about past Savings entries.
 *
 * Savings entries used to count toward the emergency fund on their own; now
 * only marked ones do, so the fund can read lower after the update. This
 * Bridge banner explains that once and offers to count the old entries, so
 * the drop never looks like lost money. Whether to show it is decided by
 * utils/emergencyFund.fundSavingsNotice.
 */

import React, { useMemo } from "react";
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";

interface EmergencyFundSavingsBannerProps {
  /** Total of the past Savings entries, already formatted. */
  amount: string;
  /** "Count them": the caller confirms before marking anything. */
  onCount: () => void;
  onDismiss: () => void;
  style?: StyleProp<ViewStyle>;
}

const HIT_SLOP = { top: 12, bottom: 12, left: 12, right: 12 };

const EmergencyFundSavingsBanner: React.FC<EmergencyFundSavingsBannerProps> = ({
  amount,
  onCount,
  onDismiss,
  style,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={[styles.card, style]}>
      <Text style={styles.title}>{t("bridge.screen.efNotice.title")}</Text>
      <Text style={styles.body}>{t("bridge.screen.efNotice.body", { amount })}</Text>
      <View style={styles.actions}>
        <TouchableOpacity onPress={onDismiss} hitSlop={HIT_SLOP} accessibilityRole="button">
          <Text style={styles.dismiss}>{t("common.dismiss")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onCount} hitSlop={HIT_SLOP} accessibilityRole="button">
          <Text style={styles.count}>{t("bridge.screen.efModal.countPastConfirm")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      borderRadius: 16,
      borderWidth: 1,
      paddingVertical: 14,
      paddingHorizontal: 16,
      gap: 6,
      backgroundColor: `${colors.accent}10`,
      borderColor: `${colors.accent}30`,
    },
    title: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.text,
    },
    body: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textDim,
    },
    actions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 24,
      marginTop: 6,
    },
    dismiss: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textMuted,
    },
    count: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.accent,
    },
  });

export default EmergencyFundSavingsBanner;
