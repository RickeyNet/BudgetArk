/**
 * BudgetArk - DebtCard Component
 * File: src/components/DebtCard.tsx
 *
 * Displays a single debt entry as an interactive card.
 * Shows: name, remaining balance, paid amount, APR, progress ring,
 * payoff timeline, and action buttons (make payment / delete).
 *
 * Features:
 * - Animated progress ring color-coded by payoff percentage
 * - Inline payment input (collapsible)
 * - Status badges (Almost there / Making progress / Keep going)
 * - Estimated months to payoff
 * - Dynamic theming support
 *
 * Performance: Uses React.memo to prevent unnecessary re-renders
 * when sibling debt cards update.
 */

import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { useTranslation } from "react-i18next";
import AnimatedBar from "./AnimatedBar";
import { Debt } from "../types";
import {
  calcMonthsToPayoff,
  calcMonthsUntilDate,
  calcPaymentForGoalDate,
  parseGoalDateLocal,
} from "../utils/calculations";
import { keepAliveStatus, parseKeepAliveDate } from "../utils/cardKeepAlive";
import { debtTypeOf, isCreditCardDebt } from "../utils/debtType";
import { parseMoneyInput } from "../utils/parseMoneyInput";
import ProgressRing from "./ProgressRing";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import { useValueChanged } from "../hooks/useValueChanged";

/* ─── Props Interface ─── */
interface DebtCardProps {
  /** The debt data to display */
  debt: Debt;

  /** Callback when user submits a payment - receives (debtId, amount) */
  /**
   * May return a promise: the card waits for it and keeps the typed amount
   * on screen (with an error line) if the write rejects.
   */
  onPayment: (debtId: string, amount: number) => void | Promise<unknown>;

  /** Callback when user deletes this debt - receives debtId */
  onDelete: (debtId: string) => void;

  /** Callback when user wants to edit this debt */
  onEdit: (debt: Debt) => void;

  /** "I used it" on the keep-alive tracker - stamps the card's last use */
  onKeepAliveUse?: (debtId: string) => void;

  /**
   * Set when a connected bank account is linked to this card
   * (ExternalAccountLink.debtId on this device), whether or not it mirrors
   * the balance. `mirrorsBalance` true: shows where the balance comes from
   * and when the bank last reported it; false: says the card is linked but
   * the balance is typed by hand. Either way keep-alive stamping runs
   * through the link. Per-device: a partner sees the balance move but not
   * this line.
   */
  bankLink?: { accountName: string; asOf?: string; mirrorsBalance: boolean } | null;

  /**
   * Card benefits for this card, when its type is set: the card's product
   * name and how much of the credits usable right now have been used.
   * Drawn as one quiet line with a hairline bar; tapping it opens the
   * benefits dashboard. Per-device, like bankLink.
   */
  benefits?: {
    cardName: string;
    /** "Paying off" / "Not paying off yet"…, already translated. */
    verdictLabel: string;
    verdictTone: "good" | "bad" | "neutral";
    remaining: number;
    percent: number;
    onPress: () => void;
  } | null;

  /**
   * One quiet line about interest for a card with no benefits set
   * ("$84 interest this year"), already translated. Tapping it opens Card
   * insights. Null when there is nothing worth saying.
   */
  interestLine?: { text: string; warn: boolean; onPress: () => void } | null;
  /** A dated offer worth a glance: 0% rate ending, or a bonus deadline. */
  offerLine?: { text: string; warn: boolean; onPress: () => void } | null;

  /**
   * Fired when the inline pay input gains focus so the parent list can
   * scroll this card above the keyboard. Needed on Android, where nothing
   * auto-scrolls a FlatList to a focused input (iOS is covered by the
   * list's automaticallyAdjustKeyboardInsets).
   */
  onPayInputFocus?: (debtId: string) => void;

  /** Whether this is the priority debt to pay off first (expanded by default) */
  isFocusDebt?: boolean;

  /**
   * Set (and bumped on every repeat request) when the screen wants this
   * card open on its payment input - the due banner's tap target. Undefined
   * for every other card.
   */
  payRequestNonce?: number;
}

/* ─── Component ─── */
const DebtCard: React.FC<DebtCardProps> = ({ debt, onPayment, onDelete, onEdit, onKeepAliveUse, onPayInputFocus, bankLink = null, benefits = null, interestLine = null, offerLine = null, isFocusDebt = false, payRequestNonce }) => {
  /** Get current theme colors */
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  /** Memoized styles - only recreate when colors change */
  const styles = React.useMemo(() => makeStyles(colors), [colors]);

  /** Local state for collapsed/expanded and payment input */
  // A card that mounts with a pay request pending (it was virtualized out
  // when the banner was tapped) starts open - useValueChanged below only
  // sees changes after mount.
  const [expanded, setExpanded] = useState(isFocusDebt || payRequestNonce !== undefined);
  const [showPayInput, setShowPayInput] = useState(payRequestNonce !== undefined);
  const [payAmount, setPayAmount] = useState("");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState(false);

  // Keep expanded state in sync with focus changes - when the avalanche/snowball
  // strategy switches the focus debt, the previously-focused card should
  // collapse and the newly-focused card should open. Render-time adjustment
  // (see useValueChanged) so the collapse/expand lands without a cascading
  // re-render.
  if (useValueChanged(isFocusDebt)) {
    setExpanded(isFocusDebt);
  }
  // After the focus sync so a pay request wins when both change at once.
  if (useValueChanged(payRequestNonce) && payRequestNonce !== undefined) {
    setExpanded(true);
    setShowPayInput(true);
  }

  /** Derived calculations */
  const percentPaid = debt.originalBalance > 0
    ? ((debt.originalBalance - debt.balance) / debt.originalBalance) * 100
    : 0;

  const monthsLeft = calcMonthsToPayoff(
    debt.balance,
    debt.rate,
    debt.minPayment
  );

  /**
   * Keep-alive standing. Only rendered for credit cards with the
   * watch enabled; null otherwise (keepAliveStatus already checks the
   * toggle + anchor, the class check mirrors the banner/planner gate).
   */
  const keepAlive = React.useMemo(
    () =>
      isCreditCardDebt(debt) ? keepAliveStatus(debt) : null,
    [debt]
  );

  const keepAliveColor =
    keepAlive?.status === "ok"
      ? colors.success
      : keepAlive?.status === "upcoming"
        ? colors.accent
        : colors.warning || colors.accent;

  const keepAliveLine = React.useMemo((): string => {
    if (!keepAlive) return "";
    const when = keepAlive.deadline.toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
    });
    if (keepAlive.status === "ok") return t("debts.card.card.keepAlive.active", { date: when });
    if (keepAlive.status === "overdue") {
      return t("debts.card.card.keepAlive.overdue", { date: when });
    }
    const days =
      keepAlive.daysUntil === 0
        ? t("debts.card.card.keepAlive.today")
        : keepAlive.daysUntil === 1
          ? t("debts.card.card.keepAlive.tomorrow")
          : t("debts.card.card.keepAlive.days", { count: keepAlive.daysUntil });
    return t("debts.card.card.keepAlive.useBy", { date: when, when: days });
  }, [keepAlive, locale, t]);

  /**
   * Second keep-alive line: when the card was last used and how that date
   * gets updated (a linked bank account stamps it; otherwise "I used it").
   */
  const keepAliveDetailLine = React.useMemo((): string => {
    if (!keepAlive || !debt.keepAliveLastUsedAt) return "";
    const lastUsed = parseKeepAliveDate(debt.keepAliveLastUsedAt);
    const parts: string[] = [];
    if (lastUsed) {
      parts.push(
        t("debts.card.card.keepAlive.lastUsed", {
          date: lastUsed.toLocaleDateString(locale, { month: "short", day: "numeric" }),
        })
      );
    }
    parts.push(
      bankLink
        ? t("debts.card.card.keepAlive.trackedByBank", { account: bankLink.accountName })
        : t("debts.card.card.keepAlive.trackedManually")
    );
    return parts.join(" · ");
  }, [keepAlive, debt.keepAliveLastUsedAt, bankLink, locale, t]);

  /** Screen-reader text for the collapsed header's keep-alive dot. */
  const keepAliveA11y = React.useMemo((): string => {
    if (!keepAlive) return "";
    const date = keepAlive.deadline.toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
    });
    return t(`debts.card.card.keepAlive.a11y.${keepAlive.status}`, { date });
  }, [keepAlive, locale, t]);

  /** Goal date calculations */
  /**
   * "Balance from <bank account> · as of <date>" when the link mirrors the
   * balance, "Linked to <bank account> · balance not mirrored" otherwise -
   * see the bankLink prop.
   */
  const bankSyncLine = React.useMemo((): string => {
    if (!bankLink) return "";
    if (!bankLink.mirrorsBalance) {
      return t("debts.card.card.bankLinkedNoMirror", { account: bankLink.accountName });
    }
    const asOf = bankLink.asOf ? new Date(bankLink.asOf) : null;
    return asOf && !Number.isNaN(asOf.getTime())
      ? t("debts.card.card.bankSyncAsOf", {
          account: bankLink.accountName,
          date: asOf.toLocaleDateString(locale, { month: "short", day: "numeric" }),
        })
      : t("debts.card.card.bankSync", { account: bankLink.accountName });
  }, [bankLink, locale, t]);

  const goalInfo = React.useMemo(() => {
    if (!debt.goalDate || debt.balance <= 0) return null;
    const monthsUntilGoal = calcMonthsUntilDate(debt.goalDate);
    if (monthsUntilGoal <= 0) return { expired: true, monthsUntilGoal: 0, requiredPayment: 0 };
    const requiredPayment = calcPaymentForGoalDate(debt.balance, debt.rate, monthsUntilGoal);
    const onTrack = monthsLeft <= monthsUntilGoal;
    return { expired: false, monthsUntilGoal, requiredPayment, onTrack };
  }, [debt.goalDate, debt.balance, debt.rate, monthsLeft]);

  /** Color coding based on progress */
  const ringColor =
    percentPaid >= 75
      ? colors.success
      : percentPaid >= 40
      ? colors.warning || colors.accent
      : colors.accent;

  const statusBg =
    percentPaid >= 75
      ? colors.successDim
      : percentPaid >= 40
      ? (colors.warningDim || `${colors.accent}20`)
      : `${colors.accent}20`;

  const statusText =
    percentPaid >= 75
      ? t("debts.card.card.status.almost")
      : percentPaid >= 40
      ? t("debts.card.card.status.progress")
      : t("debts.card.card.status.keepGoing");

  // Owner / type labels are keyed by the DebtOwner / DebtType ids
  // (see locales/en/debtsCard.ts); an unknown id falls back to the default.
  const ownerLabel = t(`debts.form.owner.options.${debt.owner ?? "mine"}`);
  const debtClassLabel = t(
    `debts.form.type.options.${debt.debtClass ? debtTypeOf(debt) : "personal_credit"}`
  );
  const usesInferredType = debt.debtClassSource !== "manual";

  /**
   * Handles payment submission.
   * Validates the amount is positive and doesn't exceed the balance.
   * Uses useCallback to prevent child re-renders.
   *
   * The input is cleared only AFTER the write resolves: clearing first made
   * a failed save look exactly like a recorded payment.
   */
  const handlePayment = useCallback(async () => {
    if (paying) return;
    const raw = parseMoneyInput(payAmount) ?? NaN;
    if (!Number.isFinite(raw) || raw <= 0 || debt.balance <= 0) return;
    // Clamp to balance so display-rounding ($0.09 shown for a 0.0899... balance)
    // and small overpayments still zero the debt instead of silently failing.
    const amount = Math.min(raw, debt.balance);
    setPaying(true);
    setPayError(false);
    try {
      await onPayment(debt.id, amount);
      setPayAmount("");
      setShowPayInput(false);
    } catch {
      setPayError(true);
    } finally {
      setPaying(false);
    }
  }, [paying, payAmount, debt.id, debt.balance, onPayment]);

  /* ── Collapsed compact view ── */
  if (!expanded) {
    return (
      <TouchableOpacity
        style={styles.collapsedCard}
        onPress={() => setExpanded(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={
          keepAlive
            ? `${debt.name}, ${t("debts.card.card.collapsedDetail", {
                balance: formatCurrency(debt.balance),
                rate: debt.rate,
              })}, ${keepAliveA11y}, ${Math.round(percentPaid)}%`
            : undefined
        }
      >
        <View style={styles.collapsedLeft}>
          <Text style={styles.collapsedName} numberOfLines={1}>{debt.name}</Text>
          <Text style={styles.collapsedDetail}>
            {t("debts.card.card.collapsedDetail", {
              balance: formatCurrency(debt.balance),
              rate: debt.rate,
            })}
          </Text>
        </View>
        <View style={styles.collapsedRight}>
          {/* Shown for every status once the watch is on (success color
              when on track), so a watched card is recognizable collapsed. */}
          {keepAlive && (
            <View
              style={[styles.keepAliveDot, { backgroundColor: keepAliveColor }]}
              accessible
              accessibilityLabel={keepAliveA11y}
            />
          )}
          <Text style={[styles.collapsedPercent, { color: ringColor }]}>
            {Math.round(percentPaid)}%
          </Text>
          <Text style={styles.collapsedChevron}>▼</Text>
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={1}
      onPress={() => setExpanded(false)}
    >
      {/* ── Header: Name + Status Badge + Progress Ring ── */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.nameRow}>
            <Text style={styles.debtName}>{debt.name}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
              <Text style={[styles.statusText, { color: ringColor }]}>
                {statusText}
              </Text>
            </View>
          </View>
          <Text style={styles.rateText}>
            {t("debts.card.card.rateLine", {
              rate: debt.rate,
              minimum: formatCurrency(debt.minPayment),
            })}
          </Text>
          <View style={styles.metaRow}>
            <Text style={styles.ownerText}>
              {t("debts.card.card.meta", { owner: ownerLabel, type: debtClassLabel })}
            </Text>
            {usesInferredType && (
              <View style={[styles.inferredBadge, { backgroundColor: colors.warningDim || `${colors.warning || colors.accent}20` }]}>
                <Text style={[styles.inferredBadgeText, { color: colors.warning || colors.accent }]}>{t("debts.card.card.reviewType")}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Progress Ring with percent label */}
        <View style={styles.ringContainer}>
          <ProgressRing percent={percentPaid} color={ringColor} />
          <Text style={[styles.ringLabel, { color: ringColor }]}>
            {Math.round(percentPaid)}%
          </Text>
        </View>
      </View>

      {/* ── Balance Row: Remaining vs Paid ── */}
      <View style={styles.balanceRow}>
        <View>
          <Text style={styles.balanceLabel}>{t("debts.card.card.remaining")}</Text>
          <Text style={styles.balanceAmount}>
            {formatCurrency(debt.balance)}
          </Text>
        </View>
        <View style={styles.balanceRight}>
          <Text style={styles.balanceLabel}>{t("debts.card.card.paidOff")}</Text>
          <Text style={[styles.balanceAmount, { color: colors.success }]}>
            {formatCurrency(debt.originalBalance - debt.balance)}
          </Text>
        </View>
      </View>

      {/* ── Progress Bar ── */}
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${percentPaid}%`,
              backgroundColor: ringColor,
            },
          ]}
        />
      </View>

      {/* ── Card type + unused credits (card benefits) ── */}
      {benefits ? (
        <TouchableOpacity
          style={styles.benefitsStrip}
          onPress={benefits.onPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t("debts.benefits.tile.openA11y")}
        >
          <View style={styles.benefitsStripRow}>
            <View
              style={[
                styles.benefitsDot,
                {
                  backgroundColor:
                    benefits.verdictTone === "good"
                      ? colors.success
                      : benefits.verdictTone === "bad"
                        ? colors.warning
                        : colors.textMuted,
                },
              ]}
            />
            <Text style={styles.benefitsStripName} numberOfLines={1}>
              {benefits.cardName} · {benefits.verdictLabel}
            </Text>
            <Text
              style={[
                styles.benefitsStripValue,
                benefits.remaining > 0 && { color: colors.accent },
              ]}
            >
              {benefits.remaining > 0
                ? t("debts.benefits.dash.tileLeft", {
                    amount: formatCurrency(benefits.remaining),
                  })
                : t("debts.benefits.dash.tileDone")}
            </Text>
          </View>
          <AnimatedBar
            percent={benefits.percent}
            color={benefits.remaining > 0 ? colors.accent : colors.success}
            trackColor={colors.cardBorder}
            height={3}
          />
        </TouchableOpacity>
      ) : null}

      {!benefits && interestLine ? (
        <TouchableOpacity
          style={styles.benefitsStrip}
          onPress={interestLine.onPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t("debts.benefits.tile.openA11y")}
        >
          <View style={styles.benefitsStripRow}>
            <View
              style={[
                styles.benefitsDot,
                {
                  backgroundColor: interestLine.warn
                    ? colors.warning
                    : colors.textMuted,
                },
              ]}
            />
            <Text style={styles.benefitsStripName} numberOfLines={1}>
              {interestLine.text}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}

      {offerLine ? (
        <TouchableOpacity
          style={styles.benefitsStrip}
          onPress={offerLine.onPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t("debts.benefits.tile.openA11y")}
        >
          <View style={styles.benefitsStripRow}>
            <View
              style={[
                styles.benefitsDot,
                {
                  backgroundColor: offerLine.warn ? colors.warning : colors.accent,
                },
              ]}
            />
            <Text style={styles.benefitsStripName} numberOfLines={1}>
              {offerLine.text}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}

      {/* ── Bank-mirrored balance source ── */}
      {bankSyncLine ? (
        <Text style={styles.bankSyncText} numberOfLines={2}>
          🏦 {bankSyncLine}
        </Text>
      ) : null}

      {/* ── Goal Date Info ── */}
      {goalInfo && (
        <View style={[styles.goalRow, { backgroundColor: goalInfo.expired ? colors.dangerDim : goalInfo.onTrack ? colors.successDim : `${colors.accent}20` }]}>
          {goalInfo.expired ? (
            <Text style={[styles.goalText, { color: colors.danger }]}>
              {t("debts.card.card.goal.passed")}
            </Text>
          ) : (
            <>
              <Text style={[styles.goalText, { color: goalInfo.onTrack ? colors.success : colors.accent }]}>
                {t("debts.card.card.goal.line", {
                  date: parseGoalDateLocal(debt.goalDate!).toLocaleDateString(locale),
                  monthsLeft: t("debts.card.card.goal.monthsLeft", { count: goalInfo.monthsUntilGoal }),
                })}
              </Text>
              {isFinite(goalInfo.requiredPayment) && (
                <Text style={[styles.goalText, { color: goalInfo.onTrack ? colors.success : colors.accent }]}>
                  {goalInfo.onTrack
                    ? t("debts.card.card.goal.onTrack")
                    : t("debts.card.card.goal.need", { amount: formatCurrency(goalInfo.requiredPayment) })}
                </Text>
              )}
            </>
          )}
        </View>
      )}

      {/* ── Keep-Alive Row ── */}
      {keepAlive && (
        <View style={[styles.keepAliveRow, { backgroundColor: `${keepAliveColor}15` }]}>
          <View style={styles.keepAliveTextCol}>
            <Text
              style={[styles.keepAliveText, { color: keepAliveColor }]}
              numberOfLines={2}
            >
              {keepAliveLine}
            </Text>
            {keepAliveDetailLine ? (
              <Text style={styles.keepAliveDetailText} numberOfLines={2}>
                {keepAliveDetailLine}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity
            style={[styles.keepAliveButton, { backgroundColor: `${keepAliveColor}25` }]}
            onPress={() => onKeepAliveUse?.(debt.id)}
          >
            <Text style={[styles.keepAliveButtonText, { color: keepAliveColor }]}>
              {t("debts.card.card.keepAlive.usedIt")}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── Footer: Timeline + Action Buttons ── */}
      <View style={styles.footerRow}>
        <Text style={styles.timelineText}>
          {monthsLeft === Infinity
            ? t("debts.card.card.timeline.adjust")
            : t("debts.card.card.timeline.months", { count: monthsLeft })}
        </Text>

        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={[styles.payButton, { backgroundColor: colors.accent }]}
            onPress={() => setShowPayInput(!showPayInput)}
          >
            <Text style={[styles.payButtonText, { color: colors.accentButtonText }]}>
              {t("debts.card.card.pay")}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.editButton, { backgroundColor: `${colors.accent}20` }]}
            onPress={() => onEdit(debt)}
          >
            <Text style={[styles.editButtonText, { color: colors.accent }]}>
              {t("common.edit")}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.deleteButton, { backgroundColor: colors.dangerDim || '#ff525220' /* eslint-disable-line budgetark/no-hex-color -- legacy fallback */ }]}
            onPress={() => onDelete(debt.id)}
            accessibilityRole="button"
            accessibilityLabel={t("debts.card.card.deleteA11y", { name: debt.name })}
          >
            <Text style={[styles.deleteButtonText, { color: colors.danger || '#ff5252' /* eslint-disable-line budgetark/no-hex-color -- legacy fallback */ }]}>
              ✕
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Collapsible Payment Input ── */}
      {showPayInput && (
        <View style={styles.payInputRow}>
          <TextInput
            style={[
              styles.payInput,
              {
                backgroundColor: colors.bg,
                borderColor: colors.cardBorder,
                color: colors.text,
              },
            ]}
            placeholder={t("debts.card.card.paymentPlaceholder")}
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            value={payAmount}
            onChangeText={(text) => {
              setPayAmount(text);
              setPayError(false);
            }}
            editable={!paying}
            onFocus={() => onPayInputFocus?.(debt.id)}
          />
          <TouchableOpacity
            style={[
              styles.confirmPayButton,
              { backgroundColor: colors.success, opacity: paying ? 0.5 : 1 },
            ]}
            onPress={() => void handlePayment()}
            disabled={paying}
            accessibilityRole="button"
            accessibilityLabel={t("debts.card.card.confirmPaymentA11y")}
          >
            <Text style={[styles.confirmPayText, { color: colors.successButtonText }]}>
              ✓
            </Text>
          </TouchableOpacity>
        </View>
      )}
      {showPayInput && payError && (
        <Text style={styles.payErrorText} accessibilityRole="alert">
          {t("debts.card.card.paymentFailed")}
        </Text>
      )}
    </TouchableOpacity>
  );
};

/**
 * Style factory function - creates styles based on current theme
 * Memoized at call site to prevent unnecessary recreation
 */
const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      padding: 20,
      marginBottom: 12,
    },
    collapsedCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      marginBottom: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    collapsedLeft: {
      flex: 1,
      marginRight: 12,
    },
    collapsedName: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
    },
    collapsedDetail: {
      fontSize: 12,
      color: colors.textDim,
      marginTop: 2,
    },
    collapsedRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    collapsedPercent: {
      fontSize: 14,
      fontWeight: "700",
      fontVariant: ["tabular-nums"] as any,
    },
    collapsedChevron: {
      fontSize: 10,
      color: colors.textMuted,
    },

    /* Header */
    headerRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 16,
    },
    headerLeft: {
      flex: 1,
      marginRight: 12,
    },
    nameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 4,
    },
    debtName: {
      fontSize: 18,
      fontWeight: "700",
      color: colors.text,
    },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 20,
    },
    statusText: {
      fontSize: 11,
      fontWeight: "600",
    },
    rateText: {
      fontSize: 13,
      color: colors.textDim,
    },
    ownerText: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 2,
      flexWrap: "wrap",
    },
    inferredBadge: {
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    inferredBadgeText: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.2,
    },

    /* Progress Ring */
    ringContainer: {
      width: 64,
      height: 64,
      justifyContent: "center",
      alignItems: "center",
    },
    ringLabel: {
      position: "absolute",
      fontSize: 13,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },

    /* Balance Row */
    balanceRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 16,
    },
    balanceRight: {
      alignItems: "flex-end",
    },
    balanceLabel: {
      fontSize: 11,
      color: colors.textMuted,
      letterSpacing: 1,
      marginBottom: 2,
    },
    balanceAmount: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },

    /* Progress Bar */
    progressTrack: {
      height: 6,
      backgroundColor: colors.cardBorder,
      borderRadius: 3,
      marginTop: 12,
      overflow: "hidden",
    },
    progressFill: {
      height: "100%",
      borderRadius: 3,
    },

    /* Keep-alive */
    benefitsStrip: {
      marginTop: 10,
      gap: 5,
    },
    benefitsStripRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 6,
    },
    benefitsDot: { width: 6, height: 6, borderRadius: 3 },
    benefitsStripName: {
      flex: 1,
      fontSize: 11,
      fontWeight: "600",
      letterSpacing: 0.3,
      color: colors.textMuted,
    },
    benefitsStripValue: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textMuted,
    },
    bankSyncText: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 8,
    },
    keepAliveDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    keepAliveRow: {
      borderRadius: 10,
      padding: 10,
      marginTop: 12,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
    },
    keepAliveTextCol: {
      flex: 1,
    },
    keepAliveText: {
      fontSize: 12,
      fontWeight: "600",
    },
    keepAliveDetailText: {
      fontSize: 11,
      color: colors.textDim,
      marginTop: 2,
    },
    keepAliveButton: {
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    keepAliveButtonText: {
      fontSize: 12,
      fontWeight: "700",
    },

    /* Goal */
    goalRow: {
      borderRadius: 10,
      padding: 10,
      marginTop: 12,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    goalText: {
      fontSize: 12,
      fontWeight: "600",
    },

    /* Footer */
    // Wraps: a long timeline line ("~24 Monate bis zur Tilgung") plus three
    // buttons does not fit a 360dp card in German or Russian. The buttons
    // drop to their own line, still right-aligned, instead of clipping.
    footerRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
      marginTop: 12,
    },
    timelineText: {
      flexShrink: 1,
      fontSize: 12,
      color: colors.textDim,
    },
    actionButtons: {
      flexDirection: "row",
      gap: 8,
      marginLeft: "auto",
    },
    payButton: {
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    payButtonText: {
      fontSize: 12,
      fontWeight: "600",
    },
    editButton: {
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    editButtonText: {
      fontSize: 12,
      fontWeight: "600",
    },
    deleteButton: {
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    deleteButtonText: {
      fontSize: 12,
    },

    /* Payment Input */
    payInputRow: {
      flexDirection: "row",
      gap: 8,
      marginTop: 12,
    },
    payInput: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      fontSize: 14,
      fontVariant: ["tabular-nums"],
    },
    confirmPayButton: {
      borderRadius: 8,
      paddingHorizontal: 16,
      justifyContent: "center",
    },
    confirmPayText: {
      fontWeight: "700",
      fontSize: 14,
    },
    payErrorText: {
      marginTop: 8,
      fontSize: 13,
      color: colors.danger,
    },
  });

export default React.memo(DebtCard);
