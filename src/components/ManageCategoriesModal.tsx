/**
 * BudgetArk - Manage Custom Categories
 * File: src/components/ManageCategoriesModal.tsx
 *
 * Modal-as-sub-screen (visible/onClose) for adding and deleting user-defined
 * budget categories, and for hiding built-in ones. The built-in list itself
 * is fixed (a wire/validation contract - see utils/categoryVisibility), so
 * "deleting" a built-in hides it from every picker while entries already
 * filed under it keep working; Restore brings it back. Reads/writes via
 * useCustomCategories().
 */

import React, { useCallback, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost, { showConfirm } from "./ConfirmHost";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { categoryLabel } from "../i18n/categoryLabel";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import {
  BUDGET_BUCKET_ORDER,
  DEFAULT_CUSTOM_CATEGORY_BUCKET,
} from "../data/categoryBuckets";
import { useCustomCategories } from "../categories/CustomCategoriesProvider";
import {
  EMOJI_CHOICES,
  DEFAULT_CATEGORY_ICON,
  getCategoryIcon,
} from "../data/categoryIcons";
import { MAX_CATEGORY_NAME_LENGTH } from "../storage/customCategoriesStorage";
import {
  PROTECTED_BUILT_IN_CATEGORIES,
  SELECTABLE_BUILT_IN_CATEGORIES,
} from "../utils/categoryVisibility";
import SheetKeyboardAvoider from "./SheetKeyboardAvoider";
import type { BudgetBucket } from "../types";

interface ManageCategoriesModalProps {
  visible: boolean;
  onClose: () => void;
}

const ManageCategoriesModal: React.FC<ManageCategoriesModalProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { customCategories, add, remove, hiddenBuiltIns, setBuiltInHidden } =
    useCustomCategories();

  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string>(DEFAULT_CATEGORY_ICON);
  const [defaultBucket, setDefaultBucket] =
    useState<BudgetBucket>(DEFAULT_CUSTOM_CATEGORY_BUCKET);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const resetForm = useCallback(() => {
    setName("");
    setIcon(DEFAULT_CATEGORY_ICON);
    setDefaultBucket(DEFAULT_CUSTOM_CATEGORY_BUCKET);
    setError(null);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    onClose();
  }, [onClose, resetForm]);

  const handleAdd = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    const result = await add(name, icon, defaultBucket);
    setSaving(false);
    if (result.ok) {
      resetForm();
    } else {
      setError(result.error);
    }
  }, [add, defaultBucket, icon, name, resetForm, saving]);

  const handleDelete = useCallback(
    (id: string, label: string) => {
      showConfirm(
        t("modals.data.categories.confirmDelete.title"),
        t("modals.data.categories.confirmDelete.body", { name: label }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.delete"),
            style: "destructive",
            onPress: () => {
              void remove(id);
            },
          },
        ],
      );
    },
    [remove, t],
  );

  const handleHideBuiltIn = useCallback(
    (label: string) => {
      showConfirm(
        t("modals.data.categories.confirmHide.title"),
        t("modals.data.categories.confirmHide.body", {
          name: categoryLabel(t, label),
        }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("modals.data.categories.hide"),
            style: "destructive",
            onPress: () => {
              void setBuiltInHidden(label, true);
            },
          },
        ],
      );
    },
    [setBuiltInHidden, t],
  );

  const canAdd = name.trim().length > 0 && !saving;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <SheetKeyboardAvoider style={styles.overlay}>
        <View style={styles.modalSheet}>
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
          >
            <Text style={styles.title}>{t("modals.data.categories.title")}</Text>
            <Text style={styles.subtitle}>
              {t("modals.data.categories.subtitle")}
            </Text>

            {/* ── Add form ── */}
            <View style={styles.field}>
              <Text style={styles.label}>{t("modals.data.categories.nameLabel")}</Text>
              <TextInput
                style={styles.input}
                placeholder={t("modals.data.categories.namePlaceholder")}
                placeholderTextColor={colors.textMuted}
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (error) setError(null);
                }}
                maxLength={MAX_CATEGORY_NAME_LENGTH}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("modals.data.categories.iconLabel")}</Text>
              <View style={styles.emojiGrid}>
                {EMOJI_CHOICES.map((glyph) => (
                  <TouchableOpacity
                    key={glyph}
                    style={[
                      styles.emojiCell,
                      icon === glyph && styles.emojiCellActive,
                    ]}
                    onPress={() => setIcon(glyph)}
                    accessibilityRole="button"
                    accessibilityLabel={t("modals.data.categories.pickIconA11y", { glyph })}
                  >
                    <Text style={styles.emojiText}>{glyph}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t("modals.data.categories.bucketLabel")}</Text>
              <View style={styles.bucketRow}>
                {BUDGET_BUCKET_ORDER.map((bucket) => {
                  const selected = defaultBucket === bucket;
                  return (
                    <TouchableOpacity
                      key={bucket}
                      style={[
                        styles.bucketChip,
                        selected && {
                          borderColor: colors.accent,
                          backgroundColor: `${colors.accent}20`,
                        },
                      ]}
                      onPress={() => setDefaultBucket(bucket)}
                    >
                      <Text
                        style={[
                          styles.bucketChipText,
                          { color: selected ? colors.accent : colors.textDim },
                        ]}
                      >
                        {t(`buckets.${bucket}`)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {error && <Text style={styles.errorText}>{error}</Text>}

            <TouchableOpacity
              style={[styles.addButton, !canAdd && styles.addButtonDisabled]}
              onPress={handleAdd}
              disabled={!canAdd}
            >
              <Text style={styles.addButtonText}>
                {saving
                  ? t("modals.data.categories.adding")
                  : t("modals.data.categories.addButton")}
              </Text>
            </TouchableOpacity>

            {/* ── Existing list ── */}
            <Text style={[styles.label, styles.listHeader]}>
              {t("modals.data.categories.yourCategories", {
                count: customCategories.length,
              })}
            </Text>
            {customCategories.length === 0 ? (
              <Text style={styles.emptyText}>
                {t("modals.data.categories.emptyCustom")}
              </Text>
            ) : (
              customCategories.map((cat) => (
                <View key={cat.id} style={styles.row}>
                  <Text style={styles.rowIcon}>{cat.icon}</Text>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {cat.name}
                  </Text>
                  <Text style={styles.rowBucket}>
                    {t(`buckets.${cat.defaultBucket ?? DEFAULT_CUSTOM_CATEGORY_BUCKET}`)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleDelete(cat.id, cat.name)}
                    accessibilityRole="button"
                    accessibilityLabel={t("modals.data.categories.deleteA11y", {
                      name: cat.name,
                    })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.rowDelete}>{t("common.delete")}</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}

            {/* ── Built-in list: hide / restore ── */}
            <Text style={[styles.label, styles.listHeader]}>
              {t("modals.data.categories.builtInLabel")}
            </Text>
            <Text style={styles.emptyText}>
              {t("modals.data.categories.builtInHelp")}
            </Text>
            {SELECTABLE_BUILT_IN_CATEGORIES.map((cat) => {
              const hidden = hiddenBuiltIns.has(cat);
              const protectedName = (
                PROTECTED_BUILT_IN_CATEGORIES as readonly string[]
              ).includes(cat);
              const catName = categoryLabel(t, cat);
              return (
                <View key={cat} style={[styles.row, hidden && styles.rowHidden]}>
                  <Text style={styles.rowIcon}>{getCategoryIcon(cat)}</Text>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {catName}
                  </Text>
                  {protectedName ? (
                    <Text style={styles.rowBucket}>
                      {t("modals.data.categories.alwaysShown")}
                    </Text>
                  ) : hidden ? (
                    <TouchableOpacity
                      onPress={() => void setBuiltInHidden(cat, false)}
                      accessibilityRole="button"
                      accessibilityLabel={t("modals.data.categories.restoreA11y", {
                        name: catName,
                      })}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.rowRestore}>
                        {t("modals.data.categories.restore")}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      onPress={() => handleHideBuiltIn(cat)}
                      accessibilityRole="button"
                      accessibilityLabel={t("modals.data.categories.hideA11y", {
                        name: catName,
                      })}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.rowDelete}>
                        {t("modals.data.categories.hide")}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </ScrollView>

          <View
            style={[
              styles.buttonRow,
              Platform.OS === "android" && insets.bottom > 0
                ? { paddingBottom: insets.bottom + 12 }
                : null,
            ]}
          >
            <TouchableOpacity style={styles.doneButton} onPress={handleClose}>
              <Text style={styles.doneText}>{t("common.done")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetKeyboardAvoider>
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
    modalSheet: {
      flex: 1,
      marginTop: Platform.OS === "ios" ? 44 : 32,
      backgroundColor: colors.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderBottomWidth: 0,
      overflow: "hidden",
    },
    scrollArea: { flex: 1 },
    scrollContent: { padding: 24, gap: 14 },
    title: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textDim,
      marginBottom: 8,
    },
    field: { gap: 8 },
    label: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    listHeader: { marginTop: 12 },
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
    emojiGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    emojiCell: {
      width: 44,
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
      alignItems: "center",
      justifyContent: "center",
    },
    emojiCellActive: {
      borderColor: colors.accent,
      backgroundColor: `${colors.accent}20`,
      borderWidth: 2,
    },
    emojiText: { fontSize: 20 },
    bucketRow: {
      flexDirection: "row",
      gap: 8,
      flexWrap: "wrap",
    },
    bucketChip: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 6,
      backgroundColor: colors.bg,
    },
    bucketChipText: {
      fontSize: 12,
      fontWeight: "600",
    },
    errorText: {
      color: colors.danger,
      fontSize: 13,
      fontWeight: "600",
    },
    addButton: {
      paddingVertical: 14,
      borderRadius: 12,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    addButtonDisabled: { opacity: 0.4 },
    addButtonText: {
      color: colors.accentButtonText,
      fontSize: 15,
      fontWeight: "700",
    },
    emptyText: {
      color: colors.textMuted,
      fontSize: 13,
      fontStyle: "italic",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
    },
    rowIcon: { fontSize: 20 },
    rowName: {
      flex: 1,
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
    },
    rowBucket: {
      color: colors.textMuted,
      fontSize: 12,
      marginRight: 8,
    },
    rowHidden: { opacity: 0.45 },
    rowRestore: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: "700",
    },
    rowDelete: {
      color: colors.danger,
      fontSize: 14,
      fontWeight: "600",
    },
    buttonRow: {
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: Platform.OS === "ios" ? 32 : 20,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    doneButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    doneText: {
      color: colors.accentButtonText,
      fontSize: 15,
      fontWeight: "700",
    },
  });

export default React.memo(ManageCategoriesModal);
