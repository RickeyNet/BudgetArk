/**
 * BudgetArk - Yearly Insights: month strip
 * File: src/components/AnnualMonthStrip.tsx
 *
 * Twelve bars, January to December, showing WHEN a category's spending
 * happened - a yearly total alone hides whether it was a steady
 * subscription or one big month. The bars are also the only control for
 * the month filter: tap one to focus the category screen on that month,
 * tap it again to return to the whole year. No separate buttons.
 *
 * Twelve equal `flex: 1` columns in a row - deliberately not a calendar
 * grid (those go through MonthDayCalendar) and no percentage widths.
 * Months the year has not reached yet are drawn as faint stubs and are not
 * tappable.
 */

import React, { useEffect, useMemo } from "react";
import {
  Animated,
  useAnimatedValue,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import { useReduceMotion } from "../hooks/useReduceMotion";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";

interface AnnualMonthStripProps {
  year: number;
  /** 12 values, Jan→Dec. */
  monthly: readonly number[];
  /** Months that count so far; later ones are not tappable. */
  monthsCounted: number;
  /** YYYY-MM of the focused month, or null for the whole year. */
  selectedMonthKey: string | null;
  onSelectMonth: (monthKey: string | null) => void;
  /** Signed money formatter, for the accessibility label. */
  formatAmount: (amount: number) => string;
}

const BAR_AREA = 72;
const MIN_BAR = 3;

const monthLabel = (
  year: number,
  monthIndex: number,
  locale: string,
  month: "narrow" | "long"
): string => {
  const date = new Date(year, monthIndex, 1);
  try {
    return date.toLocaleDateString(locale, { month });
  } catch {
    return date.toLocaleDateString(undefined, { month });
  }
};

const AnnualMonthStrip: React.FC<AnnualMonthStripProps> = ({
  year,
  monthly,
  monthsCounted,
  selectedMonthKey,
  onSelectMonth,
  formatAmount,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { tokens } = useDensity();
  const reduceMotion = useReduceMotion();
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);

  // One shared 0→1 value: every bar rises together when the strip appears
  // or the data changes (another category, another year).
  // useAnimatedValue instead of useRef(new Animated.Value()).current so no
  // ref is read during render.
  const grow = useAnimatedValue(0);
  const dataKey = `${year}:${monthly.join(",")}`;
  useEffect(() => {
    if (reduceMotion) {
      grow.setValue(1);
      return;
    }
    grow.setValue(0);
    const animation = Animated.timing(grow, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      // Height is a layout property; twelve small views is cheap.
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [dataKey, grow, reduceMotion]);

  const max = Math.max(1, ...monthly.map((value) => Math.max(0, value)));

  return (
    <View style={styles.row}>
      {monthly.map((value, monthIndex) => {
        const monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
        const counted = monthIndex < monthsCounted;
        const selected = monthKey === selectedMonthKey;
        const dimmed = selectedMonthKey != null && !selected;
        const target =
          value > 0 ? Math.max(MIN_BAR, (value / max) * BAR_AREA) : MIN_BAR;
        const barColor = !counted
          ? colors.cardBorder
          : selected || (selectedMonthKey == null && value > 0)
            ? colors.accent
            : colors.cardBorder;
        return (
          <TouchableOpacity
            key={monthKey}
            style={styles.column}
            disabled={!counted}
            activeOpacity={0.6}
            onPress={() => onSelectMonth(selected ? null : monthKey)}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: !counted }}
            accessibilityLabel={t("bridge.reports.annual.detail.monthA11y", {
              month: monthLabel(year, monthIndex, i18n.language, "long"),
              amount: formatAmount(value),
            })}
          >
            <View style={styles.barArea}>
              <Animated.View
                style={[
                  styles.bar,
                  {
                    backgroundColor: barColor,
                    opacity: dimmed && value > 0 ? 0.7 : 1,
                    height: grow.interpolate({
                      inputRange: [0, 1],
                      outputRange: [MIN_BAR, target],
                    }),
                  },
                ]}
              />
            </View>
            <Text
              style={[
                styles.label,
                selected ? styles.labelSelected : null,
                !counted ? styles.labelFuture : null,
              ]}
            >
              {monthLabel(year, monthIndex, i18n.language, "narrow")}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 4,
    },
    column: {
      flex: 1,
      alignItems: "center",
      // Tall enough to be a comfortable tap target on its own.
      paddingTop: 6,
    },
    barArea: {
      height: BAR_AREA,
      alignSelf: "stretch",
      justifyContent: "flex-end",
    },
    bar: {
      borderRadius: 4,
    },
    label: {
      marginTop: 6,
      fontSize: scale(11),
      color: colors.textMuted,
      fontWeight: "600",
    },
    labelSelected: {
      color: colors.accent,
      fontWeight: "800",
    },
    labelFuture: {
      opacity: 0.5,
    },
  });
};

export default AnnualMonthStrip;
