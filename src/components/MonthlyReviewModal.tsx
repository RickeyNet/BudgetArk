/**
 * BudgetArk - Monthly Review Modal
 * File: src/components/MonthlyReviewModal.tsx
 *
 * End-of-month recap (income vs spending, category movers, streaks) built
 * from utils/budgetInsights. Opening it counts toward the monthly-review
 * achievement (BudgetScreen records the open), which is why it is a
 * distinct surface rather than a Budget-tab section.
 *
 * This is the Budget tab's "Insights" sheet, and a Month / Year switch
 * under its header swaps the monthly recap for the full-year report
 * (AnnualReportView) - one place for both instead of a separate report on
 * another tab. The Year body is rendered inside this Modal's own
 * ScrollView on purpose: a second Modal is the iOS silent-present failure.
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Animated,
  useAnimatedValue,
  Easing,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost from "./ConfirmHost";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { categoryLabel } from "../i18n/categoryLabel";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import SparklineChart from "./SparklineChart";
import FadeSlide from "./FadeSlide";
import { useReduceMotion } from "../hooks/useReduceMotion";
import { triggerHaptic } from "../utils/haptics";
import AnnualReportView, {
  type AnnualReportViewHandle,
} from "./AnnualReportView";
import type { MonthlyReviewData } from "../utils/budgetInsights";

interface MonthlyReviewModalProps {
  visible: boolean;
  onClose: () => void;
  data: MonthlyReviewData | null;
  /**
   * Called with a budget entry's id when the user taps it in the Year
   * tab's category breakdown. The host closes this sheet and opens the
   * entry's edit sheet.
   */
  onOpenEntry?: (entryId: string) => void;
}

type InsightsPeriod = "month" | "year";
const PERIODS: readonly InsightsPeriod[] = ["month", "year"];
/** Inner padding of the Month / Year switch; the sliding pill sits inside it. */
const SWITCH_PAD = 4;

// Cache keyed by language too - a language switch must not serve the
// previous language's month names.
const SHORT_MONTH: Record<string, string> = {};
const formatShortMonth = (monthKey: string, locale: string): string => {
  const cacheKey = `${locale}:${monthKey}`;
  if (SHORT_MONTH[cacheKey]) return SHORT_MONTH[cacheKey];
  const d = new Date(`${monthKey}-01T00:00:00`);
  const label = d.toLocaleDateString(locale, { month: "short" });
  SHORT_MONTH[cacheKey] = label;
  return label;
};

const formatFullMonth = (monthKey: string, locale: string): string => {
  const d = new Date(`${monthKey}-01T00:00:00`);
  return d.toLocaleDateString(locale, { month: "long", year: "numeric" });
};

const buildComparisonLabel = (
  t: (key: "new" | "stopped" | "flat") => string,
  percentChange: number | null,
  current: number,
  average: number
): string => {
  if (percentChange != null) {
    return `${percentChange > 0 ? "+" : ""}${percentChange.toFixed(0)}%`;
  }
  if (average === 0 && current > 0) return t("new");
  if (current === 0 && average > 0) return t("stopped");
  return t("flat");
};

const MonthlyReviewModal: React.FC<MonthlyReviewModalProps> = ({
  visible,
  onClose,
  data,
  onOpenEntry,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Kept across opens while the Budget tab stays mounted, so someone who
  // lives in the Year view comes back to it.
  const [period, setPeriod] = useState<InsightsPeriod>("month");
  // True while the Year tab shows a category breakdown page, which brings
  // its own Back header - this sheet's header and switch step aside.
  const [yearInDetail, setYearInDetail] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const yearRef = useRef<AnnualReportViewHandle>(null);

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  // The switch's highlight is one pill that slides between the two labels
  // (0 = Month, 1 = Year) instead of two backgrounds blinking on and off.
  const reduceMotion = useReduceMotion();
  // useAnimatedValue instead of useRef(new Animated.Value()).current so no
  // ref is read during render.
  const thumb = useAnimatedValue(0);
  const [switchWidth, setSwitchWidth] = useState(0);
  const thumbWidth = Math.max(0, (switchWidth - SWITCH_PAD * 2) / PERIODS.length);

  const selectPeriod = useCallback(
    (next: InsightsPeriod) => {
      if (next === period) return;
      void triggerHaptic("selection");
      const toValue = PERIODS.indexOf(next);
      if (reduceMotion) {
        thumb.setValue(toValue);
      } else {
        Animated.timing(thumb, {
          toValue,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      }
      setPeriod(next);
      setYearInDetail(false);
      scrollToTop();
    },
    [period, reduceMotion, scrollToTop, thumb]
  );

  // Android back: step out of a breakdown page before closing the sheet.
  const handleRequestClose = useCallback(() => {
    if (period === "year" && yearRef.current?.goBack()) return;
    onClose();
  }, [onClose, period]);

  if (!data) return null;

  const showYear = period === "year";
  const inDetail = showYear && yearInDetail;

  const locale = i18n.language;
  const comparisonWord = (key: "new" | "stopped" | "flat"): string =>
    t(`budget.tools.monthlyReview.comparison.${key}`);

  const {
    summaries,
    categoryChanges,
    categoryComparisons,
    streaks,
    avgMonthlySpending,
    currentMonthSpending,
    spendingVsAvgPercent,
    personSpending,
  } = data;

  const currentMonth =
    summaries.length > 0
      ? formatFullMonth(summaries[summaries.length - 1].monthKey, locale)
      : "";

  const chartData = summaries
    .filter((s) => s.totalExpenses > 0 || s.totalIncome > 0)
    .map((s) => ({
      label: formatShortMonth(s.monthKey, locale),
      value: s.totalExpenses,
    }));

  const incomeChartData = summaries
    .filter((s) => s.totalExpenses > 0 || s.totalIncome > 0)
    .map((s) => ({
      label: formatShortMonth(s.monthKey, locale),
      value: s.net,
    }));

  const hasChartData = chartData.length >= 1;
  const hasChanges = categoryChanges.length > 0;
  const hasComparisons = categoryComparisons.length > 0;
  const hasStreaks = streaks.length > 0;
  const hasPersonSpending = personSpending.length > 0;

  const isEmpty =
    !hasChartData &&
    !hasChanges &&
    !hasComparisons &&
    !hasStreaks &&
    !hasPersonSpending;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleRequestClose}
    >
      <View style={styles.screen}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {inDetail ? (
            // The breakdown page's own header starts lower than this
            // sheet's; keep it clear of the status bar.
            <View style={styles.detailSpacer} />
          ) : (
            <>
              {/* Header */}
              <View style={styles.header}>
                <View style={styles.headerTextBlock}>
                  <Text style={styles.title}>{t("budget.screen.insights.title")}</Text>
                  <Text style={styles.subtitle}>
                    {showYear ? t("bridge.reports.annual.title") : currentMonth}
                  </Text>
                </View>
                <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                  <Text style={styles.closeBtnText}>{t("common.done")}</Text>
                </TouchableOpacity>
              </View>

              {/* Month / Year switch */}
              <View
                style={styles.periodRow}
                accessibilityRole="tablist"
                onLayout={(event) =>
                  setSwitchWidth(event.nativeEvent.layout.width)
                }
              >
                {thumbWidth > 0 && (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.periodThumb,
                      {
                        width: thumbWidth,
                        transform: [
                          {
                            translateX: thumb.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0, thumbWidth],
                            }),
                          },
                        ],
                      },
                    ]}
                  />
                )}
                {PERIODS.map((p) => {
                  const selected = p === period;
                  return (
                    <TouchableOpacity
                      key={p}
                      style={styles.periodBtn}
                      activeOpacity={0.7}
                      onPress={() => selectPeriod(p)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.periodBtnText,
                          selected ? styles.periodBtnTextSelected : null,
                        ]}
                      >
                        {t(`budget.tools.monthlyReview.period.${p}`)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          <FadeSlide transitionKey={period} direction="rise">
          {showYear ? (
            <AnnualReportView
              ref={yearRef}
              active={visible}
              onOpenEntry={onOpenEntry}
              onDetailChange={setYearInDetail}
              onScrollToTop={scrollToTop}
            />
          ) : isEmpty ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>{t("budget.tools.monthlyReview.emptyTitle")}</Text>
              <Text style={styles.emptySubtext}>{t("budget.tools.monthlyReview.emptyBody")}</Text>
            </View>
          ) : (
            <>
              {/* Spending vs Average callout */}
              {spendingVsAvgPercent != null && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.vsAverage.title")}</Text>
                  <View style={styles.vsRow}>
                    <View style={styles.vsStat}>
                      <Text style={styles.vsLabel}>{t("budget.tools.monthlyReview.vsAverage.thisMonth")}</Text>
                      <Text
                        style={[
                          styles.vsValue,
                          {
                            color:
                              currentMonthSpending > avgMonthlySpending
                                ? colors.warning
                                : colors.success,
                          },
                        ]}
                      >
                        {formatCurrency(currentMonthSpending)}
                      </Text>
                    </View>
                    <View style={styles.vsStat}>
                      <Text style={styles.vsLabel}>{t("budget.tools.monthlyReview.vsAverage.avgPerMonth")}</Text>
                      <Text style={[styles.vsValue, { color: colors.textDim }]}>
                        {formatCurrency(avgMonthlySpending)}
                      </Text>
                    </View>
                    <View style={styles.vsStat}>
                      <Text style={styles.vsLabel}>{t("budget.tools.monthlyReview.vsAverage.change")}</Text>
                      <Text
                        style={[
                          styles.vsValue,
                          {
                            color:
                              spendingVsAvgPercent > 0
                                ? colors.warning
                                : colors.success,
                          },
                        ]}
                      >
                        {spendingVsAvgPercent > 0 ? "+" : ""}
                        {spendingVsAvgPercent.toFixed(0)}%
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              {/* Spending by person (current month, per category) */}
              {hasPersonSpending && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.byPerson.title")}</Text>
                  <Text style={styles.cardHint}>{t("budget.tools.monthlyReview.byPerson.hint")}</Text>
                  {personSpending.map((person, i) => (
                    <View
                      key={person.personId}
                      style={[
                        styles.personGroup,
                        i === personSpending.length - 1 &&
                          styles.personGroupLast,
                      ]}
                    >
                      <View style={styles.personHeaderRow}>
                        <Text
                          style={[
                            styles.personName,
                            person.deleted && { color: colors.textMuted },
                          ]}
                          numberOfLines={1}
                        >
                          {person.name}
                        </Text>
                        <Text style={styles.personTotal}>
                          {formatCurrency(person.total)}
                        </Text>
                      </View>
                      {person.byCategory.map((cat) => (
                        <View key={cat.category} style={styles.personCatRow}>
                          <Text style={styles.personCatName} numberOfLines={1}>
                            {categoryLabel(t, cat.category)}
                          </Text>
                          <Text style={styles.personCatAmount}>
                            {formatCurrency(cat.total)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              )}

              {/* Category spending comparison */}
              {hasComparisons && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.comparison.title")}</Text>
                  <Text style={styles.cardHint}>{t("budget.tools.monthlyReview.comparison.hint")}</Text>
                  {categoryComparisons.slice(0, 5).map((comparison) => {
                    const isUp = comparison.delta > 0;
                    const changeColor =
                      comparison.delta > 0
                        ? colors.warning
                        : comparison.delta < 0
                          ? colors.success
                          : colors.textDim;

                    return (
                      <View key={comparison.category} style={styles.changeRow}>
                        <View style={styles.changeLeft}>
                          <Text style={styles.changeCategory}>{categoryLabel(t, comparison.category)}</Text>
                          <Text style={[styles.changeAmount, { color: colors.textDim }]}>
                            {t("budget.tools.monthlyReview.comparison.row", {
                              current: formatCurrency(comparison.current),
                              average: formatCurrency(comparison.average),
                            })}
                          </Text>
                        </View>
                        <View style={styles.changeRight}>
                          <Text style={[styles.changeDelta, { color: changeColor }]}>
                            {buildComparisonLabel(
                              comparisonWord,
                              comparison.percentChange,
                              comparison.current,
                              comparison.average
                            )}
                          </Text>
                          <Text style={[styles.changePercent, { color: changeColor }]}>
                            {isUp ? "+" : comparison.delta < 0 ? "-" : ""}
                            {formatCurrency(Math.abs(comparison.delta))}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Spending trend chart */}
              {hasChartData && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.spendingTrend")}</Text>
                  <SparklineChart
                    data={chartData}
                    width={320}
                    height={150}
                    lineColor={colors.warning}
                    dotColor={colors.warning}
                    labelColor={colors.textMuted}
                    gridColor={colors.cardBorder}
                    fillColor={colors.warningDim}
                  />
                </View>
              )}

              {/* Net income trend */}
              {hasChartData && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.netIncomeTrend")}</Text>
                  <SparklineChart
                    data={incomeChartData}
                    width={320}
                    height={150}
                    lineColor={colors.success}
                    dotColor={colors.success}
                    labelColor={colors.textMuted}
                    gridColor={colors.cardBorder}
                    fillColor={colors.successDim}
                  />
                </View>
              )}

              {/* Streaks */}
              {hasStreaks && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.streaks.title")}</Text>
                  {streaks.map((streak, i) => (
                    <View key={i} style={styles.streakRow}>
                      <View
                        style={[
                          styles.streakBadge,
                          {
                            backgroundColor:
                              streak.type === "positive"
                                ? colors.successDim
                                : colors.warningDim,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.streakBadgeText,
                            {
                              color:
                                streak.type === "positive"
                                  ? colors.success
                                  : colors.warning,
                            },
                          ]}
                        >
                          {t("budget.tools.monthlyReview.streaks.months", { count: streak.count })}
                        </Text>
                      </View>
                      <Text style={styles.streakLabel}>{streak.label}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Category changes */}
              {hasChanges && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("budget.tools.monthlyReview.changes.title")}</Text>
                  <Text style={styles.cardHint}>{t("budget.tools.monthlyReview.changes.hint")}</Text>
                  {categoryChanges.map((change) => {
                    const isUp = change.delta > 0;
                    const isNew = change.previous === 0 && change.current > 0;
                    const isGone = change.current === 0 && change.previous > 0;
                    const changeColor = isUp ? colors.warning : colors.success;

                    return (
                      <View key={change.category} style={styles.changeRow}>
                        <View style={styles.changeLeft}>
                          <Text style={styles.changeCategory}>
                            {categoryLabel(t, change.category)}
                          </Text>
                          <Text
                            style={[styles.changeAmount, { color: colors.textDim }]}
                          >
                            {formatCurrency(change.current)}
                          </Text>
                        </View>
                        <View style={styles.changeRight}>
                          {isNew ? (
                            <Text style={[styles.changeDelta, { color: colors.accent }]}>
                              {t("budget.tools.monthlyReview.comparison.new")}
                            </Text>
                          ) : isGone ? (
                            <Text style={[styles.changeDelta, { color: colors.textMuted }]}>
                              {t("budget.tools.monthlyReview.comparison.stopped")}
                            </Text>
                          ) : (
                            <>
                              <Text
                                style={[styles.changeDelta, { color: changeColor }]}
                              >
                                {isUp ? "+" : ""}
                                {formatCurrency(change.delta)}
                              </Text>
                              {change.percentChange != null && (
                                <Text
                                  style={[
                                    styles.changePercent,
                                    { color: changeColor },
                                  ]}
                                >
                                  {isUp ? "+" : ""}
                                  {change.percentChange.toFixed(0)}%
                                </Text>
                              )}
                            </>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          )}
          </FadeSlide>
        </ScrollView>
      </View>
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingBottom: 40,
    },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      paddingTop: 56,
      paddingBottom: 20,
    },
    title: {
      fontSize: 26,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textMuted,
    },
    headerTextBlock: {
      flex: 1,
      marginRight: 12,
    },
    detailSpacer: {
      height: 40,
    },
    periodRow: {
      flexDirection: "row",
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      padding: SWITCH_PAD,
      marginBottom: 16,
    },
    periodThumb: {
      position: "absolute",
      top: SWITCH_PAD,
      bottom: SWITCH_PAD,
      left: SWITCH_PAD,
      borderRadius: 9,
      backgroundColor: colors.accent,
    },
    periodBtn: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 8,
      borderRadius: 9,
    },
    periodBtnText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textDim,
    },
    periodBtnTextSelected: {
      color: colors.accentButtonText,
    },
    closeBtn: {
      marginTop: 4,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    closeBtnText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.accent,
    },
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      padding: 18,
      marginBottom: 14,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 12,
    },
    cardHint: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: -8,
      marginBottom: 12,
    },
    /* vs avg */
    vsRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 8,
    },
    vsStat: {
      flex: 1,
    },
    vsLabel: {
      fontSize: 11,
      color: colors.textDim,
      marginBottom: 3,
    },
    vsValue: {
      fontSize: 15,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    /* streaks */
    streakRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginBottom: 10,
    },
    streakBadge: {
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 5,
      minWidth: 52,
      alignItems: "center",
    },
    streakBadgeText: {
      fontSize: 13,
      fontWeight: "700",
    },
    streakLabel: {
      fontSize: 14,
      color: colors.text,
      flex: 1,
    },
    /* spending by person */
    personGroup: {
      paddingBottom: 10,
      marginBottom: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    personGroupLast: {
      paddingBottom: 0,
      marginBottom: 0,
      borderBottomWidth: 0,
    },
    personHeaderRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 4,
    },
    personName: {
      flex: 1,
      marginRight: 12,
      fontSize: 14,
      fontWeight: "700",
      color: colors.text,
    },
    personTotal: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    personCatRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingLeft: 12,
      paddingVertical: 3,
    },
    personCatName: {
      flex: 1,
      marginRight: 12,
      fontSize: 13,
      color: colors.textDim,
    },
    personCatAmount: {
      fontSize: 13,
      color: colors.textDim,
      fontVariant: ["tabular-nums"],
    },
    /* category changes */
    changeRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    changeLeft: {
      flex: 1,
      marginRight: 12,
    },
    changeCategory: {
      fontSize: 14,
      color: colors.text,
      fontWeight: "600",
      marginBottom: 2,
    },
    changeAmount: {
      fontSize: 12,
      fontVariant: ["tabular-nums"],
    },
    changeRight: {
      alignItems: "flex-end",
    },
    changeDelta: {
      fontSize: 14,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    changePercent: {
      fontSize: 11,
      fontWeight: "600",
      marginTop: 1,
    },
    /* empty state */
    emptyCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      padding: 28,
      alignItems: "center",
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 8,
    },
    emptySubtext: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: "center",
      lineHeight: 20,
    },
  });

export default React.memo(MonthlyReviewModal);
