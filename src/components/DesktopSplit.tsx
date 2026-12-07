/**
 * BudgetArk - Desktop page split
 * File: src/components/DesktopSplit.tsx
 *
 * A screen's cards are one long column, written for a phone. On a wide
 * desktop page that column becomes a dashboard: the cards marked
 * <DesktopSide> move to a side column on the right, the rest stay in the
 * main column on the left, each keeping its own order. In a medium window
 * the page stays one column, capped to a readable width.
 *
 * On phones (and narrow desktop windows) <DesktopSplit> and <DesktopSide>
 * render their children and nothing else, in the order written - the
 * phone layout is exactly what it was before the markers were added.
 *
 * Each column tells its subtree how wide it is (DrawingArea), so charts
 * inside fit their column. The width given is the column plus a phone's
 * edge padding (the density token), because card code sizes itself as
 * "window width minus phone padding" and the column is the window, as far
 * as a card can tell.
 */

import React, { useContext } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { useDensity } from "../theme/DensityProvider";
import { DrawingArea, DrawingAreaContext, isWideScreenArea } from "../theme/drawingArea";
import { usePagePadding } from "../theme/useWideScreen";
import { resolveSplit } from "../theme/wideLayout";

/** Marks cards that move to the side column on a wide desktop page. */
export const DesktopSide: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>{children}</>
);

/** Splits children into the main and side columns (see DesktopSide). */
const partition = (children: React.ReactNode) => {
  const main: React.ReactNode[] = [];
  const side: React.ReactNode[] = [];
  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && child.type === DesktopSide) {
      side.push(child);
    } else {
      main.push(child);
    }
  });
  return { main, side };
};

const DesktopSplit: React.FC<{
  /**
   * Desktop only: the split's own y within its scroll content. A screen
   * that scrolls to a card's onLayout y needs it, since that y is now
   * relative to a column. Never called on phones (there is no wrapper).
   */
  onLayoutY?: (y: number) => void;
  children: React.ReactNode;
}> = ({ onLayoutY, children }) => {
  const area = useContext(DrawingAreaContext);
  const { tokens } = useDensity();
  // The screen pads its scrolling content by this (usePagePadding), so
  // the columns share the page width less that on each side.
  const pad = usePagePadding();
  if (!area || !isWideScreenArea(area)) return <>{children}</>;

  const gap = tokens.gapLg;
  const layout = resolveSplit(true, area.width - 2 * pad, gap);
  const asWindow = (columnWidth: number) => columnWidth + 2 * tokens.pad;
  const onLayout = onLayoutY
    ? (event: LayoutChangeEvent) => onLayoutY(event.nativeEvent.layout.y)
    : undefined;

  if (!layout.split) {
    return (
      <DrawingArea width={asWindow(layout.columnWidth)} height={area.height} sideTabs>
        <View style={[styles.single, { maxWidth: layout.columnWidth }]} onLayout={onLayout}>
          {children}
        </View>
      </DrawingArea>
    );
  }

  const { main, side } = partition(children);
  return (
    <View style={[styles.row, { gap }]} onLayout={onLayout}>
      <DrawingArea width={asWindow(layout.mainWidth)} height={area.height} sideTabs>
        <View style={{ width: layout.mainWidth }}>{main}</View>
      </DrawingArea>
      <DrawingArea width={asWindow(layout.sideWidth)} height={area.height} sideTabs>
        <View style={{ width: layout.sideWidth }}>{side}</View>
      </DrawingArea>
    </View>
  );
};

const styles = StyleSheet.create({
  // Left-aligned, under the left-aligned page header, rather than
  // centred away from it.
  single: {
    width: "100%",
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
});

export default DesktopSplit;
