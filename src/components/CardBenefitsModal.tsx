/**
 * BudgetArk - Card Benefits sheet
 * File: src/components/CardBenefitsModal.tsx
 *
 * Shows, per tracked card, what the card has given back against its fee
 * and every benefit with what is left of it right now, under a short
 * "What to do next" list built by utils/cardBenefits.
 *
 * Deliberately almost button-free: statement credits fill in from the
 * bank sync, so the only taps are a benefit row (mark an in-app credit or
 * a perk as used, tap again to undo), the renewal month, and adding or
 * removing a card. Adding a card and picking its account both happen
 * inside this sheet - a second Modal here would be the iOS silent-present
 * failure.
 *
 * Shows financial data only on screen (privacy mode covers it like any
 * other sheet); nothing here is shared, notified or written to a widget.
 */

import React, { useCallback, useMemo, useState } from "react";
import {
  LayoutAnimation,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost, { showConfirm } from "./ConfirmHost";
import Svg, { Circle } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import AnimatedBar from "./AnimatedBar";
import { triggerHaptic } from "../utils/haptics";
import {
  CARD_BENEFITS_CATALOG_AS_OF,
  downgradeOptionsFor,
} from "../data/cardBenefitsCatalog";
import {
  cardDashboardTotals,
  setPerkValue,
  cardVerdict,
  type CardVerdictKind,
  removeTrackedCard,
  setCardAnniversaryMonth,
  toggleManualUsage,
  type BenefitStatus,
  type CardBenefitsSummary,
  type CardInsight,
} from "../utils/cardBenefits";
import type { CardBenefitsView } from "../hooks/useCardBenefits";
import type { Debt, Payment } from "../types";
import { upcomingDebtDuesWithin } from "../utils/debtDueCalendar";
import CardOffersBlock from "./CardOffersBlock";
import {
  closedCardSummaries,
  purgeDebtInsights,
  setBonusManualSpent,
} from "../utils/cardOffers";
import CardInterestBlock from "./CardInterestBlock";
import CardBenefitDetail from "./CardBenefitDetail";
import CardStatementImport from "./CardStatementImport";
import { parseMoneyInput } from "../utils/parseMoneyInput";
import {
  interestBetween,
  setManualInterest,
  summarizeInterest,
} from "../utils/cardInterest";
import { isCreditCardDebt } from "../utils/debtType";

interface CardBenefitsModalProps {
  visible: boolean;
  onClose: () => void;
  view: CardBenefitsView;
  /** Every debt; the credit cards among them get an interest panel. */
  debts: readonly Debt[];
  /** Payments made, so a card already paid this month is not listed as due. */
  payments: readonly Payment[];
  /** Due-reminder dismissals shared with the Debts-tab banner. */
  dueDismissals?: Readonly<Record<string, string>>;
}

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const INSIGHT_ICON: Record<CardInsight["kind"], string> = {
  missedSpend: "💡",
  expiring: "⏳",
  streak: "🔁",
  renewal: "📅",
  covered: "✅",
};

/**
 * One sentence per insight, in the active language. Shared with the
 * Debts-tab tile so the tile's headline is the sheet's first line.
 */
export const useCardInsightText = (): ((insight: CardInsight) => string) => {
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  return useCallback(
    (insight: CardInsight): string => {
      switch (insight.kind) {
        case "missedSpend":
          return t(
            insight.enrollmentRequired
              ? "debts.benefits.insights.missedSpendEnroll"
              : "debts.benefits.insights.missedSpend",
            {
              card: insight.cardName,
              benefit: insight.benefitName,
              amount: formatCurrency(insight.amount),
            }
          );
        case "expiring":
          return insight.daysLeft <= 1
            ? t("debts.benefits.insights.expiringToday", {
                card: insight.cardName,
                benefit: insight.benefitName,
                amount: formatCurrency(insight.amount),
              })
            : t("debts.benefits.insights.expiring", {
                card: insight.cardName,
                benefit: insight.benefitName,
                amount: formatCurrency(insight.amount),
                days: insight.daysLeft,
              });
        case "streak":
          return t("debts.benefits.insights.streak", {
            card: insight.cardName,
            benefit: insight.benefitName,
            count: insight.periods,
            amount: formatCurrency(insight.lost),
          });
        case "renewal":
          return t("debts.benefits.insights.renewal", {
            card: insight.cardName,
            fee: formatCurrency(insight.fee),
            days: insight.daysLeft,
            captured: formatCurrency(insight.captured),
          });
        case "covered":
          return t("debts.benefits.insights.covered", {
            card: insight.cardName,
            fee: formatCurrency(insight.fee),
            captured: formatCurrency(insight.captured),
          });
      }
    },
    [t, formatCurrency]
  );
};

const monthName = (
  month: number,
  locale: string,
  format: "short" | "long"
): string => new Date(2026, month - 1, 1).toLocaleDateString(locale, { month: format });

/**
 * The share-of-fee dial on each card. Drawn at its value with no
 * animation, which keeps a long list of cards cheap to scroll.
 */
const FeeRing: React.FC<{
  percent: number;
  color: string;
  trackColor: string;
  children: React.ReactNode;
}> = ({ percent, color, trackColor, children }) => {
  const size = 64;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = (Math.max(0, Math.min(100, percent)) / 100) * circumference;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, ringStyles.center]}>{children}</View>
    </View>
  );
};

const ringStyles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
});

const CardBenefitsModal: React.FC<CardBenefitsModalProps> = ({
  visible,
  onClose,
  view,
  debts,
  payments,
  dueDismissals,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insightText = useCardInsightText();

  /**
   * Cards whose detail was toggled away from the default. With several
   * cards the dashboard opens as a list of headline panels (verdict and
   * figures) and a tap opens one; a single card starts open.
   */
  const [toggledCards, setToggledCards] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  /** `<cardId>:<benefitId>` of the perk whose value is being typed. */
  const [valueEditFor, setValueEditFor] = useState<string | null>(null);
  // The one benefit whose details are open (`<cardId>:<benefitId>`).
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [valueText, setValueText] = useState("");
  /** Card whose renewal-month picker is open. */
  const [monthPickerFor, setMonthPickerFor] = useState<string | null>(null);

  const { summaries, insights, apply, now } = view;
  /** Verdict colour: green is gaining, amber is not, grey is undecided. */
  const verdictColor = (kind: CardVerdictKind): string =>
    kind === "ahead" || kind === "onTrack" || kind === "noFee"
      ? colors.success
      : kind === "behind"
        ? colors.warning
        : kind === "canStill"
          ? colors.accent
          : colors.textMuted;
  const totals = useMemo(() => cardDashboardTotals(summaries), [summaries]);

  // Interest: every credit card on the Debts tab, premium or not.
  const interestRecords = useMemo(() => view.state.interest ?? [], [view.state.interest]);
  const creditCards = useMemo(
    () => debts.filter((d) => isCreditCardDebt(d) && !d.deletedAt),
    [debts]
  );
  const interestByDebt = useMemo(
    () =>
      new Map(
        creditCards.map((debt) => [
          debt.id,
          { debt, summary: summarizeInterest(debt, interestRecords, now) },
        ])
      ),
    [creditCards, interestRecords, now]
  );
  const interestThisYear = useMemo(() => {
    let sum = 0;
    for (const entry of interestByDebt.values()) sum += entry.summary.thisYear;
    return Math.round(sum * 100) / 100;
  }, [interestByDebt]);
  const benefitDebtIds = useMemo(
    () => new Set(summaries.map((s) => s.card.debtId).filter(Boolean)),
    [summaries]
  );
  const interestOnlyCards = creditCards.filter((d) => !benefitDebtIds.has(d.id));
  const heroNet = totals.captured - totals.fees - interestThisYear;
  // Card payments due in the next week - the same rule (and dismissals)
  // as the Debts-tab banner, narrowed to credit cards.
  const cardsDue = useMemo(
    () =>
      upcomingDebtDuesWithin(creditCards, payments, 7, dueDismissals, now),
    [creditCards, payments, dueDismissals, now]
  );
  const closedCards = useMemo(() => closedCardSummaries(view.state), [view.state]);
  const dateLabel = (key: string): string => {
    const date = new Date(key.length === 10 ? `${key}T12:00:00` : key);
    return Number.isNaN(date.getTime())
      ? key
      : date.toLocaleDateString(i18n.language, {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
  };
  const saveBonusSpent = (debtId: string, amount: number | undefined) =>
    run((state) => setBonusManualSpent(state, debtId, amount));
  const confirmDeleteClosed = (debtId: string, name: string) => {
    showConfirm(
      t("debts.benefits.closed.confirmTitle", { card: name }),
      t("debts.benefits.closed.confirmBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () => {
            const nowISO = new Date().toISOString();
            run((state) => purgeDebtInsights(state, debtId, nowISO));
          },
        },
      ]
    );
  };
  const openByDefault = summaries.length + interestOnlyCards.length <= 1;
  const isCardOpen = (id: string): boolean =>
    toggledCards.has(id) !== openByDefault;
  const toggleCard = (id: string) => {
    void triggerHaptic("selection");
    ease();
    setToggledCards((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const detailsLabel = (open: boolean): string =>
    open
      ? `▴ ${t("debts.benefits.dash.hideDetails")}`
      : `▾ ${t("debts.benefits.dash.showDetails")}`;

  const asOf = useMemo(() => {
    const [year, month] = CARD_BENEFITS_CATALOG_AS_OF.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(i18n.language, {
      month: "long",
      year: "numeric",
    });
  }, [i18n.language]);

  const ease = () =>
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

  const run = useCallback(
    (update: Parameters<typeof apply>[0]) => {
      apply(update).catch(() => {
        // The write failed, so the screen still shows the stored state.
        void triggerHaptic("error");
      });
    },
    [apply]
  );

  const saveInterest = (debtId: string, monthKey: string, amount: number) =>
    run((state) => ({
      ...state,
      interest: setManualInterest(state.interest ?? [], debtId, monthKey, amount),
    }));

  const confirmRemove = (summary: CardBenefitsSummary) => {
    showConfirm(
      t("debts.benefits.card.removeTitle", { card: summary.product.name }),
      t("debts.benefits.card.removeBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("debts.benefits.card.removeConfirm"),
          style: "destructive",
          onPress: () => {
            ease();
            const nowISO = new Date().toISOString();
            run((state) => removeTrackedCard(state, summary.card.id, nowISO));
          },
        },
      ]
    );
  };

  const toggleBenefit = (summary: CardBenefitsSummary, status: BenefitStatus) => {
    // A credit the bank already reported is not the user's to undo.
    if (status.done && !status.manualMarked) return;
    void triggerHaptic("selection");
    run((state) => toggleManualUsage(state, status, summary.card.id, new Date()));
  };

  const benefitLine = (status: BenefitStatus): string => {
    if (status.done) return t("debts.benefits.benefit.used");
    if (status.amount <= 0) {
      return t(`debts.benefits.benefit.cadence.${status.benefit.cadence}`);
    }
    return status.daysLeft <= 1
      ? t("debts.benefits.benefit.leftToday", {
          amount: formatCurrency(status.remaining),
        })
      : t("debts.benefits.benefit.left", {
          amount: formatCurrency(status.remaining),
          days: status.daysLeft,
        });
  };

  const benefitHint = (status: BenefitStatus): string | null => {
    if (status.done) return null;
    if (status.unconfirmed) return t("debts.benefits.benefit.unconfirmed");
    if (status.benefit.note) return status.benefit.note;
    if (status.benefit.tracking === "manual") {
      return t("debts.benefits.benefit.manualHint");
    }
    if (status.benefit.enrollmentRequired) {
      return t("debts.benefits.benefit.enroll");
    }
    return null;
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.header}>
            <View style={styles.headerTextBlock}>
              <Text style={styles.title}>{t("debts.benefits.title")}</Text>
              <Text style={styles.subtitle}>
                {t("debts.benefits.subtitle", { date: asOf })}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>{t("common.done")}</Text>
            </TouchableOpacity>
          </View>

          {cardsDue.length > 0 && (
            <View style={styles.dueBanner}>
              <Text style={styles.dueTitle}>
                📅 {t("debts.benefits.due.title")}
              </Text>
              {cardsDue.map((due) => (
                <Text key={due.debt.id} style={styles.dueLine}>
                  {t(
                    due.daysUntil <= 0
                      ? "debts.benefits.due.today"
                      : due.daysUntil === 1
                        ? "debts.benefits.due.tomorrow"
                        : "debts.benefits.due.inDays",
                    {
                      card: due.debt.name,
                      amount: formatCurrency(due.amount),
                      days: due.daysUntil,
                    }
                  )}
                </Text>
              ))}
            </View>
          )}

          {summaries.length > 0 && (
            <View style={styles.hero}>
              <Text style={styles.eyebrow}>{t("debts.benefits.dash.toUse")}</Text>
              <Text style={styles.heroNumber}>
                {formatCurrency(totals.remainingNow)}
              </Text>
              <Text style={styles.muted}>
                {totals.remainingNow > 0
                  ? t("debts.benefits.dash.toUseSub", { count: summaries.length })
                  : t("debts.benefits.dash.allUsedSub")}
              </Text>
              {totals.fees > 0 && (
                <View style={styles.heroBar}>
                  <AnimatedBar
                    percent={totals.percent}
                    color={totals.percent >= 100 ? colors.success : colors.accent}
                    trackColor={colors.cardBorder}
                    height={6}
                  />
                  <Text
                    style={[
                      styles.heroVerdict,
                      {
                        color:
                          heroNet >= 0 ? colors.success : colors.warning,
                      },
                    ]}
                  >
                    {t(
                      heroNet >= 0
                        ? "debts.benefits.verdict.heroAhead"
                        : "debts.benefits.verdict.heroBehind",
                      { amount: formatCurrency(Math.abs(heroNet)) }
                    )}
                  </Text>
                  <Text style={styles.meta}>
                    {t("debts.benefits.dash.feesBack", { percent: totals.percent })}
                  </Text>
                </View>
              )}
              <View style={styles.statRow}>
                <View style={styles.stat}>
                  <Text style={styles.statLabel}>{t("debts.benefits.dash.back")}</Text>
                  <Text style={[styles.statValue, { color: colors.success }]}>
                    {formatCurrency(totals.captured)}
                  </Text>
                </View>
                <View style={[styles.stat, styles.statDivider]}>
                  <Text style={styles.statLabel}>{t("debts.benefits.dash.fees")}</Text>
                  <Text style={styles.statValue}>{formatCurrency(totals.fees)}</Text>
                </View>
                <View style={[styles.stat, styles.statDivider]}>
                  <Text style={styles.statLabel}>
                    {t("debts.benefits.interest.eyebrow")}
                  </Text>
                  <Text
                    style={[
                      styles.statValue,
                      interestThisYear > 0 && { color: colors.warning },
                    ]}
                  >
                    {formatCurrency(interestThisYear)}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {summaries.length === 0 && creditCards.length > 0 && (
            <View style={styles.hero}>
              <Text style={styles.eyebrow}>{t("debts.benefits.interest.hero")}</Text>
              <Text style={styles.heroNumber}>
                {formatCurrency(interestThisYear)}
              </Text>
              <Text style={styles.muted}>
                {t("debts.benefits.interest.heroSub", { count: creditCards.length })}
              </Text>
            </View>
          )}

          {summaries.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {t("debts.benefits.insights.title")}
              </Text>
              {insights.length === 0 ? (
                <Text style={styles.muted}>{t("debts.benefits.insights.none")}</Text>
              ) : (
                insights.map((insight, index) => (
                  <View
                    key={`${insight.kind}:${insight.cardId}:${
                      "benefitId" in insight ? insight.benefitId : ""
                    }`}
                    style={[styles.insightRow, index > 0 && styles.rowDivider]}
                  >
                    <Text style={styles.insightIcon}>
                      {INSIGHT_ICON[insight.kind]}
                    </Text>
                    <Text style={styles.insightText}>{insightText(insight)}</Text>
                  </View>
                ))
              )}
            </View>
          )}

          {summaries.map((summary) => {
            const percent =
              summary.fee > 0
                ? Math.min(100, (summary.captured / summary.fee) * 100)
                : summary.available > 0
                  ? Math.min(100, (summary.captured / summary.available) * 100)
                  : 0;
            const pickerOpen = monthPickerFor === summary.card.id;
            const verdict = cardVerdict(summary, now);
            const cardInterest = summary.card.debtId
              ? interestByDebt.get(summary.card.debtId)
              : undefined;
            // Net for the card's own fee year: back, minus fee, minus interest.
            const cardNet =
              summary.captured -
              summary.fee -
              (summary.card.debtId
                ? interestBetween(
                    interestRecords,
                    summary.card.debtId,
                    summary.yearStart,
                    summary.yearEnd
                  )
                : 0);
            const tone = verdictColor(verdict.kind);
            const open = isCardOpen(summary.card.id);
            return (
              <View key={summary.card.id} style={styles.card}>
                <TouchableOpacity
                  style={styles.cardHead}
                  onPress={() => toggleCard(summary.card.id)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                >
                  <View style={styles.cardHeadText}>
                    <Text style={styles.eyebrow} numberOfLines={1}>
                      {summary.card.label
                        ? [summary.product.issuer, summary.card.label]
                            .filter(Boolean)
                            .join(" · ")
                        : summary.product.issuer || t("debts.benefits.customCard")}
                    </Text>
                    <Text style={styles.cardName}>{summary.product.name}</Text>
                    <View
                      style={[styles.badge, { backgroundColor: `${tone}20` }]}
                    >
                      <Text style={[styles.badgeText, { color: tone }]}>
                        {t(`debts.benefits.verdict.${verdict.kind}`)}
                      </Text>
                    </View>
                  </View>
                  <FeeRing
                    percent={percent}
                    color={tone}
                    trackColor={colors.cardBorder}
                  >
                    <Text style={styles.ringValue}>{Math.round(percent)}%</Text>
                    {summary.fee > 0 && (
                      <Text style={styles.ringLabel} numberOfLines={1}>
                        {t("debts.benefits.dash.ofFee")}
                      </Text>
                    )}
                  </FeeRing>
                </TouchableOpacity>

                <Text style={styles.verdictBody}>
                  {t(`debts.benefits.verdict.${verdict.kind}Body`, {
                    amount: formatCurrency(Math.abs(verdict.net)),
                    captured: formatCurrency(summary.captured),
                    fee: formatCurrency(summary.fee),
                    shortfall: formatCurrency(verdict.shortfall),
                    obtainable: formatCurrency(summary.obtainable),
                  })}
                </Text>

                <View style={styles.statRow}>
                  <View style={styles.stat}>
                    <Text style={styles.statLabel}>{t("debts.benefits.dash.back")}</Text>
                    <Text style={[styles.statValue, { color: colors.success }]}>
                      {formatCurrency(summary.captured)}
                    </Text>
                  </View>
                  <View style={[styles.stat, styles.statDivider]}>
                    <Text style={styles.statLabel}>
                      {t("debts.benefits.dash.onOffer")}
                    </Text>
                    <Text style={styles.statValue}>
                      {formatCurrency(summary.available)}
                    </Text>
                  </View>
                  <View style={[styles.stat, styles.statDivider]}>
                    <Text style={styles.statLabel}>
                      {t("debts.benefits.dash.missed")}
                    </Text>
                    <Text
                      style={[
                        styles.statValue,
                        summary.missed > 0 && { color: colors.warning },
                      ]}
                    >
                      {formatCurrency(summary.missed)}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => toggleCard(summary.card.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                >
                  <Text style={styles.detailsToggle}>{detailsLabel(open)}</Text>
                </TouchableOpacity>

                {open && (
                  <>
                <TouchableOpacity
                  onPress={() => {
                    void triggerHaptic("selection");
                    ease();
                    setMonthPickerFor(pickerOpen ? null : summary.card.id);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>
                    {summary.renewsInDays !== null &&
                    summary.card.anniversaryMonth
                      ? t("debts.benefits.card.renewsIn", {
                          month: monthName(
                            summary.card.anniversaryMonth,
                            i18n.language,
                            "long"
                          ),
                          days: summary.renewsInDays,
                        })
                      : t("debts.benefits.card.renewalUnknown")}
                  </Text>
                </TouchableOpacity>
                {pickerOpen && (
                  <View style={styles.monthBlock}>
                    <Text style={styles.muted}>
                      {t("debts.benefits.card.renewalHint")}
                    </Text>
                    <View style={styles.monthGrid}>
                      {MONTHS.map((month) => {
                        const selected = summary.card.anniversaryMonth === month;
                        return (
                          <TouchableOpacity
                            key={month}
                            style={[styles.monthChip, selected && styles.monthChipOn]}
                            onPress={() => {
                              void triggerHaptic("selection");
                              ease();
                              setMonthPickerFor(null);
                              const nowISO = new Date().toISOString();
                              run((state) =>
                                setCardAnniversaryMonth(
                                  state,
                                  summary.card.id,
                                  selected ? undefined : month,
                                  nowISO
                                )
                              );
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            accessibilityLabel={monthName(month, i18n.language, "long")}
                          >
                            <Text
                              style={[
                                styles.monthChipText,
                                selected && styles.monthChipTextOn,
                              ]}
                            >
                              {monthName(month, i18n.language, "short")}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={styles.benefitList}>
                  {summary.benefits.map((status) => {
                    const hint = benefitHint(status);
                    const locked = status.done && !status.manualMarked;
                    const editKey = `${summary.card.id}:${status.benefit.id}`;
                    const editing = valueEditFor === editKey;
                    const detailOpen = detailFor === editKey;
                    const typed = parseMoneyInput(valueText);
                    return (
                      <View key={status.benefit.id} style={styles.rowDivider}>
                      <TouchableOpacity
                        style={styles.benefitRow}
                        onPress={() => toggleBenefit(summary, status)}
                        disabled={locked}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          status.manualMarked
                            ? "debts.benefits.benefit.unmarkA11y"
                            : "debts.benefits.benefit.markA11y",
                          { benefit: status.benefit.name }
                        )}
                      >
                        <View
                          style={[styles.check, status.done && styles.checkOn]}
                        >
                          {status.done && <Text style={styles.checkMark}>✓</Text>}
                        </View>
                        <View style={styles.benefitText}>
                          <View style={styles.benefitTop}>
                            <Text
                              style={[
                                styles.benefitName,
                                status.done && styles.benefitNameDone,
                              ]}
                              numberOfLines={2}
                            >
                              {status.benefit.name}
                            </Text>
                            {status.amount > 0 && (
                              <Text style={styles.benefitAmount}>
                                {t("debts.benefits.benefit.usedOf", {
                                  used: formatCurrency(status.used),
                                  amount: formatCurrency(status.amount),
                                })}
                              </Text>
                            )}
                          </View>
                          <Text
                            style={[
                              styles.benefitLine,
                              !status.done &&
                                status.amount > 0 &&
                                status.daysLeft <= 10 &&
                                styles.metaWarn,
                            ]}
                          >
                            {benefitLine(status)}
                          </Text>
                          {status.amount > 0 && (
                            <View style={styles.benefitBar}>
                              <AnimatedBar
                                percent={(status.used / status.amount) * 100}
                                color={status.done ? colors.success : colors.accent}
                                trackColor={colors.cardBorder}
                                height={3}
                              />
                            </View>
                          )}
                          {hint && <Text style={styles.benefitHint}>{hint}</Text>}
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.perkLink}
                        onPress={() => {
                          void triggerHaptic("selection");
                          ease();
                          setDetailFor(detailOpen ? null : editKey);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: detailOpen }}
                        accessibilityLabel={t("debts.benefits.detail.showA11y", {
                          benefit: status.benefit.name,
                        })}
                      >
                        <Text style={styles.link}>
                          {detailOpen
                            ? t("debts.benefits.detail.hide")
                            : t("debts.benefits.detail.show")}
                        </Text>
                      </TouchableOpacity>
                      {detailOpen && (
                        <CardBenefitDetail
                          status={status}
                          productId={summary.product.id}
                          linked={summary.linked}
                          hasRenewalMonth={summary.renewsInDays !== null}
                        />
                      )}
                      {status.isPerk && !editing && (
                        <TouchableOpacity
                          style={styles.perkLink}
                          onPress={() => {
                            void triggerHaptic("selection");
                            ease();
                            setValueText(
                              status.perkValue > 0 ? String(status.perkValue) : ""
                            );
                            setValueEditFor(editKey);
                          }}
                          accessibilityRole="button"
                        >
                          <Text style={styles.link}>
                            {status.perkValue > 0
                              ? t("debts.benefits.benefit.valueSet", {
                                  amount: formatCurrency(status.perkValue),
                                })
                              : t("debts.benefits.benefit.setValue")}
                          </Text>
                        </TouchableOpacity>
                      )}
                      {editing && (
                        <View style={styles.perkEdit}>
                          <View style={styles.perkEditRow}>
                            <TextInput
                              style={styles.perkInput}
                              placeholder={t("debts.benefits.benefit.valuePlaceholder")}
                              placeholderTextColor={colors.textMuted}
                              value={valueText}
                              onChangeText={setValueText}
                              keyboardType="decimal-pad"
                              autoFocus
                            />
                            <TouchableOpacity
                              style={[
                                styles.perkSave,
                                typed === null && styles.perkSaveOff,
                              ]}
                              disabled={typed === null}
                              onPress={() => {
                                if (typed === null) return;
                                void triggerHaptic("success");
                                ease();
                                setValueEditFor(null);
                                const nowISO = new Date().toISOString();
                                run((state) =>
                                  setPerkValue(
                                    state,
                                    summary.card.id,
                                    status.benefit.id,
                                    typed,
                                    nowISO
                                  )
                                );
                              }}
                              accessibilityRole="button"
                            >
                              <Text style={styles.perkSaveText}>
                                {t("common.save")}
                              </Text>
                            </TouchableOpacity>
                          </View>
                          <Text style={styles.benefitHint}>
                            {t("debts.benefits.benefit.valueHint")}
                          </Text>
                        </View>
                      )}
                      </View>
                    );
                  })}
                </View>

                <Text style={styles.sourceNote}>
                  {summary.linked
                    ? t("debts.benefits.card.linked")
                    : t("debts.benefits.card.unlinked")}
                </Text>

                {cardInterest && summary.card.debtId && (
                  <View style={styles.interestSection}>
                    <CardInterestBlock
                      summary={cardInterest.summary}
                      minPayment={cardInterest.debt.minPayment}
                      now={now}
                      onSaveManual={(monthKey, amount) =>
                        saveInterest(cardInterest.debt.id, monthKey, amount)
                      }
                    />
                    {summary.fee > 0 && (
                      <Text
                        style={[
                          styles.netLine,
                          { color: cardNet >= 0 ? colors.success : colors.warning },
                        ]}
                      >
                        {t(
                          cardNet >= 0
                            ? "debts.benefits.interest.netAhead"
                            : "debts.benefits.interest.netBehind",
                          { amount: formatCurrency(Math.abs(cardNet)) }
                        )}
                      </Text>
                    )}
                  </View>
                )}
                {cardInterest && summary.card.debtId ? (
                  <CardOffersBlock
                    offers={view.state.offers?.[summary.card.debtId]}
                    balance={cardInterest.debt.balance}
                    linked={summary.linked}
                    now={now}
                    onSaveSpent={(amount) =>
                      saveBonusSpent(cardInterest.debt.id, amount)
                    }
                  />
                ) : null}
                {summary.card.debtId ? (
                  <CardStatementImport
                    debtId={summary.card.debtId}
                    state={view.state}
                    onApply={apply}
                  />
                ) : null}
                {summary.fee > 0 &&
                downgradeOptionsFor(summary.product.id).length > 0 ? (
                  <Text style={styles.historyNote}>
                    {t("debts.benefits.fee.downgrade", {
                      cards: downgradeOptionsFor(summary.product.id).join(", "),
                    })}
                  </Text>
                ) : null}
                {(summary.card.previous ?? []).map((previous) => (
                  <Text
                    key={`${previous.productName}:${previous.to}`}
                    style={styles.historyNote}
                  >
                    {t("debts.benefits.card.previous", {
                      card: previous.productName,
                      from: dateLabel(previous.from),
                      to: dateLabel(previous.to),
                      captured: formatCurrency(previous.captured),
                      fee: formatCurrency(previous.fee),
                    })}
                  </Text>
                ))}
                <TouchableOpacity
                  onPress={() => confirmRemove(summary)}
                  accessibilityRole="button"
                >
                  <Text style={styles.removeLink}>
                    {t("debts.benefits.card.remove")}
                  </Text>
                </TouchableOpacity>
                  </>
                )}
              </View>
            );
          })}

          {interestOnlyCards.map((debt) => {
            const entry = interestByDebt.get(debt.id);
            if (!entry) return null;
            return (
              <View key={debt.id} style={styles.card}>
                <TouchableOpacity
                  onPress={() => toggleCard(debt.id)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isCardOpen(debt.id) }}
                >
                  <Text style={styles.cardName}>{debt.name}</Text>
                  {!isCardOpen(debt.id) && (
                    <Text style={styles.muted}>
                      {t(`debts.benefits.interest.verdict.${entry.summary.verdict}`)}
                      {entry.summary.thisYear > 0
                        ? ` · ${t("debts.benefits.interest.tilePaying", {
                            amount: formatCurrency(entry.summary.thisYear),
                          })}`
                        : ""}
                    </Text>
                  )}
                  <Text style={styles.detailsToggle}>
                    {detailsLabel(isCardOpen(debt.id))}
                  </Text>
                </TouchableOpacity>
                {isCardOpen(debt.id) && (
                  <View style={styles.interestOnly}>
                    <CardInterestBlock
                      summary={entry.summary}
                      minPayment={debt.minPayment}
                      now={now}
                      onSaveManual={(monthKey, amount) =>
                        saveInterest(debt.id, monthKey, amount)
                      }
                    />
                    <CardOffersBlock
                      offers={view.state.offers?.[debt.id]}
                      balance={debt.balance}
                      linked={entry.summary.hasBank}
                      now={now}
                      onSaveSpent={(amount) => saveBonusSpent(debt.id, amount)}
                    />
                    <CardStatementImport
                      debtId={debt.id}
                      state={view.state}
                      onApply={apply}
                    />
                  </View>
                )}
              </View>
            );
          })}

          {closedCards.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.eyebrow}>{t("debts.benefits.closed.title")}</Text>
              <Text style={styles.muted}>{t("debts.benefits.closed.hint")}</Text>
              {closedCards.map((closed) => (
                <View key={closed.debtId} style={styles.closedRow}>
                  <View style={styles.closedText}>
                    <Text style={styles.closedName}>
                      {closed.productName && closed.productName !== closed.name
                        ? `${closed.name} · ${closed.productName}`
                        : closed.name}
                    </Text>
                    <Text style={styles.muted}>
                      {t("debts.benefits.closed.line", {
                        date: dateLabel(closed.closedAt),
                        captured: formatCurrency(closed.captured),
                        interest: formatCurrency(closed.interest),
                      })}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => confirmDeleteClosed(closed.debtId, closed.name)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.closedDelete}>
                      {t("debts.benefits.closed.delete")}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.muted}>{t("debts.benefits.addHint")}</Text>

          <Text style={styles.footer}>
            {t("debts.benefits.footer", { date: asOf })}
          </Text>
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
    headerTextBlock: {
      flex: 1,
      marginRight: 12,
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
    dueBanner: {
      backgroundColor: `${colors.warning}18`,
      borderWidth: 1,
      borderColor: colors.warning,
      borderRadius: 16,
      paddingVertical: 12,
      paddingHorizontal: 16,
      marginBottom: 14,
      gap: 4,
    },
    dueTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
    dueLine: { fontSize: 13, lineHeight: 19, color: colors.textDim },
    hero: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: 20,
      padding: 20,
      marginBottom: 14,
      gap: 4,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 1.2,
      color: colors.textMuted,
      textTransform: "uppercase",
    },
    heroNumber: {
      fontSize: 40,
      fontWeight: "800",
      letterSpacing: -1,
      color: colors.text,
    },
    heroBar: { marginTop: 12, gap: 6 },
    statRow: {
      flexDirection: "row",
      marginTop: 14,
      paddingTop: 12,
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
    cardHead: { flexDirection: "row", alignItems: "center", gap: 12 },
    cardHeadText: { flex: 1, gap: 4 },
    badge: {
      alignSelf: "flex-start",
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 3,
      backgroundColor: `${colors.success}20`,
    },
    badgeText: { fontSize: 11, fontWeight: "700", color: colors.success },
    interestSection: {
      marginTop: 14,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
      gap: 10,
    },
    interestOnly: { marginTop: 10 },
    historyNote: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      marginTop: 10,
    },
    closedRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingTop: 10,
      marginTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
    },
    closedText: { flex: 1, gap: 2 },
    closedName: { fontSize: 14, fontWeight: "600", color: colors.text },
    closedDelete: { fontSize: 13, fontWeight: "600", color: colors.danger },
    netLine: { fontSize: 13, fontWeight: "700" },
    detailsToggle: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.accent,
      paddingTop: 10,
    },
    perkLink: { paddingLeft: 36, paddingBottom: 8 },
    perkEdit: { paddingLeft: 36, paddingBottom: 12, gap: 6 },
    perkEditRow: { flexDirection: "row", gap: 8 },
    perkInput: {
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
    perkSave: {
      borderRadius: 10,
      paddingHorizontal: 18,
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    perkSaveOff: { opacity: 0.4 },
    perkSaveText: { fontSize: 14, fontWeight: "700", color: colors.bg },
    verdictBody: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textDim,
      marginTop: 10,
    },
    heroVerdict: { fontSize: 14, fontWeight: "700", marginBottom: 2 },
    ringValue: { fontSize: 14, fontWeight: "800", color: colors.text },
    ringLabel: { fontSize: 8, fontWeight: "600", color: colors.textMuted },
    benefitBar: { marginTop: 6 },
    cardTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 8,
    },
    cardName: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.text,
    },
    muted: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
    },
    insightRow: {
      flexDirection: "row",
      gap: 10,
      paddingVertical: 10,
    },
    insightIcon: {
      fontSize: 16,
      lineHeight: 20,
    },
    insightText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.text,
    },
    rowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
    },
    meta: {
      fontSize: 12,
      color: colors.textMuted,
    },
    metaWarn: {
      color: colors.warning,
    },
    link: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.accent,
      paddingVertical: 10,
    },
    monthBlock: {
      marginBottom: 6,
    },
    monthGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
    },
    monthChip: {
      minWidth: 52,
      alignItems: "center",
      paddingVertical: 7,
      paddingHorizontal: 10,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    monthChipOn: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    monthChipText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textDim,
    },
    monthChipTextOn: {
      color: colors.accentButtonText,
    },
    benefitList: {
      marginTop: 2,
    },
    benefitRow: {
      flexDirection: "row",
      gap: 12,
      paddingVertical: 12,
    },
    check: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
    },
    checkOn: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    checkMark: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.accentButtonText,
    },
    benefitText: {
      flex: 1,
    },
    benefitTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 10,
    },
    benefitName: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
    },
    benefitNameDone: {
      color: colors.textMuted,
    },
    benefitAmount: {
      fontSize: 13,
      color: colors.textMuted,
    },
    benefitLine: {
      fontSize: 13,
      color: colors.textDim,
      marginTop: 2,
    },
    benefitHint: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      marginTop: 2,
    },
    sourceNote: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      marginTop: 6,
    },
    removeLink: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textDim,
      paddingTop: 12,
    },
    footer: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      paddingHorizontal: 4,
      marginTop: 4,
    },
  });

export default CardBenefitsModal;
