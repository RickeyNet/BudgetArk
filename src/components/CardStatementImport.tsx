/**
 * BudgetArk - Card statement import
 * File: src/components/CardStatementImport.tsx
 *
 * The "Import a statement (CSV)" block inside a card in Card insights.
 * It exists so a card's benefit credits and interest charges can be
 * caught up from a file without connecting a bank and without the
 * Review Inbox: the file is read, only the lines Card insights
 * recognises are shown, and nothing is stored until the user taps Add.
 *
 * Inline on purpose - Card insights is already a Modal and this codebase
 * never stacks a second one. The preview is planned again against the
 * stored state at the moment of saving, so a sync that lands in between
 * cannot be overwritten. All the deciding is in
 * utils/cardStatementImport; picking and reading the file is in
 * services/cardStatementFile.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { CardBenefitsState } from "../utils/cardBenefits";
import { parseBenefitDate } from "../utils/cardBenefits";
import {
  planCardStatementImport,
  type StatementLine,
} from "../utils/cardStatementImport";
import { pickCardStatementFile } from "../services/cardStatementFile";
import { triggerHaptic } from "../utils/haptics";

/** Longest list shown per section before "and N more". */
const PREVIEW_ROWS = 8;

interface CardStatementImportProps {
  /** The Debts-tab card the statement belongs to. */
  debtId: string;
  state: CardBenefitsState;
  /** Store an update; rejects when the write fails. */
  onApply: (
    update: (state: CardBenefitsState) => CardBenefitsState
  ) => Promise<void>;
}

type StatementErrorReason =
  | "tooLarge"
  | "unreadable"
  | "empty"
  | "columns"
  | "tooManyRows"
  | "saveFailed";

type Phase =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "error"; reason: StatementErrorReason }
  | { kind: "preview"; lines: StatementLine[]; skippedRows: number }
  | { kind: "done"; credits: number; interest: number };

const CardStatementImport: React.FC<CardStatementImportProps> = ({
  debtId,
  state,
  onApply,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  const lines = phase.kind === "preview" ? phase.lines : null;
  const plan = useMemo(
    () =>
      lines
        ? planCardStatementImport({
            state,
            debtId,
            lines,
            nowISO: new Date().toISOString(),
          })
        : null,
    [lines, state, debtId]
  );

  const dayLabel = (key: string): string => {
    const date = parseBenefitDate(key);
    return date
      ? date.toLocaleDateString(i18n.language, {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : key;
  };
  const monthLabel = (month: number): string =>
    new Date(2026, month - 1, 1).toLocaleDateString(i18n.language, { month: "long" });
  const sum = (items: readonly { amount: number }[]): number =>
    items.reduce((total, item) => total + item.amount, 0);

  const choose = async () => {
    setPhase({ kind: "busy" });
    const result = await pickCardStatementFile();
    if (!mounted.current) return;
    if (result.kind === "canceled") setPhase({ kind: "idle" });
    else if (result.kind === "error") {
      void triggerHaptic("error");
      setPhase({ kind: "error", reason: result.reason });
    } else {
      setPhase({
        kind: "preview",
        lines: result.lines,
        skippedRows: result.skippedRows,
      });
    }
  };

  const save = async () => {
    if (phase.kind !== "preview" || !plan) return;
    const counts = { credits: plan.credits.length, interest: plan.interest.length };
    const toStore = phase.lines;
    setPhase({ kind: "busy" });
    try {
      await onApply(
        (current) =>
          planCardStatementImport({
            state: current,
            debtId,
            lines: toStore,
            nowISO: new Date().toISOString(),
          }).state
      );
      if (!mounted.current) return;
      void triggerHaptic("success");
      setPhase({ kind: "done", ...counts });
    } catch {
      if (!mounted.current) return;
      void triggerHaptic("error");
      setPhase({ kind: "error", reason: "saveFailed" });
    }
  };

  if (phase.kind === "busy") {
    return (
      <View style={styles.wrap}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (phase.kind === "preview" && plan) {
    const section = (
      title: string,
      rows: { key: string; label: string; amount: number }[]
    ) =>
      rows.length === 0 ? null : (
        <View style={styles.section}>
          <Text style={styles.title}>{title}</Text>
          {rows.slice(0, PREVIEW_ROWS).map((row) => (
            <View key={row.key} style={styles.lineRow}>
              <Text style={styles.body}>{row.label}</Text>
              <Text style={styles.amount}>{formatCurrency(row.amount)}</Text>
            </View>
          ))}
          {rows.length > PREVIEW_ROWS && (
            <Text style={styles.muted}>
              {t("debts.benefits.statement.more", {
                count: rows.length - PREVIEW_ROWS,
              })}
            </Text>
          )}
        </View>
      );
    return (
      <View style={styles.wrap}>
        <Text style={styles.heading}>{t("debts.benefits.statement.previewTitle")}</Text>
        {plan.from && plan.to && (
          <Text style={styles.muted}>
            {t("debts.benefits.statement.range", {
              count: plan.lines,
              from: dayLabel(plan.from),
              to: dayLabel(plan.to),
            })}
          </Text>
        )}
        {section(
          t("debts.benefits.statement.creditsTitle", {
            count: plan.credits.length,
            total: formatCurrency(sum(plan.credits)),
          }),
          plan.credits.map((credit, index) => ({
            key: `c:${index}`,
            label: `${dayLabel(credit.date)} · ${credit.benefitName}`,
            amount: credit.amount,
          }))
        )}
        {section(
          t("debts.benefits.statement.interestTitle", {
            count: plan.interest.length,
            total: formatCurrency(sum(plan.interest)),
          }),
          plan.interest.map((charge, index) => ({
            key: `i:${index}`,
            label: dayLabel(charge.date),
            amount: charge.amount,
          }))
        )}
        {!plan.changed && (
          <Text style={styles.body}>{t("debts.benefits.statement.none")}</Text>
        )}
        {plan.renewalMonth !== null && (
          <Text style={styles.muted}>
            {t("debts.benefits.statement.renewal", {
              month: monthLabel(plan.renewalMonth),
            })}
          </Text>
        )}
        {plan.alreadyCounted > 0 && (
          <Text style={styles.muted}>
            {t("debts.benefits.statement.already", { count: plan.alreadyCounted })}
          </Text>
        )}
        {plan.tooOld > 0 && (
          <Text style={styles.muted}>
            {t("debts.benefits.statement.tooOld", { count: plan.tooOld })}
          </Text>
        )}
        {phase.skippedRows > 0 && (
          <Text style={styles.muted}>
            {t("debts.benefits.statement.skipped", { count: phase.skippedRows })}
          </Text>
        )}
        {!plan.hasCardType && (
          <Text style={styles.muted}>{t("debts.benefits.statement.noType")}</Text>
        )}
        <View style={styles.actions}>
          {plan.changed && (
            <TouchableOpacity
              style={styles.primary}
              onPress={() => void save()}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>
                {t("debts.benefits.statement.add")}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setPhase({ kind: "idle" })}
            accessibilityRole="button"
          >
            <Text style={styles.link}>
              {plan.changed ? t("common.cancel") : t("debts.benefits.statement.close")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {phase.kind === "error" && (
        <Text style={[styles.body, { color: colors.danger }]}>
          {t(`debts.benefits.statement.error.${phase.reason}`)}
        </Text>
      )}
      {phase.kind === "done" && (
        <Text style={[styles.body, { color: colors.success }]}>
          {t("debts.benefits.statement.done", {
            credits: phase.credits,
            interest: phase.interest,
          })}
        </Text>
      )}
      <TouchableOpacity onPress={() => void choose()} accessibilityRole="button">
        <Text style={styles.link}>{t("debts.benefits.statement.link")}</Text>
      </TouchableOpacity>
      <Text style={styles.muted}>{t("debts.benefits.statement.hint")}</Text>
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
      gap: 8,
    },
    section: { gap: 4, marginTop: 4 },
    heading: { fontSize: 14, fontWeight: "700", color: colors.text },
    title: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: colors.textMuted,
    },
    body: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textDim },
    muted: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    lineRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 10,
    },
    amount: { fontSize: 13, fontWeight: "600", color: colors.text },
    link: { fontSize: 13, fontWeight: "600", color: colors.accent, paddingVertical: 4 },
    actions: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 4 },
    primary: {
      backgroundColor: colors.accent,
      borderRadius: 9,
      paddingVertical: 9,
      paddingHorizontal: 14,
    },
    primaryText: { fontSize: 13, fontWeight: "700", color: colors.accentButtonText },
  });

export default CardStatementImport;
