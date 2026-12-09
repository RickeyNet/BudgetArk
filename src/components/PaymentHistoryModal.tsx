/**
 * BudgetArk - Payment History Modal
 * File: src/components/PaymentHistoryModal.tsx
 *
 * Displays a scrollable list of all recorded payments, grouped by month.
 * Each entry shows the debt name, amount, and date.
 * Monthly totals are displayed at the bottom of each section.
 */

import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Modal,
  StyleSheet,
} from "react-native";
import ConfirmHost from "./ConfirmHost";
import { useTranslation } from "react-i18next";
import { Payment, Debt } from "../types";
import {
  getPayments,
  deletePayment,
  restorePayment,
} from "../storage/debtStorage";
import { triggerHaptic } from "../utils/haptics";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import { useValueChanged } from "../hooks/useValueChanged";

interface PaymentHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  debts: Debt[];
  /**
   * Called after payments are bulk-deleted or that delete is undone.
   * Deleting a payment also re-adjusts its debt's balance, so the parent
   * must refresh its debts/net-worth state.
   */
  onPaymentsChanged?: () => void;
}

interface MonthSection {
  key: string;
  label: string;
  payments: Payment[];
  total: number;
}

/** Group payments by year-month, sorted newest first */
const groupByMonth = (payments: Payment[], locale: string): MonthSection[] => {
  const sorted = [...payments].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const groups = new Map<string, Payment[]>();
  for (const p of sorted) {
    const d = new Date(p.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }

  return Array.from(groups.entries()).map(([key, items]) => {
    const d = new Date(items[0].date);
    const label = d.toLocaleDateString(locale, { month: "long", year: "numeric" });
    return {
      key,
      label: label.toUpperCase(),
      payments: items,
      total: items.reduce((sum, p) => sum + p.amount, 0),
    };
  });
};

const formatDate = (iso: string, locale: string): string => {
  const d = new Date(iso);
  return d.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const PaymentHistoryModal: React.FC<PaymentHistoryModalProps> = ({
  visible,
  onClose,
  debts,
  onPaymentsChanged,
}) => {
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  // Dates follow the app language (not the currency locale) so a German
  // user sees "September 2026" / "18. Sept. 2026".
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const styles = React.useMemo(() => makeStyles(colors), [colors]);

  const [sections, setSections] = useState<MonthSection[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Local undo: the global UndoProvider snackbar renders at the app root
  // and would be occluded by this RN Modal, so payments need their own
  // in-modal undo affordance.
  const [undoBatch, setUndoBatch] = useState<string[] | null>(null);
  const undoTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const reloadPayments = useCallback(async () => {
    try {
      const payments = await getPayments();
      setSections(groupByMonth(payments, locale));
    } catch {
      setSections([]);
    }
  }, [locale]);

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleBulkDelete = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      exitSelection();
      return;
    }
    // deletePayment is compound (tombstones the payment AND restores the
    // debt balance); run sequentially so the multiSet writes serialize.
    for (const id of ids) {
      await deletePayment(id);
    }
    await reloadPayments();
    exitSelection();
    onPaymentsChanged?.();
    triggerHaptic("warning");
    clearUndoTimer();
    setUndoBatch(ids);
    undoTimerRef.current = setTimeout(() => setUndoBatch(null), 5000);
  }, [
    clearUndoTimer,
    exitSelection,
    onPaymentsChanged,
    reloadPayments,
    selectedIds,
  ]);

  const handleUndo = useCallback(async () => {
    if (!undoBatch) return;
    const ids = undoBatch;
    clearUndoTimer();
    setUndoBatch(null);
    for (const id of ids) {
      await restorePayment(id);
    }
    await reloadPayments();
    onPaymentsChanged?.();
    triggerHaptic("success");
  }, [clearUndoTimer, onPaymentsChanged, reloadPayments, undoBatch]);

  /** Build a debtId → name lookup map */
  const debtNameMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const d of debts) {
      map.set(d.id, d.name);
    }
    return map;
  }, [debts]);

  /**
   * Visibility transitions adjust state at render time (see useValueChanged)
   * so no setState happens synchronously inside the load effect below.
   * Closing the sheet abandons any in-flight selection/undo so it doesn't
   * reappear on next open; opening re-arms the spinner for the fresh load.
   */
  if (useValueChanged(visible)) {
    if (visible) {
      setIsLoading(true);
    } else {
      setUndoBatch(null);
      setSelectionMode(false);
      setSelectedIds(new Set());
    }
  }

  /** Load payments when modal becomes visible; stop the undo timer on close. */
  useEffect(() => {
    if (!visible) {
      // clearTimeout is a side effect, so it stays in the effect rather than
      // the render-time transition block above.
      clearUndoTimer();
      return;
    }
    let cancelled = false;
    getPayments()
      .then((payments) => {
        if (cancelled) return;
        setSections(groupByMonth(payments, locale));
      })
      .catch(() => {
        if (cancelled) return;
        setSections([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clearUndoTimer, locale, visible]);

  const totalAll = React.useMemo(
    () => sections.reduce((sum, s) => sum + s.total, 0),
    [sections]
  );

  /** Flatten sections into a renderable list with headers */
  type ListItem =
    | { type: "header"; label: string; total: number }
    | { type: "payment"; payment: Payment };

  const listData = React.useMemo(() => {
    const items: ListItem[] = [];
    for (const section of sections) {
      items.push({ type: "header", label: section.label, total: section.total });
      for (const payment of section.payments) {
        items.push({ type: "payment", payment });
      }
    }
    return items;
  }, [sections]);

  const keyExtractor = useCallback(
    (item: ListItem, index: number) =>
      item.type === "header" ? `h-${item.label}` : `p-${item.payment.id}`,
    []
  );

  const renderItem = useCallback(
    ({ item }: { item: ListItem }) => {
      if (item.type === "header") {
        return (
          <View style={styles.monthHeader}>
            <Text style={styles.monthLabel}>{item.label}</Text>
            <Text style={styles.monthTotal}>{formatCurrency(item.total)}</Text>
          </View>
        );
      }

      const { payment } = item;
      const debtName = debtNameMap.get(payment.debtId) ?? t("debts.card.history.deletedDebt");
      const isSelected = selectedIds.has(payment.id);

      return (
        <TouchableOpacity
          style={[
            styles.paymentRow,
            isSelected && {
              borderColor: colors.accent,
              backgroundColor: `${colors.accent}1a`,
            },
          ]}
          activeOpacity={0.7}
          onPress={() => {
            if (selectionMode) toggleSelect(payment.id);
          }}
          onLongPress={() => {
            setSelectionMode(true);
            toggleSelect(payment.id);
          }}
          delayLongPress={300}
        >
          {selectionMode && (
            <Text
              style={[
                styles.paymentCheck,
                { color: isSelected ? colors.accent : colors.textMuted },
              ]}
            >
              {isSelected ? "☑" : "☐"}
            </Text>
          )}
          <View style={styles.paymentLeft}>
            <Text style={styles.paymentDebtName}>{debtName}</Text>
            <Text style={styles.paymentDate}>{formatDate(payment.date, locale)}</Text>
            {/* A loan payment that paid the month's interest first says how
                it split, so a balance that dropped by less than the payment
                doesn't read as a mistake (utils/loanInterest). */}
            {typeof payment.interestAmount === "number" && payment.interestAmount > 0 ? (
              <Text style={styles.paymentDate}>
                {t("debts.card.history.interestSplit", {
                  interest: formatCurrency(payment.interestAmount),
                  principal: formatCurrency(
                    payment.appliedAmount ?? payment.amount - payment.interestAmount
                  ),
                })}
              </Text>
            ) : null}
          </View>
          <Text style={styles.paymentAmount}>
            -{formatCurrency(payment.amount)}
          </Text>
        </TouchableOpacity>
      );
    },
    [
      colors,
      debtNameMap,
      formatCurrency,
      locale,
      selectionMode,
      selectedIds,
      styles,
      t,
      toggleSelect,
    ]
  );

  const emptyState = (
    <View style={styles.emptyWrap}>
      <Text style={styles.emptyTitle}>{t("debts.card.history.empty.title")}</Text>
      <Text style={styles.emptySub}>{t("debts.card.history.empty.subtitle")}</Text>
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {t("debts.card.history.title")}
              </Text>
              {sections.length > 0 && (
                <Text style={styles.totalLabel}>
                  {t("debts.card.history.totalPaid", { amount: formatCurrency(totalAll) })}
                </Text>
              )}
            </View>
            {/* Long-press still enters selection, but it is invisible - this
                button is the discoverable way to delete a payment. */}
            {!selectionMode && sections.length > 0 && (
              <TouchableOpacity
                onPress={() => setSelectionMode(true)}
                style={styles.selectBtn}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={t("debts.card.history.selectA11y")}
              >
                <Text style={styles.selectBtnText}>{t("debts.card.history.select")}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={selectionMode ? exitSelection : onClose}
              style={styles.closeBtn}
            >
              <Text style={styles.closeBtnText}>
                {selectionMode ? t("common.cancel") : t("common.done")}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Payment list */}
          <FlatList
            data={listData}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            ListEmptyComponent={isLoading ? null : emptyState}
            contentContainerStyle={
              listData.length === 0 ? styles.emptyContainer : styles.listContent
            }
            showsVerticalScrollIndicator={false}
          />

          {selectionMode && (
            <View style={styles.bulkBar}>
              <Text style={styles.bulkBarCount}>
                {t("debts.card.history.selected", { count: selectedIds.size })}
              </Text>
              <TouchableOpacity
                disabled={selectedIds.size === 0}
                onPress={handleBulkDelete}
                accessibilityRole="button"
                accessibilityLabel={t("debts.card.history.deleteSelectedA11y")}
              >
                <Text
                  style={[
                    styles.bulkBarDelete,
                    selectedIds.size === 0 && { color: colors.textMuted },
                  ]}
                >
                  {t("common.delete")}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {undoBatch && !selectionMode && (
            <View style={styles.undoBar}>
              <Text style={styles.undoText}>
                {t("debts.card.history.deleted", { count: undoBatch.length })}
              </Text>
              <TouchableOpacity
                onPress={handleUndo}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t("debts.card.history.undoA11y")}
              >
                <Text style={styles.undoAction}>{t("debts.card.history.undo")}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.overlayStrong,
      justifyContent: "flex-end",
    },
    container: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: "85%",
      minHeight: "50%",
    },

    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
    },
    // Takes the leftover width and shrinks, so the two header buttons keep
    // their full labels in long-word languages on narrow phones.
    headerText: {
      flex: 1,
    },
    selectBtn: {
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    selectBtnText: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "600",
    },
    title: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.text,
    },
    totalLabel: {
      fontSize: 13,
      color: colors.success,
      fontWeight: "600",
      marginTop: 2,
    },
    closeBtn: {
      backgroundColor: `${colors.accent}20`,
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    closeBtnText: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "600",
    },

    listContent: {
      paddingHorizontal: 20,
      paddingBottom: 40,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
    },

    monthHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingTop: 20,
      paddingBottom: 10,
    },
    monthLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textDim,
      letterSpacing: 1,
    },
    monthTotal: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textMuted,
    },

    paymentRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginBottom: 8,
    },
    paymentCheck: {
      fontSize: 16,
      fontWeight: "700",
      marginRight: 12,
    },
    paymentLeft: {
      flex: 1,
      marginRight: 12,
    },
    paymentDebtName: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
    },
    paymentDate: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    paymentAmount: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.success,
      fontVariant: ["tabular-nums"],
    },

    bulkBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    bulkBarCount: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.text,
    },
    bulkBarDelete: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.danger,
    },
    undoBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginHorizontal: 20,
      marginBottom: 16,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    undoText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.text,
    },
    undoAction: {
      fontSize: 13,
      fontWeight: "800",
      letterSpacing: 0.5,
      color: colors.accent,
    },
    emptyWrap: {
      alignItems: "center",
      paddingVertical: 48,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.text,
      marginBottom: 4,
    },
    emptySub: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: "center",
    },
  });

export default React.memo(PaymentHistoryModal);
