/**
 * BudgetArk - Desktop sidebar
 * File: src/navigation/DesktopSidebar.tsx
 *
 * The tab bar of a wide desktop window. A strip of icons with tiny labels
 * is how a phone navigates; on a computer it read as "a phone app in a
 * window". This is a proper sidebar instead: the app's mark at the top,
 * a primary Add entry button, one labelled row per tab with a hover and
 * an active highlight, and Profile (settings) pinned to the bottom.
 *
 * It is a drop-in `tabBar` for the same tab navigator the phone uses, so
 * route keys, deep links and screen state are untouched; it only changes
 * how the tabs are drawn. Presses go through the same `tabPress` event the
 * library's own bar emits, so a screen's tab-press listeners still fire.
 *
 * Desktop only (AppNavigator passes it only when the layout is wide).
 */

import React, { useMemo } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { CommonActions } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import type { RootTabParamList } from "../types";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import { withAlpha } from "../theme/colorMath";
import { SIDEBAR_WIDTH } from "../theme/wideLayout";
import { sidebarSections } from "./sidebarOrder";

type TabName = keyof RootTabParamList;

/** react-native-web passes `hovered` to the style callback; RN's types do not. */
type WebPressState = { pressed: boolean; hovered?: boolean };

const APP_MARK = require("../../assets/icon.png");

const DesktopSidebar: React.FC<
  BottomTabBarProps & { icons: Record<TabName, string> }
> = ({ state, descriptors, navigation, icons }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const focusedName = state.routes[state.index]?.name as TabName | undefined;
  const { main, bottom } = sidebarSections(
    state.routes.map((route) => route.name as TabName)
  );

  const pressTab = (name: TabName) => {
    const route = state.routes.find((candidate) => candidate.name === name);
    if (!route) return;
    const event = navigation.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (name !== focusedName && !event.defaultPrevented) {
      navigation.dispatch({
        ...CommonActions.navigate(route.name, route.params),
        target: state.key,
      });
    }
  };

  const renderItem = (name: TabName) => {
    const route = state.routes.find((candidate) => candidate.name === name);
    if (!route) return null;
    const focused = name === focusedName;
    const label = t(`nav.tabs.${name}`);
    const a11yLabel = descriptors[route.key]?.options.tabBarAccessibilityLabel ?? label;
    return (
      <Pressable
        key={route.key}
        onPress={() => pressTab(name)}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={a11yLabel}
        style={(pressState) => {
          const { pressed, hovered } = pressState as WebPressState;
          return [
            styles.item,
            focused
              ? styles.itemActive
              : hovered || pressed
                ? styles.itemHover
                : null,
          ];
        }}
      >
        <View style={[styles.activeBar, focused && styles.activeBarOn]} />
        <Text style={[styles.itemIcon, !focused && styles.itemIconIdle]}>{icons[name]}</Text>
        <Text
          style={[styles.itemLabel, focused && styles.itemLabelActive]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={styles.sidebar} accessibilityRole="tablist">
      <View style={styles.brandRow}>
        <Image source={APP_MARK} style={styles.brandMark} accessibilityIgnoresInvertColors />
        <Text style={styles.brandName} numberOfLines={1}>
          BudgetArk
        </Text>
      </View>

      <Pressable
        onPress={() =>
          navigation.dispatch({
            ...CommonActions.navigate("Budget", { quickAdd: {} }),
            target: state.key,
          })
        }
        accessibilityRole="button"
        accessibilityLabel={t("bridge.reports.trackingStrip.addEntryA11y")}
        style={(pressState) => {
          const { pressed, hovered } = pressState as WebPressState;
          return [styles.addButton, (hovered || pressed) && styles.addButtonHover];
        }}
      >
        <Text style={styles.addButtonText}>
          {t("bridge.reports.trackingStrip.addEntry")}
        </Text>
      </Pressable>

      <View style={styles.section}>{main.map(renderItem)}</View>
      <View style={styles.spacer} />
      <View style={[styles.section, styles.bottomSection]}>{bottom.map(renderItem)}</View>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    sidebar: {
      width: SIDEBAR_WIDTH,
      height: "100%",
      backgroundColor: colors.card,
      borderRightWidth: 1,
      borderRightColor: colors.cardBorder,
      paddingHorizontal: 14,
      paddingTop: 22,
      paddingBottom: 18,
    },
    brandRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 8,
      marginBottom: 22,
    },
    brandMark: {
      width: 30,
      height: 30,
      borderRadius: 8,
      marginRight: 10,
    },
    brandName: {
      flex: 1,
      fontSize: 17,
      fontWeight: "800",
      letterSpacing: -0.2,
      color: colors.text,
    },
    addButton: {
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: "center",
      marginBottom: 18,
    },
    addButtonHover: {
      opacity: 0.88,
    },
    addButtonText: {
      color: colors.accentButtonText,
      fontSize: 14,
      fontWeight: "700",
    },
    section: {
      gap: 2,
    },
    bottomSection: {
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
      paddingTop: 10,
    },
    spacer: {
      flex: 1,
    },
    item: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderRadius: 10,
      overflow: "hidden",
    },
    itemHover: {
      backgroundColor: withAlpha(colors.text, 0.06),
    },
    itemActive: {
      backgroundColor: withAlpha(colors.accent, 0.14),
    },
    activeBar: {
      position: "absolute",
      left: 0,
      top: 8,
      bottom: 8,
      width: 3,
      borderRadius: 2,
      backgroundColor: "transparent",
    },
    activeBarOn: {
      backgroundColor: colors.accent,
    },
    itemIcon: {
      fontSize: 18,
      width: 28,
      textAlign: "center",
      marginRight: 10,
    },
    itemIconIdle: {
      opacity: 0.55,
    },
    itemLabel: {
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      color: colors.textDim,
    },
    itemLabelActive: {
      color: colors.accent,
      fontWeight: "700",
    },
  });

export default DesktopSidebar;
