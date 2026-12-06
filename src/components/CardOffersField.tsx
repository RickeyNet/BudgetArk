/**
 * BudgetArk - Card offers field
 * File: src/components/CardOffersField.tsx
 *
 * The "offers" setting in a credit card's edit sheet: the day a 0% intro
 * rate ends, and a welcome bonus (spend a target by a deadline). Any
 * credit card can have either, premium or not, which is why this sits
 * beside the card-type setting and not inside it. Card insights turns
 * both into a countdown and a warning ahead of the date.
 *
 * Holds a draft only; the screen saves it once the card's id is known
 * (the same hand-off as the card type).
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import CardDateField from "./CardDateField";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import type { CardOffersInput } from "../utils/cardOffers";

export interface CardOffersDraft {
  introAprEnd?: string;
  bonusTarget: string;
  bonusStart?: string;
  bonusDeadline?: string;
}

export const EMPTY_CARD_OFFERS_DRAFT: CardOffersDraft = { bonusTarget: "" };

export const draftFromCardOffers = (input: CardOffersInput): CardOffersDraft => ({
  introAprEnd: input.introAprEnd,
  bonusTarget: input.bonus ? String(input.bonus.target) : "",
  bonusStart: input.bonus?.start,
  bonusDeadline: input.bonus?.deadline,
});

/**
 * A bonus needs a target and a deadline; counting starts today unless a
 * start date was picked (or moved back to the deadline if set after it).
 */
export const cardOffersFromDraft = (
  draft: CardOffersDraft,
  parseAmount: (text: string) => number,
  todayKey: string
): CardOffersInput => {
  const target = parseAmount(draft.bonusTarget);
  const deadline = draft.bonusDeadline;
  const start = draft.bonusStart ?? todayKey;
  return {
    introAprEnd: draft.introAprEnd,
    bonus:
      Number.isFinite(target) && target > 0 && deadline
        ? { target, start: start <= deadline ? start : deadline, deadline }
        : undefined,
  };
};

interface CardOffersFieldProps {
  draft: CardOffersDraft;
  onChange: (draft: CardOffersDraft) => void;
}

const CardOffersField: React.FC<CardOffersFieldProps> = ({ draft, onChange }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{t("debts.benefits.offers.form.label")}</Text>
      <Text style={styles.hint}>{t("debts.benefits.offers.form.hint")}</Text>

      <CardDateField
        label={t("debts.benefits.offers.form.introLabel")}
        value={draft.introAprEnd}
        onChange={(introAprEnd) => onChange({ ...draft, introAprEnd })}
      />

      <View style={styles.divider} />

      <Text style={styles.subLabel}>{t("debts.benefits.offers.form.bonusLabel")}</Text>
      <TextInput
        style={styles.input}
        value={draft.bonusTarget}
        onChangeText={(bonusTarget) => onChange({ ...draft, bonusTarget })}
        placeholder={t("debts.benefits.offers.form.bonusTarget")}
        placeholderTextColor={colors.textMuted}
        keyboardType="decimal-pad"
        accessibilityLabel={t("debts.benefits.offers.form.bonusTarget")}
      />
      <CardDateField
        label={t("debts.benefits.offers.form.bonusDeadline")}
        value={draft.bonusDeadline}
        onChange={(bonusDeadline) => onChange({ ...draft, bonusDeadline })}
      />
      <CardDateField
        label={t("debts.benefits.offers.form.bonusStart")}
        value={draft.bonusStart}
        onChange={(bonusStart) => onChange({ ...draft, bonusStart })}
      />
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    field: { marginBottom: 18, gap: 10 },
    label: { fontSize: 13, fontWeight: "600", color: colors.textDim },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    subLabel: { fontSize: 12, fontWeight: "700", color: colors.textDim },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.cardBorder,
      marginVertical: 2,
    },
    input: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: colors.text,
      fontSize: 15,
    },
  });

export default CardOffersField;
