/**
 * BudgetArk - Card offer banner
 * File: src/components/CardOfferBanner.tsx
 *
 * Shown on the Debts tab when a date on one of the user's cards is close
 * enough to cost them: a 0% intro rate about to end while a balance is
 * still on the card, or a welcome bonus deadline with spending left to
 * do. In-app only, never a notification - it names the card and the
 * amounts, which security rule 11 keeps off the lock screen. "Dismiss"
 * hides one notice until its date is changed.
 */

import React, { useMemo } from "react";
import {
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { OfferNotice } from "../utils/cardOffers";

interface CardOfferBannerProps {
  notices: readonly OfferNotice[];
  onOpen: () => void;
  onDismiss: (notice: OfferNotice) => void;
  style?: StyleProp<ViewStyle>;
}

const CardOfferBanner: React.FC<CardOfferBannerProps> = ({
  notices,
  onOpen,
  onDismiss,
  style,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (notices.length === 0) return null;

  return (
    <View style={style}>
      {notices.map((notice) => (
        <View key={`${notice.debtId}:${notice.key}`} style={styles.banner}>
          <Text style={styles.title}>
            {notice.kind === "intro" ? "⏳ " : "🎯 "}
            {t(
              notice.kind === "intro"
                ? "debts.benefits.offers.banner.introTitle"
                : "debts.benefits.offers.banner.bonusTitle",
              { card: notice.cardName, days: notice.daysLeft }
            )}
          </Text>
          <Text style={styles.body}>
            {notice.kind === "intro"
              ? t("debts.benefits.offers.banner.introBody", {
                  balance: formatCurrency(notice.balance),
                  amount: formatCurrency(notice.monthlyToClear),
                })
              : t("debts.benefits.offers.banner.bonusBody", {
                  remaining: formatCurrency(notice.remaining),
                  target: formatCurrency(notice.target),
                })}
          </Text>
          <View style={styles.actions}>
            <TouchableOpacity onPress={onOpen} accessibilityRole="button">
              <Text style={styles.primary}>{t("debts.benefits.fee.review")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onDismiss(notice)}
              accessibilityRole="button"
            >
              <Text style={styles.secondary}>{t("debts.benefits.fee.dismiss")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    banner: {
      backgroundColor: `${colors.warning}18`,
      borderWidth: 1,
      borderColor: colors.warning,
      borderRadius: 16,
      paddingVertical: 12,
      paddingHorizontal: 16,
      marginBottom: 10,
      gap: 6,
    },
    title: { fontSize: 14, fontWeight: "700", color: colors.text },
    body: { fontSize: 13, lineHeight: 19, color: colors.textDim },
    actions: { flexDirection: "row", gap: 20, marginTop: 2 },
    primary: { fontSize: 13, fontWeight: "700", color: colors.accent },
    secondary: { fontSize: 13, fontWeight: "600", color: colors.textMuted },
  });

export default CardOfferBanner;
