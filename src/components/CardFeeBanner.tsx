/**
 * BudgetArk - Card fee decision banner
 * File: src/components/CardFeeBanner.tsx
 *
 * Shown on the Debts tab when a premium card's annual fee posts within
 * the notice window. Automatic tracking must not mean a fee slips by
 * unnoticed: this is the prompt to weigh the card up while there is
 * still time to downgrade or close it. It names the card and the amounts
 * (the matching notification deliberately cannot - security rule 11
 * keeps names and amounts off the lock screen), says plainly whether the
 * card has paid for itself, and opens Card insights. "Dismiss" hides it
 * for this card year only.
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
import type { FeeNotice } from "../utils/cardBenefits";

interface CardFeeBannerProps {
  notices: readonly FeeNotice[];
  onOpen: () => void;
  onDismiss: (notice: FeeNotice) => void;
  style?: StyleProp<ViewStyle>;
}

const CardFeeBanner: React.FC<CardFeeBannerProps> = ({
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
        <View key={notice.cardId} style={styles.banner}>
          <Text style={styles.title}>
            ⏳{" "}
            {t("debts.benefits.fee.title", {
              card: notice.cardName,
              days: notice.daysLeft,
            })}
          </Text>
          <Text style={styles.body}>
            {t(
              notice.paidOff
                ? "debts.benefits.fee.bodyAhead"
                : "debts.benefits.fee.bodyDecide",
              {
                fee: formatCurrency(notice.fee),
                captured: formatCurrency(notice.captured),
              }
            )}
          </Text>
          {!notice.paidOff && notice.downgradeTo.length > 0 ? (
            <Text style={styles.body}>
              {t("debts.benefits.fee.downgrade", {
                cards: notice.downgradeTo.join(", "),
              })}
            </Text>
          ) : null}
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

export default CardFeeBanner;
