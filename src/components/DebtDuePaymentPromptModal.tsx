/**
 * BudgetArk - Debt Due Payment Prompt
 * File: src/components/DebtDuePaymentPromptModal.tsx
 *
 * In-app prompt on a debt's due day: "did you pay this?" with a one-tap
 * log of the minimum payment, "Don't remind me this month" (muted via
 * debtDueReminderStorage), or "Remind me later" (just closes; re-prompts on
 * the next foreground). The mute button's label must say it mutes - it was
 * once "Not yet this month", which users meaning "I still need to pay"
 * tapped and lost the reminder. Presented by DebtDueReminderHost; this is the
 * in-app substitute for the push bill reminders the app deliberately
 * doesn't send.
 */

import React, { useMemo } from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost from "./ConfirmHost";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import type { Debt } from "../types";
import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import { getEffectivePaymentDueDay } from "../utils/debtDueCalendar";
import { amountToClearDebt } from "../utils/loanInterest";

interface DebtDuePaymentPromptModalProps {
  visible: boolean;
  debt: Debt | null;
  onLogPayment: (debtId: string, amount: number) => void;
  onDismissForMonth: (debtId: string) => void;
  onClose: () => void;
}

const DebtDuePaymentPromptModal: React.FC<DebtDuePaymentPromptModalProps> = ({
  visible,
  debt,
  onLogPayment,
  onDismissForMonth,
  onClose,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (!debt) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} />
    );
  }

  const dueDay = getEffectivePaymentDueDay(debt);
  // Never log more than is owed - recordPayment clamps the balance at zero,
  // which would strand the overage in the payment row. A loan's last
  // payment also covers that month's interest (utils/loanInterest), or it
  // would leave the interest behind as a balance of a few cents.
  const logAmount = Math.min(debt.minPayment, amountToClearDebt(debt));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            { marginBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <Text style={styles.eyebrow}>{t("debts.moments.duePrompt.eyebrow")}</Text>
          <Text style={styles.title}>{debt.name}</Text>
          <Text style={styles.body}>
            {t("debts.moments.duePrompt.body", {
              amount: formatCurrency(debt.minPayment),
              day: dueDay,
            })}
          </Text>
          <Text style={styles.hint}>{t("debts.moments.duePrompt.hint")}</Text>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => onLogPayment(debt.id, logAmount)}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>
              {t("debts.moments.duePrompt.confirm", { amount: formatCurrency(logAmount) })}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => onDismissForMonth(debt.id)}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryBtnText}>{t("debts.moments.duePrompt.muteMonth")}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.textBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={styles.textBtnLabel}>{t("debts.moments.duePrompt.later")}</Text>
          </TouchableOpacity>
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
      backgroundColor: colors.overlay,
      justifyContent: "flex-end",
      paddingHorizontal: 20,
    },
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 20,
      padding: 20,
      gap: 12,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.5,
      color: colors.warning,
    },
    title: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.text,
    },
    body: {
      fontSize: 15,
      lineHeight: 22,
      color: colors.text,
    },
    hint: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    primaryBtn: {
      backgroundColor: colors.accent,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
    },
    primaryBtnText: {
      color: colors.accentButtonText,
      fontSize: 15,
      fontWeight: "700",
    },
    secondaryBtn: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
      backgroundColor: colors.bg,
    },
    secondaryBtnText: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
    },
    textBtn: {
      alignItems: "center",
      paddingVertical: 8,
    },
    textBtnLabel: {
      color: colors.textDim,
      fontSize: 14,
      fontWeight: "600",
    },
  });

export default React.memo(DebtDuePaymentPromptModal);
