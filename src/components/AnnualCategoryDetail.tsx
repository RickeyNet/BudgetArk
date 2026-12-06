/**
 * BudgetArk - Yearly Insights: category detail pages
 * File: src/components/AnnualCategoryDetail.tsx
 *
 * The yearly report only showed a total per category, so there was no way
 * to see WHAT a category was made of ("is anything besides my AI
 * subscriptions filed under Tech?"). This renders the two drill-down pages
 * the Year view swaps in for its own body:
 *
 *   1. Category page - the total with a comparison against the same months
 *      of the previous year, a month strip showing when the money went
 *      (tap a month to focus on it), the recurring vs one-time split, and
 *      the spending grouped by entry name, biggest first.
 *   2. Group page    - every entry in one of those groups; tapping one
 *      hands its id to the host so it can be edited.
 *
 * Kept deliberately light on controls: one quiet back link that names
 * where it goes, and otherwise the content itself is what you tap (a
 * month bar, a name, an entry).
 *
 * Deliberately rendered INSIDE the Insights sheet's existing Modal rather
 * than as a second Modal: stacking or swapping Modals is the iOS
 * silent-present failure this codebase keeps hitting. Pure presentation -
 * all math lives in utils/annualReport. Entry names shown here never reach
 * the report's share text.
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { categoryLabel } from "../i18n/categoryLabel";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import AnimatedBar from "./AnimatedBar";
import AnnualMonthStrip from "./AnnualMonthStrip";
import FadeSlide from "./FadeSlide";
import {
  filterBreakdownToMonth,
  type AnnualCategoryBreakdown,
  type AnnualSpendGroup,
  type AnnualSpendLine,
} from "../utils/annualReport";

interface AnnualCategoryDetailProps {
  /** The whole year's breakdown; the month filter is applied here. */
  breakdown: AnnualCategoryBreakdown;
  /** Group whose entries are shown; null = the category page. */
  groupKey: string | null;
  /** YYYY-MM the pages are focused on; null = the whole year. */
  monthKey: string | null;
  onBack: () => void;
  onSelectGroup: (groupKey: string) => void;
  onSelectMonth: (monthKey: string | null) => void;
  /** Omitted = entry rows are read-only. */
  onOpenEntry?: (entryId: string) => void;
}

/** Locale-formatted date that can't throw on a locale the engine lacks. */
const safeDateLabel = (
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string => {
  try {
    return date.toLocaleDateString(locale, options);
  } catch {
    return date.toLocaleDateString(undefined, options);
  }
};

const monthKeyDate = (monthKey: string): Date => {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month - 1, 1);
};

const AnnualCategoryDetail: React.FC<AnnualCategoryDetailProps> = ({
  breakdown,
  groupKey,
  monthKey,
  onBack,
  onSelectGroup,
  onSelectMonth,
  onOpenEntry,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  // Everything below the month strip follows the focused month.
  const shown = useMemo(
    () => (monthKey ? filterBreakdownToMonth(breakdown, monthKey) : breakdown),
    [breakdown, monthKey]
  );

  const group: AnnualSpendGroup | null =
    groupKey == null ? null : shown.groups.find((g) => g.key === groupKey) ?? null;

  const groupName = (g: AnnualSpendGroup): string =>
    g.label || t("bridge.reports.annual.detail.noDescription");

  /** Signed money: a refund-heavy total reads "−$12", not "$-12". */
  const money = (amount: number): string =>
    amount < 0 ? `−${formatCurrency(Math.abs(amount))}` : formatCurrency(amount);

  const categoryName = categoryLabel(t, breakdown.category);
  const monthName = monthKey
    ? safeDateLabel(monthKeyDate(monthKey), i18n.language, { month: "long" })
    : null;
  /** "March 2025" when focused on a month, else just the year. */
  const periodLabel = monthKey
    ? safeDateLabel(monthKeyDate(monthKey), i18n.language, {
        month: "long",
        year: "numeric",
      })
    : String(breakdown.year);

  const lineDateLabel = (line: AnnualSpendLine): string => {
    if (line.date) {
      const parsed = new Date(line.date);
      if (!Number.isNaN(parsed.getTime())) {
        return safeDateLabel(parsed, i18n.language, {
          month: "short",
          day: "numeric",
        });
      }
    }
    // A recurring entry's occurrence: only its month is meaningful.
    return safeDateLabel(monthKeyDate(line.monthKey), i18n.language, {
      month: "long",
    });
  };

  /** The one control on the page: a quiet link naming where it leads. */
  const backLink = (label: string) => (
    <TouchableOpacity
      style={styles.backLink}
      onPress={onBack}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={`${t("common.back")}, ${label}`}
    >
      <Text style={styles.backLinkText}>‹ {label}</Text>
    </TouchableOpacity>
  );

  /* ─── Group page: every entry in one group ─── */
  if (groupKey != null) {
    return (
      <View style={styles.page}>
        {backLink(categoryName)}
        <Text style={styles.eyebrow}>
          {categoryName} · {periodLabel}
        </Text>
        <Text style={styles.pageTitle} numberOfLines={2}>
          {group ? groupName(group) : t("bridge.reports.annual.detail.noDescription")}
        </Text>
        <Text style={styles.heroAmount}>{money(group?.amount ?? 0)}</Text>

        <View style={styles.card}>
          {(group?.lines ?? []).map((line, i, lines) => {
            const isRefund = line.amount < 0;
            const name = line.description || (group ? groupName(group) : "");
            const meta = [
              group && line.description && line.description !== group.label
                ? line.description
                : null,
              line.recurring ? t("bridge.reports.annual.detail.recurring") : null,
              isRefund ? t("bridge.reports.annual.detail.refund") : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const row = (
              <>
                <View style={styles.lineTextBlock}>
                  <Text style={styles.lineDate}>{lineDateLabel(line)}</Text>
                  {meta ? (
                    <Text style={styles.lineMeta} numberOfLines={1}>
                      {meta}
                    </Text>
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.lineAmount,
                    isRefund ? { color: colors.success } : null,
                  ]}
                >
                  {money(line.amount)}
                </Text>
                {onOpenEntry ? <Text style={styles.chevron}>›</Text> : null}
              </>
            );
            const rowStyle = [
              styles.lineRow,
              i === lines.length - 1 ? styles.rowLast : null,
            ];
            // A recurring entry appears once per month, so the id alone is
            // not a unique key.
            const key = `${line.entryId}:${line.monthKey}`;
            return onOpenEntry ? (
              <TouchableOpacity
                key={key}
                style={rowStyle}
                activeOpacity={0.6}
                onPress={() => onOpenEntry(line.entryId)}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "bridge.reports.annual.detail.openEntryA11y",
                  { name, amount: money(line.amount) }
                )}
              >
                {row}
              </TouchableOpacity>
            ) : (
              <View key={key} style={rowStyle}>
                {row}
              </View>
            );
          })}
        </View>
        {onOpenEntry ? (
          <Text style={styles.footnote}>
            {t("bridge.reports.annual.detail.entriesHint")}
          </Text>
        ) : null}
      </View>
    );
  }

  /* ─── Category page ─── */

  // Year-over-year line: only for the whole year, and only when last year
  // has data to compare with.
  const previousYear = breakdown.year - 1;
  let comparison: { text: string; color: string } | null = null;
  if (!monthKey && breakdown.previousAmount != null) {
    const delta = breakdown.amount - breakdown.previousAmount;
    if (breakdown.previousAmount <= 0) {
      comparison = {
        text: t("bridge.reports.annual.detail.vsNew", { year: previousYear }),
        color: colors.textDim,
      };
    } else if (Math.abs(delta) < 0.005) {
      comparison = {
        text: t("bridge.reports.annual.detail.vsSame", { year: previousYear }),
        color: colors.textDim,
      };
    } else if (delta > 0) {
      comparison = {
        text: `↑ ${t("bridge.reports.annual.detail.vsMore", {
          amount: formatCurrency(delta),
          year: previousYear,
        })}`,
        color: colors.warning,
      };
    } else {
      comparison = {
        text: `↓ ${t("bridge.reports.annual.detail.vsLess", {
          amount: formatCurrency(-delta),
          year: previousYear,
        })}`,
        color: colors.success,
      };
    }
  }
  const comparesPartialYear = comparison != null && breakdown.monthsCounted < 12;

  // Bars and shares are measured against the positive side only, so a
  // refund-only group can't produce a negative width or share.
  const recurring = Math.max(0, shown.recurringAmount);
  const oneOff = Math.max(0, shown.oneOffAmount);
  const splitTotal = recurring + oneOff;
  const maxGroup = Math.max(1, shown.groups[0]?.amount ?? 0);
  const shareBase = shown.amount > 0 ? shown.amount : 0;

  return (
    <View style={styles.page}>
      {backLink(String(breakdown.year))}

      {/* Hero: total, comparison, and when it happened */}
      <Text style={styles.eyebrow}>{periodLabel}</Text>
      <Text style={styles.pageTitle} numberOfLines={2}>
        {categoryName}
      </Text>
      <Text style={styles.heroAmount}>{money(shown.amount)}</Text>
      {comparison ? (
        <Text style={[styles.comparison, { color: comparison.color }]}>
          {comparison.text}
        </Text>
      ) : null}

      <View style={[styles.card, styles.stripCard]}>
        <AnnualMonthStrip
          year={breakdown.year}
          monthly={breakdown.monthly}
          monthsCounted={breakdown.monthsCounted}
          selectedMonthKey={monthKey}
          onSelectMonth={onSelectMonth}
          formatAmount={money}
        />
        <Text style={styles.cardHint}>
          {monthName
            ? t("bridge.reports.annual.detail.monthFocused", { month: monthName })
            : t("bridge.reports.annual.detail.monthHint")}
          {comparesPartialYear
            ? ` ${t("bridge.reports.annual.detail.vsSameMonths", { year: previousYear })}`
            : ""}
        </Text>
      </View>

      {/* Everything below follows the focused month */}
      <FadeSlide transitionKey={monthKey ?? "year"} direction="rise">
        {shown.groups.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>
              {monthName
                ? t("bridge.reports.annual.detail.emptyMonth", { month: monthName })
                : t("bridge.reports.annual.detail.empty", { year: breakdown.year })}
            </Text>
          </View>
        ) : (
          <>
            {splitTotal > 0 && (
              <View style={styles.card}>
                <View style={styles.splitTrack}>
                  {recurring > 0 && (
                    <View
                      style={[
                        styles.splitSegment,
                        { flex: recurring, backgroundColor: colors.accent },
                      ]}
                    />
                  )}
                  {oneOff > 0 && (
                    <View
                      style={[
                        styles.splitSegment,
                        { flex: oneOff, backgroundColor: colors.warning },
                      ]}
                    />
                  )}
                </View>
                <View style={styles.splitLegend}>
                  <View style={styles.splitItem}>
                    <View style={styles.splitLabelRow}>
                      <View
                        style={[styles.splitDot, { backgroundColor: colors.accent }]}
                      />
                      <Text style={styles.splitLabel}>
                        {t("bridge.reports.annual.detail.recurring")}
                      </Text>
                    </View>
                    <Text style={styles.splitValue}>
                      {money(shown.recurringAmount)}
                    </Text>
                  </View>
                  <View style={[styles.splitItem, styles.splitItemEnd]}>
                    <View style={styles.splitLabelRow}>
                      <View
                        style={[styles.splitDot, { backgroundColor: colors.warning }]}
                      />
                      <Text style={styles.splitLabel}>
                        {t("bridge.reports.annual.detail.oneOff")}
                      </Text>
                    </View>
                    <Text style={styles.splitValue}>
                      {money(shown.oneOffAmount)}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            <Text style={styles.sectionTitle}>
              {t("bridge.reports.annual.detail.groupsTitle")}
            </Text>
            <View style={styles.card}>
              {shown.groups.map((g, i) => {
                const pct =
                  g.amount > 0 ? Math.max(4, (g.amount / maxGroup) * 100) : 0;
                const share =
                  shareBase > 0 && g.amount > 0
                    ? Math.round((g.amount / shareBase) * 100)
                    : 0;
                const allRecurring = g.amount > 0 && g.recurringAmount >= g.amount;
                return (
                  <TouchableOpacity
                    key={g.key}
                    style={[
                      styles.groupRow,
                      i === shown.groups.length - 1 ? styles.groupRowLast : null,
                    ]}
                    activeOpacity={0.6}
                    onPress={() => onSelectGroup(g.key)}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      "bridge.reports.annual.detail.openGroupA11y",
                      { name: groupName(g), amount: money(g.amount) }
                    )}
                  >
                    <View style={styles.groupHeader}>
                      <Text
                        style={[
                          styles.groupName,
                          !g.label ? styles.groupNameDim : null,
                        ]}
                        numberOfLines={1}
                      >
                        {groupName(g)}
                      </Text>
                      <Text
                        style={[
                          styles.groupAmount,
                          g.amount < 0 ? { color: colors.success } : null,
                        ]}
                      >
                        {money(g.amount)}
                      </Text>
                      <Text style={styles.chevron}>›</Text>
                    </View>
                    <Text style={styles.groupMeta}>
                      {t("bridge.reports.annual.detail.groupMeta", {
                        count: g.count,
                        share,
                      })}
                      {allRecurring
                        ? ` · ${t("bridge.reports.annual.detail.recurring")}`
                        : ""}
                    </Text>
                    <AnimatedBar
                      percent={pct}
                      color={allRecurring ? colors.accent : colors.warning}
                      trackColor={colors.bg}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.footnote}>
              {t("bridge.reports.annual.detail.groupsHint")}
            </Text>
          </>
        )}
      </FadeSlide>
    </View>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    page: {
      paddingTop: 16,
    },
    backLink: {
      alignSelf: "flex-start",
      paddingVertical: 6,
      marginBottom: tokens.gap,
    },
    backLinkText: {
      fontSize: scale(15),
      fontWeight: "600",
      color: colors.accent,
    },
    eyebrow: {
      fontSize: scale(12),
      fontWeight: "600",
      letterSpacing: 0.4,
      color: colors.textMuted,
      marginBottom: 4,
    },
    pageTitle: {
      fontSize: scale(26),
      fontWeight: "700",
      color: colors.text,
    },
    heroAmount: {
      fontSize: scale(38),
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
      marginTop: 6,
    },
    comparison: {
      fontSize: scale(14),
      fontWeight: "600",
      marginTop: 4,
    },
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      marginTop: tokens.gap,
    },
    stripCard: {
      marginTop: tokens.gap + 4,
    },
    cardHint: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 12,
      lineHeight: scale(16),
    },
    sectionTitle: {
      fontSize: scale(16),
      fontWeight: "700",
      color: colors.text,
      marginTop: tokens.gap + 8,
    },
    footnote: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 10,
      lineHeight: scale(16),
      textAlign: "center",
    },
    emptyText: {
      fontSize: scale(14),
      color: colors.textDim,
      textAlign: "center",
      paddingVertical: 8,
    },
    splitTrack: {
      flexDirection: "row",
      height: 10,
      borderRadius: 5,
      overflow: "hidden",
      backgroundColor: colors.bg,
      gap: 2,
    },
    splitSegment: {
      height: "100%",
    },
    splitLegend: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 14,
    },
    splitItem: {
      flex: 1,
    },
    splitItemEnd: {
      alignItems: "flex-end",
    },
    splitLabelRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    splitDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 6,
    },
    splitLabel: {
      fontSize: scale(12),
      color: colors.textDim,
    },
    splitValue: {
      fontSize: scale(18),
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
      marginTop: 2,
    },
    rowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    groupRow: {
      paddingBottom: 14,
      marginBottom: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    groupRowLast: {
      paddingBottom: 0,
      marginBottom: 0,
      borderBottomWidth: 0,
    },
    groupHeader: {
      flexDirection: "row",
      alignItems: "center",
    },
    groupName: {
      flex: 1,
      marginRight: 8,
      fontSize: scale(15),
      fontWeight: "600",
      color: colors.text,
    },
    groupNameDim: {
      color: colors.textDim,
      fontStyle: "italic",
    },
    groupAmount: {
      fontSize: scale(15),
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
    },
    groupMeta: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 2,
      marginBottom: 8,
    },
    chevron: {
      fontSize: scale(18),
      color: colors.textMuted,
      marginLeft: 8,
    },
    lineRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    lineTextBlock: {
      flex: 1,
      marginRight: 8,
    },
    lineDate: {
      fontSize: scale(15),
      fontWeight: "600",
      color: colors.text,
    },
    lineMeta: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 2,
    },
    lineAmount: {
      fontSize: scale(15),
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
    },
  });
};

export default AnnualCategoryDetail;
