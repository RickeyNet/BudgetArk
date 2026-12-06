/**
 * BudgetArk - Annual Financial Report (Year view of Insights)
 * File: src/components/AnnualReportView.tsx
 *
 * One calendar year at a glance: debt paid, money set aside, net-worth
 * change, cash flow, months under budget, every spending category, and the
 * monthly trend. Year is selectable (any year that has data). A "Share
 * summary" button sends an aggregates-only text recap via the OS share
 * sheet - no PII.
 *
 * This used to be its own modal behind a card on the Bridge tab, which made
 * the year feel like a separate report from the month. It is now the body
 * of the Insights sheet's "Year" tab (MonthlyReviewModal), so month and
 * year sit behind one switch. It renders CONTENT ONLY - no Modal, no
 * ScrollView - because the host owns both; a second Modal is the iOS
 * silent-present failure.
 *
 * Tapping a spending category swaps the body for its breakdown
 * (AnnualCategoryDetail): what the category is made of, then the entries
 * behind each name. The host hides its own header while a breakdown page
 * is showing (`onDetailChange`) and routes Android back through `goBack`.
 *
 * Loads its own storage whenever it becomes `active`, so the host only has
 * to mount it.
 */

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import {
  LayoutAnimation,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { categoryLabel } from "../i18n/categoryLabel";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import SparklineChart from "./SparklineChart";
import AnnualCategoryDetail from "./AnnualCategoryDetail";
import AnimatedBar from "./AnimatedBar";
import FadeSlide, { type FadeSlideDirection } from "./FadeSlide";
import { triggerHaptic } from "../utils/haptics";
import type { BudgetEntry } from "../types";
import { getBudgetEntries, getAllLimitsByMonth } from "../storage/budgetStorage";
import { getPayments } from "../storage/debtStorage";
import { getNetWorthSnapshots } from "../storage/netWorthSnapshotStorage";
import {
  buildAnnualReport,
  buildAnnualCategoryBreakdown,
  listReportYears,
  formatAnnualReportShareText,
  type AnnualReportData,
} from "../utils/annualReport";
import { getCardBenefitsState } from "../storage/cardBenefitsStorage";
import type { CardBenefitsState } from "../utils/cardBenefits";
import { cardYearTotals } from "../utils/cardOffers";

interface AnnualReportViewProps {
  /** True while the Year tab is on screen; each activation reloads storage. */
  active: boolean;
  /**
   * Called with a budget entry's id when the user taps it in a category
   * breakdown. The host closes its modal and opens the entry for editing.
   */
  onOpenEntry?: (entryId: string) => void;
  /** Fires when a breakdown page replaces (true) or returns to (false) the report. */
  onDetailChange?: (inDetail: boolean) => void;
  /** Scrolls the host's ScrollView to the top - each page starts there. */
  onScrollToTop?: () => void;
}

export interface AnnualReportViewHandle {
  /**
   * Steps back one breakdown page. Returns false when already on the
   * report, so the host knows to close instead (Android back).
   */
  goBack: () => boolean;
}

/** Which page of the report is showing. */
type ReportView =
  | { kind: "report" }
  | {
      kind: "category";
      category: string;
      groupKey: string | null;
      /** Month the category pages are focused on (YYYY-MM); null = year. */
      monthKey: string | null;
    };

const REPORT_VIEW: ReportView = { kind: "report" };

const AnnualReportView = forwardRef<
  AnnualReportViewHandle,
  AnnualReportViewProps
>(({ active, onOpenEntry, onDetailChange, onScrollToTop }, ref) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  const [years, setYears] = useState<number[]>([new Date().getFullYear()]);
  const [selectedYear, setSelectedYear] = useState<number>(
    new Date().getFullYear()
  );
  const [report, setReport] = useState<AnnualReportData | null>(null);
  const [cardState, setCardState] = useState<CardBenefitsState | null>(null);
  const cardYear = useMemo(
    () => (cardState ? cardYearTotals(cardState, selectedYear) : null),
    [cardState, selectedYear]
  );
  const [isLoaded, setIsLoaded] = useState(false);
  // Kept so a category breakdown can be computed on tap without another
  // storage read.
  const [entries, setEntries] = useState<BudgetEntry[]>([]);
  const [view, setView] = useState<ReportView>(REPORT_VIEW);
  const [showAllCategories, setShowAllCategories] = useState(false);

  // Which way the next page slides in; set together with the page.
  const [direction, setDirection] = useState<FadeSlideDirection>("forward");

  // Each page starts at its top; every page shares the host's ScrollView.
  const goTo = useCallback(
    (next: ReportView, towards: FadeSlideDirection = "forward") => {
      setDirection(towards);
      setView(next);
      onDetailChange?.(next.kind !== "report");
      onScrollToTop?.();
    },
    [onDetailChange, onScrollToTop]
  );

  const handleBack = useCallback(() => {
    if (view.kind === "category" && view.groupKey != null) {
      // Back to the category page, keeping the month it was focused on.
      goTo({ ...view, groupKey: null }, "back");
    } else {
      goTo(REPORT_VIEW, "back");
    }
  }, [goTo, view]);

  useImperativeHandle(
    ref,
    () => ({
      goBack: () => {
        if (view.kind === "report") return false;
        handleBack();
        return true;
      },
    }),
    [handleBack, view.kind]
  );

  const breakdown = useMemo(
    () =>
      view.kind === "category"
        ? buildAnnualCategoryBreakdown(selectedYear, entries, view.category)
        : null,
    [entries, selectedYear, view]
  );

  // Load all source data once per activation, recompute the selected year
  // locally.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    (async () => {
      try {
        const [entries, payments, snapshots, limitsByMonth] = await Promise.all([
          getBudgetEntries(),
          getPayments(),
          getNetWorthSnapshots(),
          getAllLimitsByMonth(),
        ]);
        if (cancelled) return;
        // Card insights is an extra section: a failed read just hides it.
        void getCardBenefitsState()
          .then((state) => {
            if (!cancelled) setCardState(state);
          })
          .catch(() => {
            if (!cancelled) setCardState(null);
          });

        const availableYears = listReportYears({ entries, payments, snapshots });
        const year = availableYears.includes(selectedYear)
          ? selectedYear
          : availableYears[0];

        setYears(availableYears);
        setSelectedYear(year);
        setEntries(entries);
        // Every activation starts on the report page, never a stale
        // breakdown.
        setView(REPORT_VIEW);
        onDetailChange?.(false);
        setReport(
          buildAnnualReport(year, { entries, payments, snapshots, limitsByMonth })
        );
        setIsLoaded(true);
      } catch (error) {
        if (cancelled) return;
        if (__DEV__) console.warn("Annual report load failed:", error);
        setReport(null);
        setIsLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
    // selectedYear is intentionally excluded - year switches recompute via
    // handleSelectYear below without re-reading storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const handleSelectYear = useCallback(async (year: number) => {
    setSelectedYear(year);
    try {
      const [entries, payments, snapshots, limitsByMonth] = await Promise.all([
        getBudgetEntries(),
        getPayments(),
        getNetWorthSnapshots(),
        getAllLimitsByMonth(),
      ]);
      setEntries(entries);
      setReport(
        buildAnnualReport(year, { entries, payments, snapshots, limitsByMonth })
      );
    } catch (error) {
      if (__DEV__) console.warn("Annual report year switch failed:", error);
    }
  }, []);

  const handleShare = useCallback(async () => {
    if (!report) return;
    try {
      await Share.share({
        message: formatAnnualReportShareText(report, formatCurrency),
      });
    } catch (error) {
      if (__DEV__) console.warn("Annual report share failed:", error);
    }
  }, [report, formatCurrency]);

  const netWorthChange = report?.netWorth.change ?? null;
  const netWorthColor =
    netWorthChange == null
      ? colors.textDim
      : netWorthChange >= 0
        ? colors.success
        : colors.danger;

  const chartData = report?.monthlySpending ?? [];
  const hasChart = chartData.some((p) => p.value > 0);

  if (view.kind === "category" && breakdown) {
    return (
      <FadeSlide
        transitionKey={`${view.category}:${view.groupKey ?? ""}`}
        direction={direction}
      >
        <AnnualCategoryDetail
          breakdown={breakdown}
          groupKey={view.groupKey}
          monthKey={view.monthKey}
          onBack={handleBack}
          onSelectGroup={(groupKey) => goTo({ ...view, groupKey })}
          onSelectMonth={(monthKey) => {
            // Stays on the same page: no slide, no scroll jump - the lists
            // below the strip cross-fade on their own.
            void triggerHaptic("selection");
            setView({ ...view, monthKey });
          }}
          onOpenEntry={onOpenEntry}
        />
      </FadeSlide>
    );
  }

  return (
    <FadeSlide transitionKey="report" direction={direction}>
          {/* Year picker - shown even for a single year: it is the only
              place this view names the year it is reporting. */}
          {(
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.yearRow}
            >
              {years.map((year) => {
                const isSelected = year === selectedYear;
                return (
                  <TouchableOpacity
                    key={year}
                    style={[
                      styles.yearChip,
                      {
                        borderColor: isSelected
                          ? colors.accent
                          : colors.cardBorder,
                        backgroundColor: isSelected
                          ? `${colors.accent}20`
                          : colors.card,
                      },
                    ]}
                    onPress={() => {
                      if (year === selectedYear) return;
                      void triggerHaptic("selection");
                      void handleSelectYear(year);
                    }}
                  >
                    <Text
                      style={[
                        styles.yearChipText,
                        { color: isSelected ? colors.accent : colors.textDim },
                      ]}
                    >
                      {year}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          <FadeSlide
            transitionKey={String(report?.year ?? selectedYear)}
            direction="rise"
          >
          {!isLoaded ? null : !report || !report.hasData ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>{t("bridge.reports.annual.empty.title", { year: selectedYear })}</Text>
              <Text style={styles.emptySubtext}>
                {t("bridge.reports.annual.empty.body", { year: selectedYear })}
              </Text>
            </View>
          ) : (
            <>
              {/* Headline stat tiles */}
              <View style={styles.tileGrid}>
                <View style={styles.tile}>
                  <Text style={styles.tileLabel}>{t("bridge.reports.annual.tiles.debtPaid")}</Text>
                  <Text style={[styles.tileValue, { color: colors.success }]}>
                    {formatCurrency(report.debtPaid)}
                  </Text>
                  <Text style={styles.tileHint}>
                    {t("bridge.reports.annual.tiles.payments", { count: report.paymentCount })}
                  </Text>
                </View>

                <View style={styles.tile}>
                  <Text style={styles.tileLabel}>{t("bridge.reports.annual.tiles.setAside")}</Text>
                  <Text style={[styles.tileValue, { color: colors.teal }]}>
                    {formatCurrency(report.totalContributed)}
                  </Text>
                  <Text style={styles.tileHint}>{t("bridge.reports.annual.tiles.setAsideHint")}</Text>
                </View>

                <View style={styles.tile}>
                  <Text style={styles.tileLabel}>{t("bridge.reports.annual.tiles.netWorthChange")}</Text>
                  <Text style={[styles.tileValue, { color: netWorthColor }]}>
                    {netWorthChange == null
                      ? "-"
                      : `${netWorthChange >= 0 ? "+" : "−"}${formatCurrency(
                          Math.abs(netWorthChange)
                        )}`}
                  </Text>
                  <Text style={styles.tileHint}>
                    {netWorthChange == null
                      ? t("bridge.reports.annual.tiles.notEnoughHistory")
                      : t("bridge.reports.annual.tiles.startVsEnd")}
                  </Text>
                </View>

                <View style={styles.tile}>
                  <Text style={styles.tileLabel}>{t("bridge.reports.annual.tiles.savingsRate")}</Text>
                  <Text
                    style={[
                      styles.tileValue,
                      {
                        color:
                          report.savingsRate == null
                            ? colors.textDim
                            : report.savingsRate >= 0
                              ? colors.success
                              : colors.danger,
                      },
                    ]}
                  >
                    {report.savingsRate == null
                      ? "-"
                      : `${Math.round(report.savingsRate)}%`}
                  </Text>
                  <Text style={styles.tileHint}>{t("bridge.reports.annual.tiles.savingsRateHint")}</Text>
                </View>
              </View>

              {/* Cash flow */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t("bridge.reports.annual.cashFlow.title")}</Text>
                <View style={styles.flowRow}>
                  <Text style={styles.flowLabel}>{t("bridge.reports.annual.cashFlow.income")}</Text>
                  <Text style={[styles.flowValue, { color: colors.success }]}>
                    {formatCurrency(report.totalIncome)}
                  </Text>
                </View>
                <View style={styles.flowRow}>
                  <Text style={styles.flowLabel}>{t("bridge.reports.annual.cashFlow.expenses")}</Text>
                  <Text style={[styles.flowValue, { color: colors.warning }]}>
                    {formatCurrency(report.totalExpenses)}
                  </Text>
                </View>
                <View style={[styles.flowRow, styles.flowRowLast]}>
                  <Text style={[styles.flowLabel, styles.flowLabelStrong]}>
                    {t("bridge.reports.annual.cashFlow.netSaved")}
                  </Text>
                  <Text
                    style={[
                      styles.flowValue,
                      styles.flowValueStrong,
                      {
                        color:
                          report.netSaved >= 0 ? colors.success : colors.danger,
                      },
                    ]}
                  >
                    {report.netSaved >= 0 ? "+" : "−"}
                    {formatCurrency(Math.abs(report.netSaved))}
                  </Text>
                </View>
              </View>

              {/* What the cards cost and gave back (Card insights) */}
              {cardYear && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("debts.benefits.year.title")}</Text>
                  <View style={styles.flowRow}>
                    <Text style={styles.flowLabel}>{t("debts.benefits.year.back")}</Text>
                    <Text style={[styles.flowValue, { color: colors.success }]}>
                      {formatCurrency(cardYear.back)}
                    </Text>
                  </View>
                  <View style={styles.flowRow}>
                    <Text style={styles.flowLabel}>{t("debts.benefits.year.fees")}</Text>
                    <Text style={[styles.flowValue, { color: colors.warning }]}>
                      {formatCurrency(cardYear.fees)}
                    </Text>
                  </View>
                  <View style={styles.flowRow}>
                    <Text style={styles.flowLabel}>
                      {t("debts.benefits.year.interest")}
                    </Text>
                    <Text style={[styles.flowValue, { color: colors.warning }]}>
                      {formatCurrency(cardYear.interest)}
                    </Text>
                  </View>
                  <View style={[styles.flowRow, styles.flowRowLast]}>
                    <Text style={[styles.flowLabel, styles.flowLabelStrong]}>
                      {t("debts.benefits.year.net")}
                    </Text>
                    <Text
                      style={[
                        styles.flowValue,
                        styles.flowValueStrong,
                        { color: cardYear.net >= 0 ? colors.success : colors.danger },
                      ]}
                    >
                      {cardYear.net >= 0 ? "+" : "−"}
                      {formatCurrency(Math.abs(cardYear.net))}
                    </Text>
                  </View>
                </View>
              )}

              {/* Months under budget */}
              {report.monthsWithLimits > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("bridge.reports.annual.underBudget.title")}</Text>
                  <Text style={styles.bigStat}>
                    {report.monthsUnderBudget}
                    <Text style={styles.bigStatDen}>
                      {" "}
                      / {report.monthsWithLimits}
                    </Text>
                  </Text>
                  <Text style={styles.cardHint}>
                    {t("bridge.reports.annual.underBudget.hint")}
                  </Text>
                </View>
              )}

              {/* Spending categories - each row opens its breakdown */}
              {report.categories.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("bridge.reports.annual.topCategories")}</Text>
                  {(showAllCategories
                    ? report.categories
                    : report.topCategories
                  ).map((cat, i) => {
                    const max = report.categories[0].amount || 1;
                    const pct = Math.max(4, (cat.amount / max) * 100);
                    const label = categoryLabel(t, cat.category);
                    // Change against the same months of the previous year;
                    // null when that year has nothing to compare with.
                    const delta =
                      cat.previousAmount != null && cat.previousAmount > 0
                        ? cat.amount - cat.previousAmount
                        : null;
                    return (
                      <TouchableOpacity
                        key={cat.category}
                        style={styles.catRow}
                        onPress={() =>
                          goTo({
                            kind: "category",
                            category: cat.category,
                            groupKey: null,
                            monthKey: null,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          "bridge.reports.annual.categories.openA11y",
                          { category: label }
                        )}
                      >
                        <View style={styles.catHeader}>
                          <Text style={styles.catName}>
                            {i === 0 ? "🏆 " : ""}
                            {label}
                          </Text>
                          <Text style={styles.catAmount}>
                            {formatCurrency(cat.amount)}
                          </Text>
                          <Text style={styles.catChevron}>›</Text>
                        </View>
                        <View style={styles.catMetaRow}>
                          <Text style={styles.catMeta}>
                            {t("bridge.reports.annual.categories.rowMeta", {
                              share: Math.round(cat.share),
                              average: formatCurrency(cat.monthlyAverage),
                            })}
                          </Text>
                          {delta != null && Math.abs(delta) >= 0.005 && (
                            <Text
                              style={[
                                styles.catDelta,
                                {
                                  color:
                                    delta > 0 ? colors.warning : colors.success,
                                },
                              ]}
                            >
                              {delta > 0 ? "↑" : "↓"}{" "}
                              {formatCurrency(Math.abs(delta))}
                            </Text>
                          )}
                        </View>
                        <AnimatedBar
                          percent={pct}
                          color={i === 0 ? colors.accent : colors.cardBorder}
                          trackColor={colors.bg}
                        />
                      </TouchableOpacity>
                    );
                  })}
                  {report.categories.length > report.topCategories.length && (
                    <TouchableOpacity
                      style={styles.catToggle}
                      onPress={() => {
                        // Let the card grow and shrink rather than snap.
                        LayoutAnimation.configureNext(
                          LayoutAnimation.Presets.easeInEaseOut
                        );
                        setShowAllCategories((v) => !v);
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.catToggleText}>
                        {showAllCategories
                          ? t("bridge.reports.annual.categories.showTop")
                          : t("bridge.reports.annual.categories.showAll", {
                              count: report.categories.length,
                            })}
                      </Text>
                    </TouchableOpacity>
                  )}
                  <Text style={styles.cardHint}>
                    {t("bridge.reports.annual.categories.hint")}
                  </Text>
                </View>
              )}

              {/* Monthly spending trend */}
              {hasChart && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t("bridge.reports.annual.trend")}</Text>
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

              {/* Share */}
              <TouchableOpacity
                style={styles.shareBtn}
                onPress={handleShare}
                accessibilityRole="button"
                accessibilityLabel={t("bridge.reports.annual.share.a11y")}
              >
                <Text style={styles.shareBtnText}>{t("bridge.reports.annual.share.button")}</Text>
              </TouchableOpacity>
              <Text style={styles.shareNote}>
                {t("bridge.reports.annual.share.note")}
              </Text>
            </>
          )}
          </FadeSlide>
    </FadeSlide>
  );
});
AnnualReportView.displayName = "AnnualReportView";

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    yearRow: {
      gap: tokens.gapSm + 2,
      paddingBottom: tokens.gap,
    },
    yearChip: {
      borderWidth: 1,
      borderRadius: tokens.radiusPill,
      paddingHorizontal: 16,
      paddingVertical: 6,
    },
    yearChipText: {
      fontSize: scale(13),
      fontWeight: "700",
    },
    tileGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: tokens.gapSm + 4,
      marginBottom: tokens.gap,
    },
    tile: {
      flexGrow: 1,
      flexBasis: "46%",
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
    },
    tileLabel: {
      fontSize: scale(11),
      color: colors.textDim,
      marginBottom: 6,
      letterSpacing: 0.3,
    },
    tileValue: {
      fontSize: scale(20),
      fontWeight: "700",
      fontVariant: ["tabular-nums"] as any,
    },
    tileHint: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 4,
    },
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      marginBottom: tokens.gap,
    },
    cardTitle: {
      fontSize: scale(16),
      fontWeight: "700",
      color: colors.text,
      marginBottom: 12,
    },
    cardHint: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 8,
      lineHeight: scale(16),
    },
    flowRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    flowRowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    flowLabel: {
      fontSize: scale(14),
      color: colors.textDim,
    },
    flowLabelStrong: {
      color: colors.text,
      fontWeight: "700",
    },
    flowValue: {
      fontSize: scale(15),
      fontWeight: "600",
      fontVariant: ["tabular-nums"] as any,
    },
    flowValueStrong: {
      fontSize: scale(17),
      fontWeight: "700",
    },
    bigStat: {
      fontSize: scale(34),
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
    },
    bigStatDen: {
      fontSize: scale(20),
      fontWeight: "600",
      color: colors.textDim,
    },
    catRow: {
      marginBottom: 12,
    },
    catHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    catChevron: {
      fontSize: scale(18),
      color: colors.textMuted,
      marginLeft: 8,
    },
    catMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 2,
      marginBottom: 6,
    },
    catMeta: {
      flex: 1,
      fontSize: scale(11),
      color: colors.textMuted,
    },
    catDelta: {
      fontSize: scale(11),
      fontWeight: "700",
      fontVariant: ["tabular-nums"] as any,
      marginLeft: 8,
    },
    catToggle: {
      alignSelf: "flex-start",
      paddingVertical: 6,
    },
    catToggleText: {
      fontSize: scale(13),
      fontWeight: "600",
      color: colors.accent,
    },
    catName: {
      fontSize: scale(13),
      color: colors.text,
      fontWeight: "600",
      flex: 1,
      marginRight: 8,
    },
    catAmount: {
      fontSize: scale(13),
      color: colors.textDim,
      fontWeight: "600",
      fontVariant: ["tabular-nums"] as any,
    },
    shareBtn: {
      backgroundColor: colors.accent,
      borderRadius: tokens.radiusSm + 2,
      paddingVertical: tokens.padSm + 2,
      alignItems: "center",
      marginTop: 4,
    },
    shareBtnText: {
      color: colors.accentButtonText,
      fontSize: scale(15),
      fontWeight: "700",
    },
    shareNote: {
      fontSize: scale(11),
      color: colors.textMuted,
      textAlign: "center",
      marginTop: 8,
    },
    emptyCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: 28,
      alignItems: "center",
    },
    emptyTitle: {
      fontSize: scale(16),
      fontWeight: "700",
      color: colors.text,
      marginBottom: 8,
      textAlign: "center",
    },
    emptySubtext: {
      fontSize: scale(13),
      color: colors.textMuted,
      textAlign: "center",
      lineHeight: scale(20),
    },
  });
};

export default AnnualReportView;
