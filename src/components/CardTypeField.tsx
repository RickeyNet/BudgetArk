/**
 * BudgetArk - Card Type Field
 * File: src/components/CardTypeField.tsx
 *
 * The "which card is this?" setting inside a credit card's edit sheet.
 * Benefits used to be set up on a separate screen, away from the card
 * they belong to; this puts the choice where the card's other settings
 * live. Three outcomes:
 *
 *  - a card picked from the searchable catalog (its fee and benefits are
 *    known, and statement credits are detected from the bank sync),
 *  - a card the user describes by hand because it is not listed (fee and
 *    benefits typed in, marked as used by hand),
 *  - nothing.
 *
 * Deliberately rendered inline, not as its own Modal: the edit sheet is
 * already a Modal, and stacking a second one is the iOS silent-present
 * failure this codebase avoids.
 *
 * Controlled: the parent owns the draft and saves it with the card.
 */

import React, { useMemo, useState } from "react";
import {
  LayoutAnimation,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../theme/ThemeProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import {
  findCardProduct,
  type BenefitCadence,
  type CardProductDef,
} from "../data/cardBenefitsCatalog";
import {
  EMPTY_CARD_TYPE_DRAFT,
  searchCardProducts,
  type CardTypeDraft,
  type CustomBenefitDraft,
} from "../utils/cardBenefits";
import { sanitizeTextInput } from "../utils/sanitize";
import { triggerHaptic } from "../utils/haptics";

const CADENCES: readonly BenefitCadence[] = [
  "monthly",
  "quarterly",
  "semiannual",
  "annual",
];

interface CardTypeFieldProps {
  draft: CardTypeDraft;
  onChange: (draft: CardTypeDraft) => void;
  /** A catalog card the name reads as; offered only while nothing is set. */
  suggestion: CardProductDef | null;
  /** True when a bank account is linked, so credits can be detected. */
  linked: boolean;
}

let rowSeed = 0;
const newBenefitRow = (): CustomBenefitDraft => ({
  key: `new${(rowSeed += 1)}`,
  name: "",
  amount: "",
  cadence: "annual",
});

const CardTypeField: React.FC<CardTypeFieldProps> = ({
  draft,
  onChange,
  suggestion,
  linked,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");

  const matches = useMemo(() => searchCardProducts(query), [query]);
  const product =
    draft.kind === "catalog" && draft.productId
      ? findCardProduct(draft.productId)
      : undefined;

  const ease = () =>
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

  const closeSearch = () => {
    ease();
    setSearching(false);
    setQuery("");
  };

  const pick = (picked: CardProductDef) => {
    void triggerHaptic("selection");
    // The renewal month belongs to the card, not its type, so it is kept.
    onChange({
      ...EMPTY_CARD_TYPE_DRAFT,
      kind: "catalog",
      productId: picked.id,
      anniversaryMonth: draft.anniversaryMonth,
    });
    closeSearch();
  };

  const startCustom = () => {
    void triggerHaptic("selection");
    onChange({
      kind: "custom",
      annualFee: "",
      benefits: [newBenefitRow()],
      anniversaryMonth: draft.anniversaryMonth,
    });
    closeSearch();
  };

  const clear = () => {
    void triggerHaptic("selection");
    ease();
    onChange(EMPTY_CARD_TYPE_DRAFT);
  };

  const setBenefit = (key: string, patch: Partial<CustomBenefitDraft>) =>
    onChange({
      ...draft,
      benefits: draft.benefits.map((benefit) =>
        benefit.key === key ? { ...benefit, ...patch } : benefit
      ),
    });

  const feeLine = (item: CardProductDef): string =>
    t("debts.benefits.form.feeLine", {
      issuer: item.issuer,
      fee: formatCurrency(item.annualFee),
    });

  /* ── Searchable list ── */
  if (searching) {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{t("debts.benefits.form.label")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("debts.benefits.form.searchPlaceholder")}
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={(text) => setQuery(sanitizeTextInput(text))}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        <View style={styles.list}>
          {matches.map((item, index) => (
            <TouchableOpacity
              key={item.id}
              style={[styles.row, index > 0 && styles.rowDivider]}
              onPress={() => pick(item)}
              accessibilityRole="button"
            >
              <Text style={styles.rowTitle}>{item.name}</Text>
              <Text style={styles.muted}>{feeLine(item)}</Text>
            </TouchableOpacity>
          ))}
          {matches.length === 0 && (
            <Text style={[styles.muted, styles.row]}>
              {t("debts.benefits.form.noMatches")}
            </Text>
          )}
          <TouchableOpacity
            style={[styles.row, styles.rowDivider]}
            onPress={startCustom}
            accessibilityRole="button"
          >
            <Text style={[styles.rowTitle, { color: colors.accent }]}>
              {t("debts.benefits.form.notListed")}
            </Text>
            <Text style={styles.muted}>
              {t("debts.benefits.form.notListedHint")}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={closeSearch} accessibilityRole="button">
          <Text style={styles.link}>{t("common.cancel")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const openSearch = () => {
    void triggerHaptic("selection");
    ease();
    setSearching(true);
  };

  /* ── A card from the catalog ── */
  if (product) {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{t("debts.benefits.form.label")}</Text>
        <View style={styles.chosen}>
          <Text style={styles.rowTitle}>{product.name}</Text>
          <Text style={styles.muted}>{feeLine(product)}</Text>
          <Text style={styles.muted}>
            {t("debts.benefits.form.benefitCount", {
              count: product.benefits.length,
            })}
            {" · "}
            {linked
              ? t("debts.benefits.form.detected")
              : t("debts.benefits.form.byHand")}
          </Text>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity onPress={openSearch} accessibilityRole="button">
            <Text style={styles.link}>{t("debts.benefits.form.change")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={clear} accessibilityRole="button">
            <Text style={[styles.link, { color: colors.textMuted }]}>
              {t("debts.benefits.form.remove")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* ── A card described by hand ── */
  if (draft.kind === "custom") {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{t("debts.benefits.form.label")}</Text>
        <Text style={styles.hint}>{t("debts.benefits.form.customHint")}</Text>

        <Text style={styles.subLabel}>{t("debts.benefits.form.customFee")}</Text>
        <TextInput
          style={styles.input}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          value={draft.annualFee}
          onChangeText={(text) => onChange({ ...draft, annualFee: text })}
          keyboardType="decimal-pad"
        />

        <Text style={styles.subLabel}>
          {t("debts.benefits.form.customBenefits")}
        </Text>
        {draft.benefits.map((benefit) => (
          <View key={benefit.key} style={styles.benefitBox}>
            <View style={styles.benefitTop}>
              <TextInput
                style={[styles.input, styles.benefitName]}
                placeholder={t("debts.benefits.form.benefitName")}
                placeholderTextColor={colors.textMuted}
                value={benefit.name}
                onChangeText={(text) =>
                  setBenefit(benefit.key, { name: sanitizeTextInput(text) })
                }
                maxLength={60}
              />
              <TextInput
                style={[styles.input, styles.benefitAmount]}
                placeholder={t("debts.benefits.form.benefitAmount")}
                placeholderTextColor={colors.textMuted}
                value={benefit.amount}
                onChangeText={(text) => setBenefit(benefit.key, { amount: text })}
                keyboardType="decimal-pad"
              />
            </View>
            <View style={styles.chipRow}>
              {CADENCES.map((cadence) => {
                const selected = benefit.cadence === cadence;
                return (
                  <TouchableOpacity
                    key={cadence}
                    style={[styles.chip, selected && styles.chipActive]}
                    onPress={() => setBenefit(benefit.key, { cadence })}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[styles.chipText, selected && styles.chipTextActive]}
                      numberOfLines={1}
                    >
                      {t(`debts.benefits.benefit.cadence.${cadence}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity
              onPress={() => {
                ease();
                onChange({
                  ...draft,
                  benefits: draft.benefits.filter((b) => b.key !== benefit.key),
                });
              }}
              accessibilityRole="button"
            >
              <Text style={[styles.link, { color: colors.textMuted }]}>
                {t("debts.benefits.form.removeBenefit")}
              </Text>
            </TouchableOpacity>
          </View>
        ))}
        <TouchableOpacity
          style={styles.button}
          onPress={() => {
            ease();
            onChange({ ...draft, benefits: [...draft.benefits, newBenefitRow()] });
          }}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>
            {t("debts.benefits.form.addBenefit")}
          </Text>
        </TouchableOpacity>

        <View style={styles.actions}>
          <TouchableOpacity onPress={openSearch} accessibilityRole="button">
            <Text style={styles.link}>
              {t("debts.benefits.form.pickFromList")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={clear} accessibilityRole="button">
            <Text style={[styles.link, { color: colors.textMuted }]}>
              {t("debts.benefits.form.remove")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* ── Nothing set yet ── */
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{t("debts.benefits.form.label")}</Text>
      <Text style={styles.hint}>{t("debts.benefits.form.hint")}</Text>
      {suggestion && (
        <TouchableOpacity
          style={[styles.button, styles.buttonAccent]}
          onPress={() => pick(suggestion)}
          accessibilityRole="button"
        >
          <Text style={[styles.buttonText, { color: colors.accent }]}>
            {t("debts.benefits.form.useSuggestion", { card: suggestion.name })}
          </Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        style={styles.button}
        onPress={openSearch}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>
          {suggestion
            ? t("debts.benefits.form.chooseOther")
            : t("debts.benefits.form.choose")}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    field: { gap: 6 },
    label: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    subLabel: {
      fontSize: 10,
      color: colors.textMuted,
      fontWeight: "600",
      letterSpacing: 0.5,
      marginTop: 8,
    },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    muted: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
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
    list: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      backgroundColor: colors.bg,
    },
    row: { paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
    rowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
    },
    rowTitle: { fontSize: 14, fontWeight: "600", color: colors.text },
    chosen: {
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: 10,
      backgroundColor: `${colors.accent}20`,
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 2,
    },
    actions: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 2,
    },
    link: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.accent,
      paddingVertical: 6,
    },
    button: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      alignItems: "center",
      backgroundColor: colors.bg,
    },
    buttonAccent: {
      borderColor: colors.accent,
      backgroundColor: `${colors.accent}20`,
    },
    buttonText: { color: colors.textDim, fontSize: 13, fontWeight: "600" },
    benefitBox: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      padding: 10,
      gap: 8,
    },
    benefitTop: { flexDirection: "row", gap: 8 },
    benefitName: { flex: 1 },
    benefitAmount: { width: 96 },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    chip: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 999,
      paddingVertical: 6,
      paddingHorizontal: 10,
      backgroundColor: colors.bg,
    },
    chipActive: {
      borderColor: colors.accent,
      backgroundColor: `${colors.accent}20`,
    },
    chipText: { color: colors.textDim, fontSize: 12, fontWeight: "600" },
    chipTextActive: { color: colors.accent },
  });

export default CardTypeField;
