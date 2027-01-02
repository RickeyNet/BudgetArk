/**
 * BudgetArk - Connection Result Card
 * File: src/components/ConnectionResultCard.tsx
 *
 * "Connected" / "All set" after the bank wizard, shown on the Bank
 * Connections page once the wizard has closed. Deliberately not a last step
 * of the wizard: that step is the screen phones kept freezing on, through
 * several rounds of fixes to the code around it (see AddConnectionModal's
 * header). Drawn in the page's own tree: no Modal, no animation.
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";

/** How a finished wizard run ended. */
export type ConnectionSetupResult =
  | { kind: "connected"; importingCount: number }
  /** Checking for new accounts / adding a bank found nothing to map. */
  | { kind: "nothingNew"; source: "rediscover" | "addBank" };

interface ConnectionResultCardProps {
  result: ConnectionSetupResult;
  onDismiss: () => void;
}

const ConnectionResultCard: React.FC<ConnectionResultCardProps> = ({
  result,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  const title =
    result.kind === "connected"
      ? t("modals.connections.wizard.done.connectedTitle")
      : t("modals.connections.wizard.done.allSetTitle");
  const body =
    result.kind === "connected"
      ? t("modals.connections.wizard.done.summary", { count: result.importingCount })
      : result.source === "rediscover"
        ? t("modals.connections.wizard.done.rediscoverNothing")
        : t("modals.connections.wizard.done.addBankNothing");

  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.header}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>✓</Text>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <Text style={styles.body}>{body}</Text>
      <TouchableOpacity
        style={styles.button}
        onPress={onDismiss}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>{t("common.gotIt")}</Text>
      </TouchableOpacity>
    </View>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    card: {
      marginHorizontal: 24,
      marginTop: tokens.gapSm,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.success,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      gap: tokens.gap,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.gap,
    },
    badge: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.success,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: {
      color: colors.successButtonText,
      fontSize: 16,
      fontWeight: "800",
    },
    title: {
      flex: 1,
      color: colors.text,
      fontSize: scale(17),
      fontWeight: "700",
    },
    body: {
      color: colors.textDim,
      fontSize: scale(14),
      lineHeight: scale(20),
    },
    button: {
      paddingVertical: tokens.padSm,
      borderRadius: tokens.radius,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    buttonText: {
      color: colors.accentButtonText,
      fontSize: scale(15),
      fontWeight: "700",
    },
  });
};

export default ConnectionResultCard;
