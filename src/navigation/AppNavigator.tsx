/**
 * BudgetArk - App Navigator
 * File: src/navigation/AppNavigator.tsx
 *
 * Sets up the bottom tab navigation for the app.
 * Contains 5 tabs:
 *   1. Debt Tracker (⛓️) - debt payoff planning
 *   2. Budget (💰)       - income & expense tracking
 *   3. Bridge (🧭)       - net worth, accounts, and progress
 *   4. Charts (🗺️)       - learning hub + financial tools
 *   5. Profile (👤)      - anonymous account & settings
 *
 * Route key for tab #4 stays `Utilities` for sync/state backward compat;
 * only the display label, icon, and screen component changed.
 *
 * Design decisions:
 * - Uses @react-navigation/bottom-tabs for native tab bar behavior
 * - Tab bar is styled to match the dark theme with a frosted glass effect
 * - Icons are emoji-based for now (swap for vector icons later if desired)
 * - headerShown: false on all screens - each screen manages its own header
 * - Bridge tab is centered and opens by default
 *
 * Performance:
 * - lazy: true (default) - screens only mount when first visited
 * - Tab bar uses dynamic theme colors that update when theme changes
 *
 * Desktop app only (theme/wideLayout.ts): in a wide window the tabs become
 * a rail down the left edge and each screen is a centred column instead of
 * a phone layout stretched across the window. Phones and tablets never
 * take that branch. The route keys and the navigator are the same either
 * way, so resizing the window changes the layout without remounting a
 * screen.
 */

import React from "react";
import {
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { TAB_BAR_BASE_HEIGHT } from "./tabBarLayout";
import { RootTabParamList } from "../types";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import { DrawingArea } from "../theme/drawingArea";
import { SIDE_RAIL_WIDTH, resolveWideLayout } from "../theme/wideLayout";
import ForestBackground from "../components/ForestBackground";
import SpaceBackground from "../components/SpaceBackground";
import DeepSeaBackground from "../components/DeepSeaBackground";

/* ── Screen Imports ── */
import DebtTrackerScreen from "../screens/DebtTrackerScreen";
import BudgetScreen from "../screens/BudgetScreen";
import BridgeScreen from "../screens/BridgeScreen";
import ChartsScreen from "../screens/ChartsScreen";
import ProfileScreen from "../screens/ProfileScreen";

/** Create the typed tab navigator */
const Tab = createBottomTabNavigator<RootTabParamList>();

/** The Windows/Linux app is the web build inside the desktop shell. */
const IS_DESKTOP = Platform.OS === "web";

/**
 * Tab icon configuration.
 * Maps each route name to its emoji icon.
 * Using a lookup object is faster than a switch statement.
 */
const TAB_ICONS: Record<keyof RootTabParamList, string> = {
  DebtTracker: "⛓️",
  Budget: "💰",
  Bridge: "🧭",
  Utilities: "🗺️",
  Profile: "👤",
};

const AppNavigator: React.FC = () => {
  const { colors, themeId, showAmbientBackground } = useTheme();
  // Tab display labels live in the locale tree under nav.tabs.<routeName>
  // (English: Debts / Budget / Bridge / Charts / Profile) - the route keys
  // themselves never change.
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = React.useMemo(() => makeStyles(colors, insets.bottom), [colors, insets.bottom]);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const layout = resolveWideLayout(IS_DESKTOP, windowWidth);

  /**
   * Desktop: every screen sits in a column of `contentWidth`, and is told
   * that is its width (DrawingArea) so charts size to the column rather
   * than the window. Always supplied on desktop, wide or not, so crossing
   * the breakpoint changes styles only and never remounts a screen.
   */
  const desktopScreenLayout = ({ children }: { children: React.ReactElement }) => (
    <DrawingArea
      width={layout.contentWidth}
      height={windowHeight}
      sideTabs={layout.wide}
    >
      <View
        style={[
          styles.desktopScene,
          layout.wide && { maxWidth: layout.contentWidth },
        ]}
      >
        {children}
      </View>
    </DrawingArea>
  );
  const ambientBackground =
    showAmbientBackground && themeId === "deep_space" ? (
      <SpaceBackground />
    ) : showAmbientBackground && themeId === "deepforest" ? (
      <ForestBackground />
    ) : showAmbientBackground && themeId === "deep_sea" ? (
      <DeepSeaBackground />
    ) : null;

  return (
    <>
      {ambientBackground}
      <Tab.Navigator
      initialRouteName="Bridge"
      screenLayout={IS_DESKTOP ? desktopScreenLayout : undefined}
      screenOptions={({ route }) => ({
        /** Desktop wide window: tabs down the left edge, icon over label */
        tabBarPosition: layout.wide ? "left" : "bottom",
        tabBarVariant: layout.wide ? "material" : "uikit",
        tabBarLabelPosition: layout.wide ? "below-icon" : undefined,

        /** Hide the default header - each screen has its own */
        headerShown: false,

        /** Let the active ambient background show through on supported themes */
        sceneStyle: showAmbientBackground
          ? styles.transparentScene
          : IS_DESKTOP
            ? styles.desktopSceneBackdrop
            : undefined,

        /** Tab bar icon - emoji based */
        tabBarIcon: ({ focused }) => (
          <Text style={[styles.icon, !focused && styles.iconInactive]}>
            {TAB_ICONS[route.name as keyof RootTabParamList]}
          </Text>
        ),

        /** Tab bar label */
        tabBarLabel: ({ focused }) => (
          <Text style={[styles.label, focused ? styles.labelActive : styles.labelInactive]}>
            {t(`nav.tabs.${route.name as keyof RootTabParamList}`)}
          </Text>
        ),

        /** Tab bar styling - dark theme with subtle border */
        tabBarStyle: layout.wide ? styles.sideRail : styles.tabBar,

        /** Active indicator color (used on some platforms) */
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
      })}
    >
      <Tab.Screen name="DebtTracker" component={DebtTrackerScreen} />
      <Tab.Screen name="Budget" component={BudgetScreen} />
      <Tab.Screen name="Bridge" component={BridgeScreen} />
      <Tab.Screen name="Utilities" component={ChartsScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
    </>
  );
};

const makeStyles = (colors: ThemeColors, bottomInset: number) =>
  StyleSheet.create({
    transparentScene: {
      backgroundColor: "transparent",
    },
    tabBar: {
      backgroundColor: colors.card,
      borderTopColor: colors.cardBorder,
      borderTopWidth: 1,
      height: TAB_BAR_BASE_HEIGHT + bottomInset,
      paddingTop: 8,
      paddingBottom: Math.max(8, bottomInset),
      position: "absolute",
      elevation: 0,
    },
    sideRail: {
      backgroundColor: colors.card,
      borderRightColor: colors.cardBorder,
      borderRightWidth: 1,
      width: SIDE_RAIL_WIDTH,
      paddingTop: 20,
      elevation: 0,
    },
    // Either side of the centred column would otherwise show the
    // navigation library's default light grey.
    desktopSceneBackdrop: {
      backgroundColor: colors.bg,
    },
    desktopScene: {
      flex: 1,
      width: "100%",
      alignSelf: "center",
    },
    icon: {
      fontSize: 22,
    },
    iconInactive: {
      opacity: 0.4,
    },
    label: {
      fontSize: 10,
      fontWeight: "600",
      letterSpacing: 0.3,
      marginTop: 2,
    },
    labelActive: {
      color: colors.accent,
    },
    labelInactive: {
      color: colors.textMuted,
    },
  });

export default AppNavigator;
