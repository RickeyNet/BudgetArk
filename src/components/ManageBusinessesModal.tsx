/**
 * BudgetArk - Manage Businesses
 * File: src/components/ManageBusinessesModal.tsx
 *
 * Modal-as-sub-screen (visible/onClose) for adding, renaming, and deleting
 * the businesses expense entries can be tagged with. Mirrors
 * ManageCategoriesModal, but self-contained: loads its own data on open
 * (there's no provider for businesses) and reports mutations via
 * onChanged so screens holding a businesses list can refresh.
 *
 * Deletes are soft (tombstones) so they propagate through P2P sync;
 * entries tagged with a deleted business keep their tag and surface as
 * "(deleted business)" in the report and edit modal.
 *
 * Also the front door to the Business Expense Report: the optional
 * onOpenReport shortcut row at the top lets the Profile tab show a single
 * Businesses row. The parent closes this sheet before presenting the
 * report (one Modal at a time).
 *
 * A business's tenants (rent roll - see BusinessTenantsPanel) open INSIDE
 * this sheet, swapping out the list, for the same one-Modal reason.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { showConfirm } from "./ConfirmHost";
import { useTranslation } from "react-i18next";
import { describeError } from "../utils/errorMessage";
import { useDensity } from "../theme/DensityProvider";
import type { DensityTokens } from "../theme/density";
import SheetModal, { useSheetStyles } from "./SheetModal";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import type { BudgetEntry, Business } from "../types";
import { MAX_BUSINESS_NAME_LENGTH } from "../types";
import { useBusinesses } from "../people/PeopleProvider";
import { getBudgetEntries } from "../storage/budgetStorage";
import { useCurrency } from "../currency/CurrencyProvider";
import { buildRentRoll, isRentalBusiness } from "../utils/tenants";
import BusinessTenantsPanel from "./BusinessTenantsPanel";

interface ManageBusinessesModalProps {
  visible: boolean;
  onClose: () => void;
  /** Shortcut to the Business Expense Report; the row is hidden when absent. */
  onOpenReport?: () => void;
}

const ManageBusinessesModal: React.FC<ManageBusinessesModalProps> = ({
  visible,
  onClose,
  onOpenReport,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);
  const sheet = useSheetStyles();

  const { businesses, addBusiness, updateBusiness, deleteBusiness } = useBusinesses();
  const { formatCurrency } = useCurrency();
  const [entries, setEntries] = useState<BudgetEntry[]>([]);
  /** Business whose tenants panel replaces the list; null = the list. */
  const [tenantsFor, setTenantsFor] = useState<string | null>(null);
  const [name, setName] = useState("");
  /** Business id being renamed; null = the form adds a new business. */
  const [editingId, setEditingId] = useState<string | null>(null);
  /** The form's "Rental property" setting - turns on the tenant features. */
  const [rental, setRental] = useState(false);
  /**
   * The add form stays folded behind an "Add Business" button so the list
   * - what the sheet is opened for - is on top (user report: clunky).
   */
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const entryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of entries) {
      if (entry.businessId) {
        counts[entry.businessId] = (counts[entry.businessId] ?? 0) + 1;
      }
    }
    return counts;
  }, [entries]);

  /** Re-read after the tenants panel logs a payment. */
  const reloadEntries = useCallback(async () => {
    setEntries(await getBudgetEntries());
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      try {
        const stored = await getBudgetEntries();
        if (cancelled) return;
        setEntries(stored);
      } catch (error) {
        if (cancelled) return;
        setError(describeError(error, t("modals.people.businesses.errors.load")));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t, visible]);

  const resetForm = useCallback(() => {
    setName("");
    setRental(false);
    setEditingId(null);
    setAdding(false);
    setError(null);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    setTenantsFor(null);
    onClose();
  }, [onClose, resetForm]);

  const handleSubmit = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = editingId
        ? await updateBusiness(editingId, { name, kind: rental ? "rental" : "general" })
        : await addBusiness(name, rental ? { kind: "rental" } : undefined);
      if (result.ok) {
        resetForm();
      } else {
        setError(result.error);
      }
    } catch (error) {
      // A storage failure must not leave the button stuck on "Saving...".
      setError(describeError(error, t("modals.people.manage.errors.save")));
    } finally {
      setSaving(false);
    }
  }, [addBusiness, editingId, name, rental, resetForm, saving, t, updateBusiness]);

  const handleStartRename = useCallback((business: Business) => {
    setEditingId(business.id);
    setAdding(false);
    setName(business.name);
    setRental(isRentalBusiness(business));
    setError(null);
  }, []);

  const handleDelete = useCallback(
    (id: string, label: string) => {
      const count = entryCounts[id] ?? 0;
      const entryNote =
        count > 0
          ? ` ${t("modals.people.businesses.deleteConfirm.entryNote", { count })}`
          : "";
      showConfirm(
        t("modals.people.businesses.deleteConfirm.title"),
        `${t("modals.people.businesses.deleteConfirm.message", { name: label })}${entryNote}`,
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.delete"),
            style: "destructive",
            onPress: () => {
              void (async () => {
                try {
                  await deleteBusiness(id);
                  if (editingId === id) resetForm();
                } catch (error) {
                  setError(
                    describeError(error, t("modals.people.businesses.errors.delete")),
                  );
                }
              })();
            },
          },
        ],
      );
    },
    [deleteBusiness, editingId, entryCounts, resetForm, t],
  );

  const canSubmit = name.trim().length > 0 && !saving;
  // Resolved from the live list so the panel follows its own saves (and
  // falls back to the list if the business is deleted from under it).
  const tenantsBusiness = tenantsFor
    ? businesses.find(
        (business) => business.id === tenantsFor && isRentalBusiness(business)
      )
    : undefined;

  /** The add / edit form - under the Add button, or inside the row being edited. */
  const renderForm = () => (
    <View style={styles.formCard}>
            <View style={styles.field}>
              <Text style={styles.label}>
                {editingId ? t("modals.people.businesses.renameLabel") : t("modals.people.manage.name")}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={t("modals.people.businesses.placeholder")}
                placeholderTextColor={colors.textMuted}
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (error) setError(null);
                }}
                maxLength={MAX_BUSINESS_NAME_LENGTH}
              />
            </View>

            <TouchableOpacity
              style={styles.rentalRow}
              onPress={() => setRental((on) => !on)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rental }}
              accessibilityLabel={t("modals.people.businesses.rentalToggle")}
            >
              <View style={[styles.checkbox, rental && styles.checkboxOn]}>
                {rental ? <Text style={styles.checkboxMark}>✓</Text> : null}
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowName}>
                  🏠 {t("modals.people.businesses.rentalToggle")}
                </Text>
                <Text style={styles.rowCount}>
                  {t("modals.people.businesses.rentalHint")}
                </Text>
              </View>
            </TouchableOpacity>

            {error && <Text style={styles.errorText}>{error}</Text>}

            <View style={styles.formButtons}>
              <TouchableOpacity
                style={styles.cancelEditButton}
                onPress={resetForm}
                accessibilityRole="button"
              >
                <Text style={styles.cancelEditText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.addButton, !canSubmit && styles.addButtonDisabled]}
                onPress={handleSubmit}
                disabled={!canSubmit}
              >
                <Text style={styles.addButtonText}>
                  {saving
                    ? t("modals.people.manage.saving")
                    : editingId
                      ? t("modals.people.manage.saveName")
                      : t("modals.people.businesses.add")}
                </Text>
              </TouchableOpacity>
            </View>
    </View>
  );

  return (
    <SheetModal
      visible={visible}
      onRequestClose={handleClose}
      keyboardAvoiding
      contentContainerStyle={styles.sheetContent}
      footer={
        <>
          <TouchableOpacity style={sheet.doneButton} onPress={handleClose}>
            <Text style={sheet.doneText}>{t("common.done")}</Text>
          </TouchableOpacity>
        </>
      }
    >
      {tenantsBusiness ? (
        <BusinessTenantsPanel
          business={tenantsBusiness}
          entries={entries}
          onEntriesChanged={reloadEntries}
          onBack={() => setTenantsFor(null)}
        />
      ) : (
        <>
            <Text style={sheet.title}>{t("modals.people.businesses.title")}</Text>
            <Text style={sheet.subtitle}>{t("modals.people.businesses.subtitle")}</Text>

            {/* ── Shortcut (report) ── */}
            {onOpenReport ? (
              <TouchableOpacity
                style={styles.shortcutRow}
                onPress={onOpenReport}
                accessibilityRole="button"
                accessibilityLabel={t("modals.people.businesses.shortcuts.reportA11y")}
              >
                <Text style={styles.shortcutIcon}>📊</Text>
                <View style={styles.rowTextWrap}>
                  <Text style={styles.shortcutTitle}>
                    {t("modals.people.businesses.shortcuts.report")}
                  </Text>
                  <Text style={styles.shortcutSub}>
                    {t("modals.people.businesses.shortcuts.reportSubtext")}
                  </Text>
                </View>
                <Text style={styles.shortcutArrow}>→</Text>
              </TouchableOpacity>
            ) : null}

            {/* ── Add (folded until asked for; open when there is nothing yet) ── */}
            {editingId ? null : adding || businesses.length === 0 ? (
              renderForm()
            ) : (
              <TouchableOpacity
                style={styles.addButton}
                onPress={() => {
                  resetForm();
                  setAdding(true);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.addButtonText}>
                  + {t("modals.people.businesses.add")}
                </Text>
              </TouchableOpacity>
            )}

            {/* ── Existing list ── */}
            <Text style={[styles.label, styles.listHeader]}>
              {t("modals.people.businesses.listHeader", { count: businesses.length })}
            </Text>
            {businesses.length === 0 ? (
              <Text style={styles.emptyText}>{t("modals.people.businesses.empty")}</Text>
            ) : (
              businesses.map((business) => {
                const count = entryCounts[business.id] ?? 0;
                const isRental = isRentalBusiness(business);
                const rentOwed = buildRentRoll(business, entries).totalOutstanding;
                const openTenants = () => {
                  resetForm();
                  setTenantsFor(business.id);
                };
                if (editingId === business.id) {
                  return (
                    <View key={business.id} style={styles.card}>
                      {renderForm()}
                    </View>
                  );
                }
                return (
                  <View key={business.id} style={styles.card}>
                    {/* The card opens what the business is for: its tenants, else its settings. */}
                    <TouchableOpacity
                      style={styles.cardHeader}
                      onPress={isRental ? openTenants : () => handleStartRename(business)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isRental
                          ? t("modals.people.businesses.tenantsA11y", { name: business.name })
                          : t("modals.people.manage.renameA11y", { name: business.name })
                      }
                    >
                      <Text style={styles.rowIcon}>{isRental ? "🏠" : "💼"}</Text>
                      <View style={styles.rowTextWrap}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {business.name}
                        </Text>
                        <Text style={styles.rowCount}>
                          {count === 0
                            ? t("modals.people.businesses.noEntries")
                            : t("modals.people.businesses.entries", { count })}
                        </Text>
                        {rentOwed > 0 ? (
                          <Text style={styles.rowOwed}>
                            {t("modals.people.businesses.tenantsOwed", {
                              amount: formatCurrency(rentOwed),
                            })}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.shortcutArrow}>›</Text>
                    </TouchableOpacity>
                    <View style={styles.cardActions}>
                      {isRental ? (
                        <TouchableOpacity
                          style={[styles.chip, styles.chipPrimary]}
                          onPress={openTenants}
                          accessibilityRole="button"
                          accessibilityLabel={t("modals.people.businesses.tenantsA11y", { name: business.name })}
                        >
                          <Text style={[styles.chipText, styles.chipPrimaryText]}>
                            🔑 {t("modals.people.businesses.tenantsLink")}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.chip}
                        onPress={() => handleStartRename(business)}
                        accessibilityRole="button"
                        accessibilityLabel={t("modals.people.manage.renameA11y", { name: business.name })}
                      >
                        <Text style={styles.chipText}>{t("common.edit")}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.chip}
                        onPress={() => handleDelete(business.id, business.name)}
                        accessibilityRole="button"
                        accessibilityLabel={t("modals.people.manage.deleteA11y", { name: business.name })}
                      >
                        <Text style={[styles.chipText, styles.chipDangerText]}>
                          {t("common.delete")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
        </>
      )}
    </SheetModal>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    sheetContent: { gap: tokens.gap },
    shortcutRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.gap,
      paddingVertical: tokens.padSm,
      paddingHorizontal: tokens.pad,
      minHeight: tokens.rowHeight,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      backgroundColor: colors.bg,
    },
    shortcutIcon: { fontSize: scale(18) },
    shortcutTitle: {
      color: colors.text,
      fontSize: scale(15),
      fontWeight: "600",
    },
    shortcutSub: {
      color: colors.textDim,
      fontSize: scale(12),
      marginTop: 2,
    },
    shortcutArrow: {
      color: colors.textDim,
      fontSize: scale(16),
    },
    field: { gap: tokens.gapSm },
    label: {
      fontSize: scale(11),
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    listHeader: { marginTop: tokens.gap },
    input: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radiusSm,
      paddingHorizontal: tokens.padSm,
      paddingVertical: tokens.padSm,
      color: colors.text,
      fontSize: scale(15),
    },
    errorText: {
      color: colors.danger,
      fontSize: scale(13),
      fontWeight: "600",
    },
    formButtons: {
      flexDirection: "row",
      gap: tokens.gap,
    },
    cancelEditButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: tokens.radius,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
    },
    cancelEditText: {
      color: colors.textDim,
      fontSize: scale(15),
      fontWeight: "600",
    },
    addButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: tokens.radius,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    addButtonDisabled: { opacity: 0.4 },
    addButtonText: {
      color: colors.accentButtonText,
      fontSize: scale(15),
      fontWeight: "700",
    },
    emptyText: {
      color: colors.textMuted,
      fontSize: scale(13),
      fontStyle: "italic",
    },
    formCard: { gap: tokens.gap },
    card: {
      gap: tokens.gapSm,
      padding: tokens.pad,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      backgroundColor: colors.bg,
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.gap,
    },
    cardActions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: tokens.gapSm,
    },
    chip: {
      minHeight: 40,
      paddingHorizontal: tokens.pad,
      justifyContent: "center",
      borderRadius: tokens.radius,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    chipPrimary: { borderColor: colors.accent },
    chipText: {
      color: colors.textDim,
      fontSize: scale(14),
      fontWeight: "600",
    },
    chipPrimaryText: { color: colors.accent },
    chipDangerText: { color: colors.danger },
    rentalRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.gap,
      paddingVertical: tokens.gapSm,
    },
    checkbox: {
      width: 24,
      height: 24,
      borderRadius: tokens.radiusSm,
      borderWidth: 2,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    checkboxMark: {
      color: colors.accentButtonText,
      fontSize: scale(14),
      fontWeight: "800",
    },
    rowIcon: { fontSize: scale(18) },
    rowTextWrap: { flex: 1 },
    rowName: {
      color: colors.text,
      fontSize: scale(15),
      fontWeight: "600",
    },
    rowCount: {
      color: colors.textMuted,
      fontSize: scale(12),
      marginTop: 2,
    },
    rowOwed: {
      color: colors.danger,
      fontSize: scale(12),
      fontWeight: "600",
      marginTop: 2,
    },
  });
};

export default React.memo(ManageBusinessesModal);
