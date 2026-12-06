/**
 * BudgetArk - Card benefit detail
 * File: src/components/CardBenefitDetail.tsx
 *
 * What opens under a benefit row in Card insights when the user asks for
 * details. The row itself only has room for "used $X of $Y, N days
 * left"; this answers the questions that follow: what exactly counts,
 * when does it reset and on which calendar, how much of the year's
 * allowance is gone, which credits were counted, and how the last few
 * periods went.
 *
 * It is an inline block, not a sheet: the dashboard is already a Modal
 * and this codebase never stacks a second one. Every figure comes from
 * the summary engine (BenefitStatus.detail in utils/cardBenefits) and
 * the fine print from data/cardBenefitDetails - nothing is worked out
 * here beyond formatting.
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type {
  BenefitPeriod,
  BenefitPeriodRecord,
  BenefitStatus,
} from "../utils/cardBenefits";
import { parseBenefitDate } from "../utils/cardBenefits";
import { benefitDetailsFor } from "../data/cardBenefitDetails";

interface CardBenefitDetailProps {
  status: BenefitStatus;
  productId: string;
  /** True when a bank account feeds this card. */
  linked: boolean;
  /** True once the card's renewal month is known. */
  hasRenewalMonth: boolean;
}

const CardBenefitDetail: React.FC<CardBenefitDetailProps> = ({
  status,
  productId,
  linked,
  hasRenewalMonth,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const { benefit, detail, period } = status;
  const finePrint = benefitDetailsFor(productId, benefit.id);
  const howItWorks = [benefit.note, ...finePrint].filter(
    (line): line is string => Boolean(line)
  );

  const dayLabel = (date: Date): string =>
    date.toLocaleDateString(i18n.language, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const keyLabel = (key: string): string => {
    const date = parseBenefitDate(key);
    return date ? dayLabel(date) : key;
  };
  const monthLabel = (date: Date): string =>
    date.toLocaleDateString(i18n.language, { month: "short", year: "numeric" });
  /** "Nov 2026", or "Jul 2026 – Dec 2026" for a longer period. */
  const periodLabel = (value: BenefitPeriod): string => {
    const last = new Date(value.end.getFullYear(), value.end.getMonth() - 1, 1);
    return last.getTime() <= value.start.getTime()
      ? monthLabel(value.start)
      : `${monthLabel(value.start)} – ${monthLabel(last)}`;
  };

  const worth = (): string => {
    if (benefit.amount <= 0) return t("debts.benefits.detail.perk");
    const each = t(`debts.benefits.detail.worthEach.${benefit.cadence}`, {
      amount: formatCurrency(benefit.amount),
    });
    const parts = [each];
    if (benefit.cadence !== "annual" && detail.yearAllowance > 0) {
      parts.push(
        t("debts.benefits.detail.worthYear", {
          amount: formatCurrency(detail.yearAllowance),
        })
      );
    }
    if (benefit.decemberExtra) {
      parts.push(
        t("debts.benefits.detail.decemberExtra", {
          amount: formatCurrency(benefit.decemberExtra),
        })
      );
    }
    return parts.join(" · ");
  };

  const basis =
    benefit.basis === "calendar"
      ? t("debts.benefits.detail.basisCalendar")
      : hasRenewalMonth
        ? t("debts.benefits.detail.basisCardYear")
        : t("debts.benefits.detail.basisCardYearUnknown");

  const tracking =
    benefit.tracking === "manual"
      ? t("debts.benefits.detail.trackingManual")
      : linked
        ? t("debts.benefits.detail.trackingAuto")
        : t("debts.benefits.detail.trackingAutoUnlinked");

  const outcomeLabel = (record: BenefitPeriodRecord): string =>
    record.outcome === "partial"
      ? t("debts.benefits.detail.outcome.partial", {
          used: formatCurrency(record.used),
          amount: formatCurrency(record.allowance),
        })
      : t(`debts.benefits.detail.outcome.${record.outcome}`);

  const facts: { label: string; value: string }[] = [
    { label: t("debts.benefits.detail.worth"), value: worth() },
    {
      label: t("debts.benefits.detail.period"),
      value: periodLabel(period),
    },
    {
      label: t("debts.benefits.detail.resets"),
      value: `${dayLabel(period.end)} · ${basis}`,
    },
  ];
  if (detail.yearAllowance > 0) {
    facts.push({
      label: t("debts.benefits.detail.thisYear"),
      value: t("debts.benefits.detail.thisYearValue", {
        used: formatCurrency(detail.yearUsed),
        amount: formatCurrency(detail.yearAllowance),
      }),
    });
  }
  facts.push({ label: t("debts.benefits.detail.tracking"), value: tracking });
  if (benefit.enrollmentRequired) {
    facts.push({
      label: t("debts.benefits.detail.enroll"),
      value: t("debts.benefits.detail.enrollValue"),
    });
  }
  facts.push({
    label: t("debts.benefits.detail.lastUsed"),
    value: detail.lastUsed
      ? keyLabel(detail.lastUsed)
      : t("debts.benefits.detail.never"),
  });

  return (
    <View style={styles.wrap}>
      {howItWorks.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.title}>{t("debts.benefits.detail.howItWorks")}</Text>
          {howItWorks.map((line) => (
            <View key={line} style={styles.bulletRow}>
              <Text style={styles.bullet}>•</Text>
              <Text style={styles.body}>{line}</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.title}>{t("debts.benefits.detail.facts")}</Text>
        {facts.map((fact) => (
          <View key={fact.label} style={styles.factRow}>
            <Text style={styles.factLabel}>{fact.label}</Text>
            <Text style={styles.factValue}>{fact.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.title}>{t("debts.benefits.detail.credits")}</Text>
        {detail.credits.length === 0 ? (
          <Text style={styles.muted}>{t("debts.benefits.detail.noCredits")}</Text>
        ) : (
          detail.credits.map((credit, index) => (
            <View key={`${credit.date}:${index}`} style={styles.lineRow}>
              <Text style={styles.body}>
                {keyLabel(credit.date)}
                {" · "}
                {t(
                  credit.source === "credit"
                    ? "debts.benefits.detail.creditFound"
                    : "debts.benefits.detail.creditManual"
                )}
              </Text>
              {credit.amount > 0 && (
                <Text style={styles.amount}>{formatCurrency(credit.amount)}</Text>
              )}
            </View>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.title}>{t("debts.benefits.detail.history")}</Text>
        {detail.history.length === 0 ? (
          <Text style={styles.muted}>{t("debts.benefits.detail.historyNone")}</Text>
        ) : (
          detail.history.map((record) => (
            <View key={record.period.key} style={styles.lineRow}>
              <Text style={styles.body}>{periodLabel(record.period)}</Text>
              <Text
                style={[
                  styles.outcome,
                  record.outcome === "used" && styles.outcomeGood,
                  record.outcome === "missed" && styles.outcomeBad,
                ]}
              >
                {outcomeLabel(record)}
              </Text>
            </View>
          ))
        )}
      </View>

      {finePrint.length > 0 && (
        <Text style={styles.muted}>{t("debts.benefits.detail.source")}</Text>
      )}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      marginLeft: 36,
      marginBottom: 12,
      padding: 12,
      borderRadius: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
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
    bulletRow: { flexDirection: "row", gap: 6 },
    bullet: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
    body: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textDim },
    muted: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    factRow: { gap: 1, paddingVertical: 2 },
    factLabel: { fontSize: 11, color: colors.textMuted },
    factValue: { fontSize: 13, lineHeight: 18, color: colors.text },
    lineRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 10,
    },
    amount: { fontSize: 13, fontWeight: "600", color: colors.text },
    outcome: { fontSize: 13, fontWeight: "600", color: colors.textDim },
    outcomeGood: { color: colors.success },
    outcomeBad: { color: colors.danger },
  });

export default CardBenefitDetail;
