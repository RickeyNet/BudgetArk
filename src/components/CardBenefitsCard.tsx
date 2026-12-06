/**
 * BudgetArk - Card Benefits tile
 * File: src/components/CardBenefitsCard.tsx
 *
 * The Debts tab's way into the Card Benefits tracker. Cards live on this
 * tab, so this is where "is this card worth its fee?" belongs. The tile
 * is the whole entry point (no separate button): before any card is
 * tracked it explains the feature in two lines; afterwards it shows the
 * one number that matters today - credits still waiting to be used - and
 * the most urgent piece of advice.
 */

import React, { useMemo } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { CardBenefitsView } from "../hooks/useCardBenefits";
import { useCardInsightText } from "./CardBenefitsModal";

interface CardBenefitsCardProps {
  view: CardBenefitsView;
  onOpen: () => void;
  style?: StyleProp<ViewStyle>;
}

const CardBenefitsCard: React.FC<CardBenefitsCardProps> = ({
  view,
  onOpen,
  style,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insightText = useCardInsightText();

  const tracking = view.summaries.length > 0;
  const topInsight = view.insights[0];

  return (
    <TouchableOpacity
      style={[styles.card, style]}
      onPress={onOpen}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={t("debts.benefits.tile.openA11y")}
    >
      <View style={styles.textBlock}>
        <Text style={styles.eyebrow}>{t("debts.benefits.tile.eyebrow")}</Text>
        {tracking ? (
          <>
            <Text style={styles.title}>
              {view.remainingNow > 0
                ? t("debts.benefits.tile.leftNow", {
                    amount: formatCurrency(view.remainingNow),
                  })
                : t("debts.benefits.tile.allUsed")}
            </Text>
            <Text style={styles.body} numberOfLines={2}>
              {topInsight
                ? insightText(topInsight)
                : t("debts.benefits.tile.tracked", {
                    count: view.summaries.length,
                  })}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>{t("debts.benefits.tile.emptyTitle")}</Text>
            <Text style={styles.body}>{t("debts.benefits.tile.emptyBody")}</Text>
          </>
        )}
      </View>
      <Text style={styles.chevron}>›</Text>
    </TouchableOpacity>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      paddingVertical: 14,
      paddingHorizontal: 16,
    },
    textBlock: {
      flex: 1,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.5,
      color: colors.accent,
      marginBottom: 2,
    },
    title: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
    },
    body: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
      marginTop: 2,
    },
    chevron: {
      fontSize: 22,
      color: colors.textDim,
    },
  });

export default CardBenefitsCard;
