/**
 * BudgetArk - Ark Progress Card
 * File: src/components/ArkProgressCard.tsx
 *
 * Build Your Ark on the Bridge: the current step, a bar with one segment per
 * step, and the way in. The plan itself lives on the Debts tab, where someone
 * without debt may never look, so an untouched plan invites the user to set it
 * up. Read-only: all editing stays in Build Your Ark. The numbers come from
 * utils/arkProgress, the same inputs the Debts tab uses.
 */

import React, { useMemo } from "react";
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import type { ArkProgress } from "../utils/arkProgress";

interface ArkProgressCardProps {
  ark: ArkProgress;
  /** The user has not set the plan up yet (utils/arkProgress.isArkUntouched). */
  untouched: boolean;
  onOpen: () => void;
  style?: StyleProp<ViewStyle>;
}

const ArkProgressCard: React.FC<ArkProgressCardProps> = ({ ark, untouched, onOpen, style }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  const title = t("debts.screen.milestones.title");
  const link = untouched ? t("bridge.screen.ark.setUp") : t("bridge.screen.ark.open");
  const status = ark.allComplete
    ? t("debts.screen.milestones.arkComplete")
    : t("debts.screen.milestoneBar.step", {
        step: ark.stepNumber,
        total: ark.totalSteps,
        title: ark.current.title,
      });
  const detail = ark.allComplete
    ? null
    : untouched
      ? t("bridge.screen.ark.intro")
      : ark.current.metricLabel;

  return (
    <TouchableOpacity
      style={[styles.card, style]}
      onPress={onOpen}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={[title, status, detail, link].filter(Boolean).join(". ")}
    >
      <View style={styles.headerRow}>
        <Text style={styles.eyebrow}>{title}</Text>
        <Text style={styles.link}>{link} ›</Text>
      </View>
      <Text style={styles.status}>{status}</Text>
      <View style={styles.bar}>
        {ark.segments.map((progress, index) => (
          <View key={index} style={styles.segment}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: progress >= 1 ? colors.success : colors.accent,
                },
              ]}
            />
          </View>
        ))}
      </View>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </TouchableOpacity>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      gap: tokens.gapSm,
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    eyebrow: {
      fontSize: scale(10),
      fontWeight: "700",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: colors.textMuted,
    },
    link: {
      fontSize: scale(13),
      fontWeight: "700",
      color: colors.accent,
    },
    status: {
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.text,
    },
    bar: {
      flexDirection: "row",
      gap: 4,
    },
    segment: {
      flex: 1,
      height: 8,
      borderRadius: 4,
      overflow: "hidden",
      backgroundColor: colors.cardBorder,
    },
    fill: {
      height: "100%",
    },
    detail: {
      fontSize: scale(12),
      lineHeight: scale(17),
      color: colors.textDim,
    },
  });
};

export default React.memo(ArkProgressCard);
