/**
 * BudgetArk - Annual Report: category detail pages
 * File: src/components/AnnualCategoryDetail.tsx
 *
 * The annual report only showed a total per category, so there was no way
 * to see WHAT a category was made of ("is anything besides my AI
 * subscriptions filed under Tech?"). This renders the two drill-down pages
 * the report swaps in for its own body:
 *
 *   1. Category page - recurring vs one-time split, then the category's
 *      spending grouped by entry name, biggest first.
 *   2. Group page    - every entry in one of those groups; tapping one
 *      hands its id to the host so it can be edited in the Budget tab.
 *
 * Deliberately rendered INSIDE the Insights sheet's existing Modal rather
 * than as a second Modal: stacking or swapping Modals is the iOS
 * silent-present failure this codebase keeps hitting. Pure presentation -
 * all math lives in utils/annualReport (buildAnnualCategoryBreakdown).
 * Entry names shown here never reach the report's share text.
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { categoryLabel } from "../i18n/categoryLabel";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import { useCurrency } from "../currency/CurrencyProvider";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import type {
  AnnualCategoryBreakdown,
  AnnualSpendGroup,
  AnnualSpendLine,
} from "../utils/annualReport";

interface AnnualCategoryDetailProps {
  breakdown: AnnualCategoryBreakdown;
  /** Group whose entries are shown; null = the category page. */
  groupKey: string | null;
  onBack: () => void;
  onSelectGroup: (groupKey: string) => void;
  /** Omitted = entry rows are read-only. */
  onOpenEntry?: (entryId: string) => void;
}

/** Locale-formatted date that can't throw on a locale the engine lacks. */
const safeDateLabel = (
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string => {
  try {
    return date.toLocaleDateString(locale, options);
  } catch {
    return date.toLocaleDateString(undefined, options);
  }
};

const AnnualCategoryDetail: React.FC<AnnualCategoryDetailProps> = ({
  breakdown,
  groupKey,
  onBack,
  onSelectGroup,
  onOpenEntry,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  const group: AnnualSpendGroup | null =
    groupKey == null
      ? null
      : breakdown.groups.find((g) => g.key === groupKey) ?? null;

  const groupName = (g: AnnualSpendGroup): string =>
    g.label || t("bridge.reports.annual.detail.noDescription");

  /** Signed money: a refund-heavy total reads "−$12", not "$-12". */
  const money = (amount: number): string =>
    amount < 0 ? `−${formatCurrency(Math.abs(amount))}` : formatCurrency(amount);

  const lineDateLabel = (line: AnnualSpendLine): string => {
    if (line.date) {
      const parsed = new Date(line.date);
      if (!Number.isNaN(parsed.getTime())) {
        return safeDateLabel(parsed, i18n.language, {
          month: "short",
          day: "numeric",
        });
      }
    }
    // A recurring entry's occurrence: only its month is meaningful.
    const [year, month] = line.monthKey.split("-").map(Number);
    return safeDateLabel(new Date(year, month - 1, 1), i18n.language, {
      month: "long",
    });
  };

  const title = group ? groupName(group) : categoryLabel(t, breakdown.category);
  const total = group ? group.amount : breakdown.amount;

  const header = (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.backBtn}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={t("common.back")}
      >
        <Text style={styles.backBtnText}>‹ {t("common.back")}</Text>
      </TouchableOpacity>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.subtitle}>
        {group ? `${categoryLabel(t, breakdown.category)} · ` : ""}
        {t("bridge.reports.annual.detail.subtitle", {
          year: breakdown.year,
          total: money(total),
        })}
      </Text>
    </View>
  );

  /* ─── Group page: every entry in one group ─── */
  if (group) {
    return (
      <>
        {header}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {t("bridge.reports.annual.detail.entriesTitle")}
          </Text>
          {group.lines.map((line, i) => {
            const isRefund = line.amount < 0;
            const name = line.description || groupName(group);
            const row = (
              <>
                <View style={styles.lineTextBlock}>
                  <Text style={styles.lineDate}>{lineDateLabel(line)}</Text>
                  <Text style={styles.lineMeta} numberOfLines={1}>
                    {[
                      line.description && line.description !== group.label
                        ? line.description
                        : null,
                      line.recurring
                        ? t("bridge.reports.annual.detail.recurring")
                        : null,
                      isRefund ? t("bridge.reports.annual.detail.refund") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.lineAmount,
                    isRefund ? { color: colors.success } : null,
                  ]}
                >
                  {money(line.amount)}
                </Text>
                {onOpenEntry ? <Text style={styles.chevron}>›</Text> : null}
              </>
            );
            const rowStyle = [
              styles.lineRow,
              i === group.lines.length - 1 ? styles.rowLast : null,
            ];
            // A recurring entry appears once per month, so the id alone is
            // not a unique key.
            const key = `${line.entryId}:${line.monthKey}`;
            return onOpenEntry ? (
              <TouchableOpacity
                key={key}
                style={rowStyle}
                onPress={() => onOpenEntry(line.entryId)}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "bridge.reports.annual.detail.openEntryA11y",
                  { name, amount: money(line.amount) }
                )}
              >
                {row}
              </TouchableOpacity>
            ) : (
              <View key={key} style={rowStyle}>
                {row}
              </View>
            );
          })}
          {onOpenEntry ? (
            <Text style={styles.cardHint}>
              {t("bridge.reports.annual.detail.entriesHint")}
            </Text>
          ) : null}
        </View>
      </>
    );
  }

  /* ─── Category page: split + groups ─── */
  if (breakdown.groups.length === 0) {
    return (
      <>
        {header}
        <View style={styles.card}>
          <Text style={styles.emptyText}>
            {t("bridge.reports.annual.detail.empty", { year: breakdown.year })}
          </Text>
        </View>
      </>
    );
  }

  // Bars and shares are measured against the positive side only, so a
  // refund-only group can't produce a negative width or share.
  const recurring = Math.max(0, breakdown.recurringAmount);
  const oneOff = Math.max(0, breakdown.oneOffAmount);
  const splitTotal = recurring + oneOff;
  const maxGroup = Math.max(1, breakdown.groups[0].amount);
  const shareBase = breakdown.amount > 0 ? breakdown.amount : 0;

  return (
    <>
      {header}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {t("bridge.reports.annual.detail.splitTitle")}
        </Text>
        {splitTotal > 0 && (
          <View style={styles.splitTrack}>
            {recurring > 0 && (
              <View
                style={[
                  styles.splitSegment,
                  { flex: recurring, backgroundColor: colors.accent },
                ]}
              />
            )}
            {oneOff > 0 && (
              <View
                style={[
                  styles.splitSegment,
                  { flex: oneOff, backgroundColor: colors.warning },
                ]}
              />
            )}
          </View>
        )}
        <View style={styles.splitRow}>
          <View style={[styles.splitDot, { backgroundColor: colors.accent }]} />
          <Text style={styles.splitLabel}>
            {t("bridge.reports.annual.detail.recurring")}
          </Text>
          <Text style={styles.splitValue}>{money(breakdown.recurringAmount)}</Text>
        </View>
        <View style={[styles.splitRow, styles.rowLast]}>
          <View style={[styles.splitDot, { backgroundColor: colors.warning }]} />
          <Text style={styles.splitLabel}>
            {t("bridge.reports.annual.detail.oneOff")}
          </Text>
          <Text style={styles.splitValue}>{money(breakdown.oneOffAmount)}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {t("bridge.reports.annual.detail.groupsTitle")}
        </Text>
        {breakdown.groups.map((g) => {
          const pct = g.amount > 0 ? Math.max(4, (g.amount / maxGroup) * 100) : 0;
          const share =
            shareBase > 0 && g.amount > 0
              ? Math.round((g.amount / shareBase) * 100)
              : 0;
          const allRecurring = g.amount > 0 && g.recurringAmount >= g.amount;
          return (
            <TouchableOpacity
              key={g.key}
              style={styles.groupRow}
              onPress={() => onSelectGroup(g.key)}
              accessibilityRole="button"
              accessibilityLabel={t(
                "bridge.reports.annual.detail.openGroupA11y",
                { name: groupName(g), amount: money(g.amount) }
              )}
            >
              <View style={styles.groupHeader}>
                <Text
                  style={[styles.groupName, !g.label ? styles.groupNameDim : null]}
                  numberOfLines={1}
                >
                  {groupName(g)}
                </Text>
                <Text
                  style={[
                    styles.groupAmount,
                    g.amount < 0 ? { color: colors.success } : null,
                  ]}
                >
                  {money(g.amount)}
                </Text>
                <Text style={styles.chevron}>›</Text>
              </View>
              <Text style={styles.groupMeta}>
                {t("bridge.reports.annual.detail.groupMeta", {
                  count: g.count,
                  share,
                })}
                {allRecurring
                  ? ` · ${t("bridge.reports.annual.detail.recurring")}`
                  : ""}
              </Text>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${pct}%`,
                      backgroundColor: allRecurring
                        ? colors.accent
                        : colors.warning,
                    },
                  ]}
                />
              </View>
            </TouchableOpacity>
          );
        })}
        <Text style={styles.cardHint}>
          {t("bridge.reports.annual.detail.groupsHint")}
        </Text>
      </View>
    </>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    header: {
      paddingTop: 16,
      paddingBottom: tokens.gap,
    },
    backBtn: {
      alignSelf: "flex-start",
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: tokens.radiusSm + 2,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      marginBottom: tokens.gap,
    },
    backBtnText: {
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.accent,
    },
    title: {
      fontSize: scale(26),
      fontWeight: "700",
      color: colors.text,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: scale(14),
      color: colors.textMuted,
    },
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      marginBottom: tokens.gap,
    },
    cardTitle: {
      fontSize: scale(16),
      fontWeight: "700",
      color: colors.text,
      marginBottom: 12,
    },
    cardHint: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 8,
      lineHeight: scale(16),
    },
    emptyText: {
      fontSize: scale(14),
      color: colors.textDim,
    },
    splitTrack: {
      flexDirection: "row",
      height: 10,
      borderRadius: 5,
      overflow: "hidden",
      backgroundColor: colors.bg,
      marginBottom: 12,
      gap: 2,
    },
    splitSegment: {
      height: "100%",
    },
    splitRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    splitDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      marginRight: 8,
    },
    splitLabel: {
      flex: 1,
      fontSize: scale(14),
      color: colors.textDim,
    },
    splitValue: {
      fontSize: scale(15),
      fontWeight: "600",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
    },
    rowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    groupRow: {
      marginBottom: 14,
    },
    groupHeader: {
      flexDirection: "row",
      alignItems: "center",
    },
    groupName: {
      flex: 1,
      marginRight: 8,
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.text,
    },
    groupNameDim: {
      color: colors.textDim,
      fontStyle: "italic",
    },
    groupAmount: {
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
    },
    groupMeta: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 2,
      marginBottom: 5,
    },
    chevron: {
      fontSize: scale(18),
      color: colors.textMuted,
      marginLeft: 8,
    },
    track: {
      height: 6,
      backgroundColor: colors.bg,
      borderRadius: 3,
      overflow: "hidden",
    },
    fill: {
      height: "100%",
      borderRadius: 3,
    },
    lineRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.cardBorder,
    },
    lineTextBlock: {
      flex: 1,
      marginRight: 8,
    },
    lineDate: {
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.text,
    },
    lineMeta: {
      fontSize: scale(11),
      color: colors.textMuted,
      marginTop: 2,
    },
    lineAmount: {
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.text,
      fontVariant: ["tabular-nums"] as any,
    },
  });
};

export default AnnualCategoryDetail;
