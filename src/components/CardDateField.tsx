/**
 * BudgetArk - Card date field
 * File: src/components/CardDateField.tsx
 *
 * A date a card's terms hang on (the day a 0% rate ends, a welcome
 * bonus deadline), picked inline in the card's edit sheet. Inline on
 * purpose: the sheet is already a Modal and a second one must never be
 * stacked on it. The grid is the shared MonthDayCalendar (never a
 * hand-rolled one); this file only adds the month stepper and the
 * collapsed "date / Change / Clear" row around it.
 */

import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

import MonthDayCalendar from "./MonthDayCalendar";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";

interface CardDateFieldProps {
  label: string;
  /** `YYYY-MM-DD`, or undefined when not set. */
  value?: string;
  onChange: (value: string | undefined) => void;
}

const pad = (n: number): string => String(n).padStart(2, "0");

const shiftMonth = (yearMonth: string, by: number): string => {
  const [year, month] = yearMonth.split("-").map(Number);
  const date = new Date(year, month - 1 + by, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
};

const currentYearMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
};

const CardDateField: React.FC<CardDateFieldProps> = ({ label, value, onChange }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const [yearMonth, setYearMonth] = useState<string>(
    () => value?.slice(0, 7) ?? currentYearMonth()
  );

  const shown = useMemo(() => {
    if (!value) return null;
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(i18n.language, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [value, i18n.language]);

  const monthTitle = useMemo(() => {
    const [year, month] = yearMonth.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(i18n.language, {
      month: "long",
      year: "numeric",
    });
  }, [yearMonth, i18n.language]);

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={styles.label}>{label}</Text>
          <Text style={[styles.value, !shown && styles.valueEmpty]}>
            {shown ?? t("debts.benefits.offers.form.notSet")}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            if (!open) setYearMonth(value?.slice(0, 7) ?? currentYearMonth());
            setOpen((current) => !current);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <Text style={styles.action}>
            {open
              ? t("common.done")
              : shown
                ? t("debts.benefits.offers.form.change")
                : t("debts.benefits.offers.form.set")}
          </Text>
        </TouchableOpacity>
        {shown && !open ? (
          <TouchableOpacity onPress={() => onChange(undefined)} accessibilityRole="button">
            <Text style={styles.clear}>{t("debts.benefits.offers.form.clear")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {open ? (
        <View style={styles.picker}>
          <View style={styles.stepper}>
            <TouchableOpacity
              onPress={() => setYearMonth((current) => shiftMonth(current, -1))}
              accessibilityRole="button"
              accessibilityLabel={t("debts.benefits.offers.form.prevMonth")}
              hitSlop={8}
            >
              <Text style={styles.step}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.monthTitle}>{monthTitle}</Text>
            <TouchableOpacity
              onPress={() => setYearMonth((current) => shiftMonth(current, 1))}
              accessibilityRole="button"
              accessibilityLabel={t("debts.benefits.offers.form.nextMonth")}
              hitSlop={8}
            >
              <Text style={styles.step}>›</Text>
            </TouchableOpacity>
          </View>
          <MonthDayCalendar
            yearMonth={yearMonth}
            mode="date"
            selectedDay={
              value?.slice(0, 7) === yearMonth ? Number(value.slice(8, 10)) : null
            }
            onSelectDay={(day) => {
              onChange(`${yearMonth}-${pad(day)}`);
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { gap: 8 },
    row: { flexDirection: "row", alignItems: "center", gap: 14 },
    rowText: { flex: 1, gap: 2 },
    label: { fontSize: 12, fontWeight: "600", color: colors.textDim },
    value: { fontSize: 15, fontWeight: "600", color: colors.text },
    valueEmpty: { color: colors.textMuted, fontWeight: "400" },
    action: { fontSize: 13, fontWeight: "700", color: colors.accent },
    clear: { fontSize: 13, fontWeight: "600", color: colors.textMuted },
    picker: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      padding: 10,
      gap: 8,
      backgroundColor: colors.bg,
    },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 6,
    },
    step: { fontSize: 24, fontWeight: "600", color: colors.accent, paddingHorizontal: 8 },
    monthTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  });

export default CardDateField;
