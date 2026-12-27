/**
 * BudgetArk - Bridge Customize Sheet
 * File: src/components/BridgeCustomizeModal.tsx
 *
 * Choose which Bridge cards are shown. Hiding happens here and not on the card
 * itself, so the way to bring a card back is where it was hidden. The list is
 * storage/bridgeLayoutStorage.HIDEABLE_BRIDGE_CARDS.
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import SheetModal, { useSheetStyles } from "./SheetModal";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import { HIDEABLE_BRIDGE_CARDS, type BridgeCardId } from "../storage/bridgeLayoutStorage";

interface BridgeCustomizeModalProps {
  visible: boolean;
  hiddenCards: readonly BridgeCardId[];
  onSetHidden: (id: BridgeCardId, hidden: boolean) => void;
  onClose: () => void;
}

const BridgeCustomizeModal: React.FC<BridgeCustomizeModalProps> = ({
  visible,
  hiddenCards,
  onSetHidden,
  onClose,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const sheet = useSheetStyles();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  return (
    <SheetModal
      visible={visible}
      onRequestClose={onClose}
      fitContent
      footer={
        <TouchableOpacity style={sheet.doneButton} onPress={onClose} accessibilityRole="button">
          <Text style={sheet.doneText}>{t("common.done")}</Text>
        </TouchableOpacity>
      }
    >
      <Text style={sheet.title}>{t("bridge.screen.customize.title")}</Text>
      <Text style={sheet.subtitle}>{t("bridge.screen.customize.subtitle")}</Text>
      {HIDEABLE_BRIDGE_CARDS.map((id) => {
        const shown = !hiddenCards.includes(id);
        return (
          <TouchableOpacity
            key={id}
            style={styles.row}
            onPress={() => onSetHidden(id, shown)}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: shown }}
          >
            <View style={[styles.checkbox, shown && styles.checkboxActive]}>
              {shown ? <Text style={styles.check}>✓</Text> : null}
            </View>
            <View style={styles.textWrap}>
              <Text style={styles.label}>{t(`bridge.screen.customize.cards.${id}.label`)}</Text>
              <Text style={styles.hint}>{t(`bridge.screen.customize.cards.${id}.hint`)}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </SheetModal>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.gap,
      paddingVertical: tokens.gapSm,
    },
    checkbox: {
      width: 24,
      height: 24,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    check: {
      fontSize: scale(14),
      fontWeight: "700",
      color: colors.accentButtonText,
    },
    textWrap: {
      flex: 1,
    },
    label: {
      fontSize: scale(15),
      fontWeight: "600",
      color: colors.text,
    },
    hint: {
      fontSize: scale(12),
      lineHeight: scale(17),
      color: colors.textDim,
    },
  });
};

export default BridgeCustomizeModal;
