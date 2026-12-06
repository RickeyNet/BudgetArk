/**
 * BudgetArk - Card offers block
 * File: src/components/CardOffersBlock.tsx
 *
 * One card's time-limited terms on the Card insights dashboard: how long
 * a 0% intro rate has left and what monthly payment clears the balance
 * before it ends, and how far along a welcome bonus is. Says plainly
 * where the bonus figure comes from (bank sync or the user's own
 * number) and lets the user type their own, since refunds and anything
 * the sync missed are only known to them. Renders nothing for a card
 * with no offers.
 */

import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { CardOffers } from "../utils/cardBenefits";
import { bonusProgress, introAprStatus } from "../utils/cardOffers";
import { parseMoneyInput } from "../utils/parseMoneyInput";

interface CardOffersBlockProps {
  offers: CardOffers | undefined;
  balance: number;
  /** True when a bank account feeds this card. */
  linked: boolean;
  now: Date;
  /** Save the user's own "spent so far"; undefined returns to the sync's. */
  onSaveSpent: (amount: number | undefined) => void;
}

const CardOffersBlock: React.FC<CardOffersBlockProps> = ({
  offers,
  balance,
  linked,
  now,
  onSaveSpent,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  const intro = introAprStatus(offers, { balance }, now);
  const bonus = offers?.bonus ? bonusProgress(offers.bonus, now) : null;
  if (!intro && !bonus) return null;

  const dateLabel = (key: string): string => {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(i18n.language, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };
  const typed = parseMoneyInput(text);
  const canSave = typed !== null && Number.isFinite(typed) && typed >= 0;

  return (
    <View style={styles.wrap}>
      {intro ? (
        <View style={styles.section}>
          <Text style={styles.title}>{t("debts.benefits.offers.dash.introTitle")}</Text>
          <Text
            style={[
              styles.line,
              intro.daysLeft <= 60 && intro.balance > 0 && { color: colors.warning },
            ]}
          >
            {intro.daysLeft >= 0
              ? t("debts.benefits.offers.dash.introLeft", {
                  date: dateLabel(intro.endKey),
                  days: intro.daysLeft,
                })
              : t("debts.benefits.offers.dash.introEnded", {
                  date: dateLabel(intro.endKey),
                })}
          </Text>
          {intro.daysLeft >= 0 ? (
            <Text style={styles.note}>
              {intro.balance > 0
                ? t("debts.benefits.offers.dash.introPlan", {
                    amount: formatCurrency(intro.monthlyToClear),
                    balance: formatCurrency(intro.balance),
                  })
                : t("debts.benefits.offers.dash.introClear")}
            </Text>
          ) : null}
        </View>
      ) : null}

      {bonus ? (
        <View style={styles.section}>
          <Text style={styles.title}>{t("debts.benefits.offers.dash.bonusTitle")}</Text>
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                {
                  width: `${bonus.percent}%`,
                  backgroundColor: bonus.met
                    ? colors.success
                    : bonus.expired
                      ? colors.textMuted
                      : colors.accent,
                },
              ]}
            />
          </View>
          <Text style={styles.line}>
            {t("debts.benefits.offers.dash.bonusProgress", {
              spent: formatCurrency(bonus.spent),
              target: formatCurrency(bonus.target),
            })}
          </Text>
          <Text
            style={[
              styles.note,
              bonus.met && { color: colors.success },
              bonus.expired && { color: colors.warning },
            ]}
          >
            {bonus.met
              ? t("debts.benefits.offers.dash.bonusMet")
              : bonus.expired
                ? t("debts.benefits.offers.dash.bonusExpired", {
                    remaining: formatCurrency(bonus.remaining),
                  })
                : t("debts.benefits.offers.dash.bonusLeft", {
                    remaining: formatCurrency(bonus.remaining),
                    days: bonus.daysLeft,
                  })}
          </Text>
          <Text style={styles.note}>
            {bonus.manual
              ? t("debts.benefits.offers.dash.bonusManual")
              : linked
                ? t("debts.benefits.offers.dash.bonusSynced")
                : t("debts.benefits.offers.dash.bonusUnlinked")}
          </Text>
          {editing ? (
            <View style={styles.entryRow}>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder={t("debts.benefits.offers.dash.bonusEdit")}
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                autoFocus
              />
              <TouchableOpacity
                style={[styles.save, !canSave && styles.saveOff]}
                disabled={!canSave}
                onPress={() => {
                  if (typed === null) return;
                  onSaveSpent(typed);
                  setEditing(false);
                  setText("");
                }}
                accessibilityRole="button"
              >
                <Text style={styles.saveText}>{t("common.save")}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.links}>
              <TouchableOpacity onPress={() => setEditing(true)} accessibilityRole="button">
                <Text style={styles.link}>{t("debts.benefits.offers.dash.bonusEdit")}</Text>
              </TouchableOpacity>
              {bonus.manual && linked ? (
                <TouchableOpacity
                  onPress={() => onSaveSpent(undefined)}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>
                    {t("debts.benefits.offers.dash.bonusUseSynced")}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
      gap: 14,
    },
    section: { gap: 5 },
    title: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: colors.textMuted,
    },
    line: { fontSize: 14, fontWeight: "600", color: colors.text },
    note: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    track: {
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.cardBorder,
      overflow: "hidden",
      marginVertical: 2,
    },
    fill: { height: 6, borderRadius: 3 },
    links: { flexDirection: "row", gap: 18 },
    link: { fontSize: 13, fontWeight: "600", color: colors.accent, paddingVertical: 4 },
    entryRow: { flexDirection: "row", gap: 8 },
    input: {
      flex: 1,
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      color: colors.text,
      fontSize: 15,
    },
    save: {
      borderRadius: 10,
      paddingHorizontal: 18,
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    saveOff: { opacity: 0.4 },
    saveText: { fontSize: 14, fontWeight: "700", color: colors.bg },
  });

export default CardOffersBlock;
