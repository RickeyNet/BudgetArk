/**
 * BudgetArk - Card Interest Block
 * File: src/components/CardInterestBlock.tsx
 *
 * The interest section of one card on the Card insights dashboard: a
 * plain verdict, this month / this year / all recorded, six months of
 * small bars, and a way to type a month's interest from a statement for
 * cards the bank sync does not cover. Shared by premium cards (under
 * their benefits) and every other credit card (as the whole panel).
 *
 * Recorded amounts and the balance-and-rate estimate are never mixed:
 * the totals are recorded figures only, and the estimate is worded as
 * one wherever it appears.
 */

import React, { useMemo, useState } from "react";
import {
  LayoutAnimation,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import { monthKeyOf, type InterestSummary } from "../utils/cardInterest";
import { parseMoneyInput } from "../utils/parseMoneyInput";
import { triggerHaptic } from "../utils/haptics";

interface CardInterestBlockProps {
  summary: InterestSummary;
  minPayment: number;
  now: Date;
  /** Save a month's typed interest (0 clears it). */
  onSaveManual: (monthKey: string, amount: number) => void;
}

const BAR_HEIGHT = 36;

const CardInterestBlock: React.FC<CardInterestBlockProps> = ({
  summary,
  minPayment,
  now,
  onSaveManual,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState("");
  const monthChoices = useMemo(
    () => [
      monthKeyOf(now),
      monthKeyOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
    ],
    [now]
  );
  const [monthKey, setMonthKey] = useState(monthChoices[0]);

  const monthLabel = (key: string, format: "long" | "narrow"): string => {
    const [year, month] = key.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(i18n.language, {
      month: format,
    });
  };

  const tone =
    summary.verdict === "clear"
      ? colors.success
      : summary.verdict === "noneRecorded"
        ? colors.textMuted
        : colors.warning;

  const body = (): string => {
    const values = {
      year: formatCurrency(summary.thisYear),
      estimate: formatCurrency(summary.estimatedMonthly),
      minimum: formatCurrency(minPayment),
    };
    if (summary.verdict === "paying" && summary.estimatedMonthly > 0) {
      return t("debts.benefits.interest.body.payingEst", values);
    }
    return t(`debts.benefits.interest.body.${summary.verdict}`, values);
  };

  const peak = Math.max(...summary.months.map((month) => month.amount), 0);
  const parsed = parseMoneyInput(amount);
  const canSave = parsed !== null && Number.isFinite(parsed) && parsed >= 0;

  const source =
    summary.hasBank && summary.hasManual
      ? t("debts.benefits.interest.sourceBoth")
      : summary.hasBank
        ? t("debts.benefits.interest.sourceBank")
        : summary.hasManual
          ? t("debts.benefits.interest.sourceManual")
          : null;

  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Text style={styles.eyebrow}>{t("debts.benefits.interest.eyebrow")}</Text>
        <View style={[styles.badge, { backgroundColor: `${tone}20` }]}>
          <Text style={[styles.badgeText, { color: tone }]}>
            {t(`debts.benefits.interest.verdict.${summary.verdict}`)}
          </Text>
        </View>
      </View>
      <Text style={styles.body}>{body()}</Text>

      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>
            {t("debts.benefits.interest.thisMonth")}
          </Text>
          <Text style={styles.statValue}>{formatCurrency(summary.thisMonth)}</Text>
        </View>
        <View style={[styles.stat, styles.statDivider]}>
          <Text style={styles.statLabel}>
            {t("debts.benefits.interest.thisYear")}
          </Text>
          <Text
            style={[
              styles.statValue,
              summary.thisYear > 0 && { color: colors.warning },
            ]}
          >
            {formatCurrency(summary.thisYear)}
          </Text>
        </View>
        <View style={[styles.stat, styles.statDivider]}>
          <Text style={styles.statLabel}>{t("debts.benefits.interest.total")}</Text>
          <Text style={styles.statValue}>{formatCurrency(summary.total)}</Text>
        </View>
      </View>

      {peak > 0 && (
        <View style={styles.bars}>
          {summary.months.map((month) => (
            <View key={month.key} style={styles.barColumn}>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      height: Math.max(
                        month.amount > 0 ? 2 : 0,
                        (month.amount / peak) * BAR_HEIGHT
                      ),
                    },
                  ]}
                />
              </View>
              <Text style={styles.barLabel}>{monthLabel(month.key, "narrow")}</Text>
            </View>
          ))}
        </View>
      )}

      {source && <Text style={styles.note}>{source}</Text>}

      {adding ? (
        <View style={styles.entry}>
          <View style={styles.chipRow}>
            {monthChoices.map((key) => {
              const selected = key === monthKey;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.chip, selected && styles.chipOn]}
                  onPress={() => setMonthKey(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextOn]}>
                    {monthLabel(key, "long")}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.entryRow}>
            <TextInput
              style={styles.input}
              placeholder={t("debts.benefits.interest.amount")}
              placeholderTextColor={colors.textMuted}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              autoFocus
            />
            <TouchableOpacity
              style={[styles.save, !canSave && styles.saveOff]}
              disabled={!canSave}
              onPress={() => {
                if (parsed === null) return;
                void triggerHaptic("success");
                LayoutAnimation.configureNext(
                  LayoutAnimation.Presets.easeInEaseOut
                );
                onSaveManual(monthKey, parsed);
                setAmount("");
                setAdding(false);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.saveText}>{t("common.save")}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.note}>{t("debts.benefits.interest.addHint")}</Text>
        </View>
      ) : (
        <TouchableOpacity
          onPress={() => {
            void triggerHaptic("selection");
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setAdding(true);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.link}>{t("debts.benefits.interest.add")}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    block: { gap: 8 },
    head: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 1.2,
      color: colors.textMuted,
    },
    badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
    badgeText: { fontSize: 11, fontWeight: "700" },
    body: { fontSize: 13, lineHeight: 19, color: colors.textDim },
    statRow: {
      flexDirection: "row",
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
    },
    stat: { flex: 1, gap: 3 },
    statDivider: {
      paddingLeft: 12,
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: colors.cardBorder,
    },
    statLabel: {
      fontSize: 9,
      fontWeight: "700",
      letterSpacing: 0.8,
      color: colors.textMuted,
    },
    statValue: { fontSize: 16, fontWeight: "700", color: colors.text },
    bars: { flexDirection: "row", gap: 6, marginTop: 4 },
    barColumn: { flex: 1, alignItems: "center", gap: 3 },
    barTrack: {
      height: BAR_HEIGHT,
      alignSelf: "stretch",
      justifyContent: "flex-end",
    },
    barFill: {
      borderRadius: 3,
      backgroundColor: colors.warning,
    },
    barLabel: { fontSize: 9, fontWeight: "600", color: colors.textMuted },
    note: { fontSize: 11, lineHeight: 16, color: colors.textMuted },
    link: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.accent,
      paddingVertical: 4,
    },
    entry: { gap: 8 },
    entryRow: { flexDirection: "row", gap: 8 },
    chipRow: { flexDirection: "row", gap: 6 },
    chip: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 999,
      paddingVertical: 6,
      paddingHorizontal: 12,
      backgroundColor: colors.bg,
    },
    chipOn: { borderColor: colors.accent, backgroundColor: `${colors.accent}20` },
    chipText: { fontSize: 12, fontWeight: "600", color: colors.textDim },
    chipTextOn: { color: colors.accent },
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

export default CardInterestBlock;
