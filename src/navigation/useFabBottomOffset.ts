/**
 * BudgetArk - Live FAB offset
 * File: src/navigation/useFabBottomOffset.ts
 *
 * Where the floating add button (and the undo bar and tip toast that share
 * its slot) sits above the bottom edge. On phones that is always "clear of
 * the bottom tab bar". In the desktop app's wide window the tabs move to a
 * rail on the left, and keeping the phone offset left the button floating
 * a tab bar's height above nothing.
 *
 * Inside a screen the answer comes from the navigator (DrawingArea's
 * `sideTabs`), because a screen only knows its column's width. Outside a
 * screen - the providers at the app root - the window width is the real
 * one and the same rule is applied to it directly.
 */

import { useContext } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { DrawingAreaContext } from "../theme/drawingArea";
import { resolveWideLayout } from "../theme/wideLayout";
import { fabBottomOffset } from "./tabBarLayout";

/** The Windows/Linux app is the web build inside the desktop shell. */
const IS_DESKTOP = Platform.OS === "web";

export const useFabBottomOffset = (bottomInset: number): number => {
  const area = useContext(DrawingAreaContext);
  const { width } = useWindowDimensions();
  const sideTabs = area?.sideTabs ?? resolveWideLayout(IS_DESKTOP, width).wide;
  return fabBottomOffset(bottomInset, !sideTabs);
};
