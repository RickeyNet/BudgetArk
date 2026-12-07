/**
 * BudgetArk - Wide-screen hooks
 * File: src/theme/useWideScreen.ts
 *
 * Screens and cards ask two questions about the desktop page layout: "am I
 * on a wide desktop page" (to left-align a header, drop the brand line the
 * sidebar already shows) and "how wide may this chart be". Both answers
 * come from the DrawingArea the navigator and DesktopSplit provide. On
 * phones nothing provides one, so the answers are "no" and "the phone
 * width, capped as before".
 */

import { useContext } from "react";
import { useWindowDimensions } from "react-native";
import { DrawingAreaContext, isWideScreenArea } from "./drawingArea";
import { useDensity } from "./DensityProvider";
import { DESKTOP_PAGE_PADDING, resolveChartWidth, resolveSplit } from "./wideLayout";

/** True inside a screen laid out as a wide desktop page. */
export const useWideScreen = (): boolean =>
  isWideScreenArea(useContext(DrawingAreaContext));

/**
 * Horizontal padding for a screen's scrolling content: the density
 * token on phones, a roomier fixed margin on a wide desktop page.
 */
export const usePagePadding = (): number => {
  const { tokens } = useDensity();
  return useWideScreen() ? DESKTOP_PAGE_PADDING : tokens.pad;
};

/**
 * Chart width for a card: `windowWidth - inset`, clamped to [min, max] on
 * phones; on a wide desktop page the max lifts so the chart fills its card.
 */
export const useChartWidth = (inset: number, min: number, max: number): number => {
  const { width } = useWindowDimensions();
  const wide = useWideScreen();
  return resolveChartWidth(width, inset, min, max, wide);
};

/**
 * Room for a grid of cards across the page (e.g. the debt list): 2 when
 * the page is wide enough to split into columns (see resolveSplit), else
 * 1. `cellWidth` is one cell's width with `gap` between cells; on phones
 * it is the whole width inside the padding.
 */
export const usePageGrid = (): { columns: 1 | 2; cellWidth: number; gap: number } => {
  const { width } = useWindowDimensions();
  const wide = useWideScreen();
  const pad = usePagePadding();
  const { tokens } = useDensity();
  const inner = Math.max(0, width - 2 * pad);
  const gap = tokens.gapLg;
  if (!resolveSplit(wide, inner, gap).split) {
    return { columns: 1, cellWidth: inner, gap };
  }
  return { columns: 2, cellWidth: Math.floor((inner - gap) / 2), gap };
};
