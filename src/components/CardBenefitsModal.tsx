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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  LayoutAnimation,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { ExternalAccountLink } from "../types";
import AnimatedBar from "./AnimatedBar";
import FadeSlide from "./FadeSlide";
import { triggerHaptic } from "../utils/haptics";
import { getLinks } from "../storage/externalAccountLinksStorage";
import {
  CARD_BENEFITS_CATALOG_AS_OF,
  CARD_PRODUCTS,
  type CardProductDef,
} from "../data/cardBenefitsCatalog";
import {
  addTrackedCard,
  removeTrackedCard,
  setCardAnniversaryMonth,
  toggleManualUsage,
  type BenefitStatus,
  type CardBenefitsSummary,
  type CardInsight,
} from "../utils/cardBenefits";
import type { CardBenefitsView } from "../hooks/useCardBenefits";

interface CardBenefitsModalProps {
  visible: boolean;
  onClose: () => void;
  view: CardBenefitsView;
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

const CardBenefitsModal: React.FC<CardBenefitsModalProps> = ({
  visible,
  onClose,
  view,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insightText = useCardInsightText();

  const [links, setLinks] = useState<ExternalAccountLink[]>([]);
  /** Card whose renewal-month picker is open. */
  const [monthPickerFor, setMonthPickerFor] = useState<string | null>(null);
  /** Product picked in "Add a card", waiting for its account. */
  const [pendingProduct, setPendingProduct] = useState<CardProductDef | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    getLinks()
      .then((stored) => {
        if (!cancelled) setLinks(stored);
      })
      .catch(() => {
        // Only used to offer accounts when adding a card.
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const { summaries, insights, apply } = view;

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

  const trackedProductIds = useMemo(
    () => new Set(summaries.map((s) => s.product.id)),
    [summaries]
  );
  const addable = CARD_PRODUCTS.filter((p) => !trackedProductIds.has(p.id));
  const freeAccounts = useMemo(() => {
    const used = new Set(
      summaries.map((s) => s.card.accountKey).filter(Boolean)
    );
    return links
      .map((link) => ({
        key: `${link.connectionId}:${link.externalAccountId}`,
        name: link.externalName,
      }))
      .filter((account) => !used.has(account.key));
  }, [links, summaries]);

  const addCard = (product: CardProductDef, account?: { key: string; name: string }) => {
    void triggerHaptic("success");
    ease();
    setPendingProduct(null);
    const nowISO = new Date().toISOString();
    run((state) =>
      addTrackedCard(state, {
        id: `manual:${Date.now().toString(36)}`,
        productId: product.id,
        accountKey: account?.key,
        label: account?.name,
        nowISO,
      })
    );
  };

  const pickProduct = (product: CardProductDef) => {
    if (freeAccounts.length === 0) {
      addCard(product);
      return;
    }
    void triggerHaptic("selection");
    ease();
    setPendingProduct(product);
  };

  const confirmRemove = (summary: CardBenefitsSummary) => {
    Alert.alert(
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
            const covered = summary.fee > 0 && summary.captured >= summary.fee;
            const pickerOpen = monthPickerFor === summary.card.id;
            return (
              <View key={summary.card.id} style={styles.card}>
                <Text style={styles.cardName}>{summary.product.name}</Text>
                <Text style={styles.muted}>
                  {summary.card.label
                    ? `${summary.product.issuer} · ${summary.card.label}`
                    : summary.product.issuer}
                </Text>

                <Text style={styles.earned}>
                  {summary.fee > 0
                    ? t("debts.benefits.card.earned", {
                        captured: formatCurrency(summary.captured),
                        fee: formatCurrency(summary.fee),
                      })
                    : t("debts.benefits.card.earnedNoFee", {
                        captured: formatCurrency(summary.captured),
                      })}
                </Text>
                <AnimatedBar
                  percent={percent}
                  color={covered ? colors.success : colors.accent}
                  trackColor={colors.cardBorder}
                  height={8}
                />
                <View style={styles.metaRow}>
                  <Text style={styles.meta}>
                    {t("debts.benefits.card.offer", {
                      available: formatCurrency(summary.available),
                    })}
                  </Text>
                  {summary.missed > 0 && (
                    <Text style={[styles.meta, styles.metaWarn]}>
                      {t("debts.benefits.card.missed", {
                        amount: formatCurrency(summary.missed),
                      })}
                    </Text>
                  )}
                </View>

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
                    return (
                      <TouchableOpacity
                        key={status.benefit.id}
                        style={[styles.benefitRow, styles.rowDivider]}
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
                          {hint && <Text style={styles.benefitHint}>{hint}</Text>}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.sourceNote}>
                  {summary.linked
                    ? t("debts.benefits.card.linked")
                    : t("debts.benefits.card.unlinked")}
                </Text>
                <TouchableOpacity
                  onPress={() => confirmRemove(summary)}
                  accessibilityRole="button"
                >
                  <Text style={styles.removeLink}>
                    {t("debts.benefits.card.remove")}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })}

          {(addable.length > 0 || pendingProduct) && (
            <View style={styles.card}>
              <FadeSlide
                transitionKey={pendingProduct ? pendingProduct.id : "products"}
                direction={pendingProduct ? "forward" : "back"}
              >
                {pendingProduct ? (
                  <>
                    <Text style={styles.cardTitle}>
                      {t("debts.benefits.add.whichAccount", {
                        card: pendingProduct.name,
                      })}
                    </Text>
                    {freeAccounts.map((account, index) => (
                      <TouchableOpacity
                        key={account.key}
                        style={[styles.addRow, index > 0 && styles.rowDivider]}
                        onPress={() => addCard(pendingProduct, account)}
                        accessibilityRole="button"
                      >
                        <Text style={styles.addName}>{account.name}</Text>
                        <Text style={styles.chevron}>›</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      style={[styles.addRow, styles.rowDivider]}
                      onPress={() => addCard(pendingProduct)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.addName}>
                        {t("debts.benefits.add.noAccount")}
                      </Text>
                      <Text style={styles.chevron}>›</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        ease();
                        setPendingProduct(null);
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={styles.link}>{t("common.cancel")}</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Text style={styles.cardTitle}>
                      {t("debts.benefits.add.title")}
                    </Text>
                    <Text style={styles.muted}>{t("debts.benefits.add.hint")}</Text>
                    {addable.map((product) => (
                      <TouchableOpacity
                        key={product.id}
                        style={[styles.addRow, styles.rowDivider]}
                        onPress={() => pickProduct(product)}
                        accessibilityRole="button"
                      >
                        <View style={styles.benefitText}>
                          <Text style={styles.addName}>{product.name}</Text>
                          <Text style={styles.muted}>
                            {product.issuer} ·{" "}
                            {t("debts.benefits.add.fee", {
                              fee: formatCurrency(product.annualFee),
                            })}
                          </Text>
                        </View>
                        <Text style={styles.plus}>＋</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                )}
              </FadeSlide>
            </View>
          )}

          <Text style={styles.footer}>
            {t("debts.benefits.footer", { date: asOf })}
          </Text>
        </ScrollView>
      </View>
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
    earned: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
      marginTop: 14,
      marginBottom: 8,
    },
    metaRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 8,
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
    addRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 12,
      marginTop: 2,
    },
    addName: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
    },
    plus: {
      fontSize: 18,
      color: colors.accent,
    },
    chevron: {
      fontSize: 20,
      color: colors.textDim,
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
