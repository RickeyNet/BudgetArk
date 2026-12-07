/**
 * BudgetArk - Wide-window layout rules
 * File: src/theme/wideLayout.ts
 *
 * The phone layout is one full-width column with tabs along the bottom.
 * Stretched across a desktop window that is unusable: cards a metre wide,
 * calendar cells the size of a hand. On the desktop app, once the window is
 * wide enough, the tabs become a labelled sidebar down the left edge and
 * each screen uses the rest of the window as a page: one column in a
 * medium window, a main column plus a side column in a large one (see
 * resolveSplit). Pop-up sheets become a centred column.
 *
 * This file is the arithmetic only, so it can be tested: given "is this the
 * desktop app" and a window width, how wide is each part. Phones and
 * tablets always get the answer "not wide" and are laid out exactly as
 * before - the wide layout is a desktop decision, not a screen-size one
 * (an iPad in landscape is wider than the breakpoint and must not change).
 */

/** Narrower than this, the desktop window keeps the phone layout. */
export const WIDE_MIN_WINDOW_WIDTH = 900;
/** Width of the navigation sidebar on the left edge. */
export const SIDEBAR_WIDTH = 232;
/**
 * Widest a screen's page gets. Past this, a very wide monitor shows the
 * page centred with the background either side: lines of text and rows
 * of figures a whole 4K screen wide are hard to read across.
 */
export const CONTENT_MAX_WIDTH = 1440;
/**
 * Widest a single column of cards gets: a page that has not split into
 * two columns (a medium window), and full-screen flows outside the tabs
 * (onboarding). The cards are designed for phone widths and look sparse
 * stretched further.
 */
export const SINGLE_COLUMN_MAX_WIDTH = 760;
/**
 * Space between a wide page's content and its edges (the sidebar on the
 * left, the window on the right). Phones keep their density padding.
 */
export const DESKTOP_PAGE_PADDING = 28;
/** Widest a pop-up sheet or dialog gets. */
export const SHEET_MAX_WIDTH = 600;

/**
 * A page splits into a main and a side column once the width inside its
 * edge padding reaches this. Below it the side column would be squeezed
 * under the width its cards were designed for.
 */
export const SPLIT_MIN_INNER_WIDTH = 900;
/** The side column's share of the width, and the bounds on it. */
export const SIDE_COLUMN_SHARE = 0.36;
export const SIDE_COLUMN_MIN_WIDTH = 340;
export const SIDE_COLUMN_MAX_WIDTH = 480;

/**
 * `nativeID` for a Modal that must keep the whole window on desktop instead
 * of the centred sheet column: overlays that point at things elsewhere on
 * screen (the coachmark spotlight). Has no effect on phones.
 */
export const FULL_WINDOW_MODAL_ID = "budgetark-full-window-modal";

export type WideLayout = {
  /** True when the sidebar + page layout applies. */
  wide: boolean;
  /** Width taken by the sidebar (0 when the tabs are along the bottom). */
  railWidth: number;
  /** Width a screen has to draw in. */
  contentWidth: number;
  /** Width a pop-up sheet has to draw in. */
  sheetWidth: number;
};

export const resolveWideLayout = (
  isDesktop: boolean,
  windowWidth: number
): WideLayout => {
  const width = Number.isFinite(windowWidth) ? Math.max(0, windowWidth) : 0;
  if (!isDesktop || width < WIDE_MIN_WINDOW_WIDTH) {
    return { wide: false, railWidth: 0, contentWidth: width, sheetWidth: width };
  }
  return {
    wide: true,
    railWidth: SIDEBAR_WIDTH,
    contentWidth: Math.min(width - SIDEBAR_WIDTH, CONTENT_MAX_WIDTH),
    sheetWidth: Math.min(width, SHEET_MAX_WIDTH),
  };
};

export type PageSplit =
  | { split: false; columnWidth: number }
  | { split: true; mainWidth: number; sideWidth: number };

/**
 * How a page lays its cards out in the width inside its edge padding.
 * Not wide (phones, narrow desktop window): one column, the full width,
 * exactly as before. Wide but medium: one column capped at
 * SINGLE_COLUMN_MAX_WIDTH. Wide and large: a main column and a side
 * column separated by `gap`, whose widths add up to the inner width.
 */
export const resolveSplit = (
  wide: boolean,
  innerWidth: number,
  gap: number
): PageSplit => {
  const width = Number.isFinite(innerWidth) ? Math.max(0, innerWidth) : 0;
  if (!wide) return { split: false, columnWidth: width };
  if (width < SPLIT_MIN_INNER_WIDTH) {
    return { split: false, columnWidth: Math.min(width, SINGLE_COLUMN_MAX_WIDTH) };
  }
  const safeGap = Number.isFinite(gap) ? Math.max(0, gap) : 0;
  const sideWidth = Math.round(
    Math.min(
      SIDE_COLUMN_MAX_WIDTH,
      Math.max(SIDE_COLUMN_MIN_WIDTH, width * SIDE_COLUMN_SHARE)
    )
  );
  return { split: true, mainWidth: width - safeGap - sideWidth, sideWidth };
};

/**
 * Width for a chart drawn inside a card. On phones charts are capped
 * (`max`) because a card is only ever phone-wide. In the wide desktop
 * layout a card can be several times that, and a capped chart sat as a
 * small island in the middle of it, so the cap lifts and the chart fills
 * the card. `areaWidth - inset` is the room the card leaves for it.
 */
export const resolveChartWidth = (
  areaWidth: number,
  inset: number,
  min: number,
  max: number,
  wide: boolean
): number => {
  const room = Number.isFinite(areaWidth) ? areaWidth - inset : min;
  return Math.max(min, wide ? room : Math.min(max, room));
};

/** Gap between a bottom toast and the edges of the area it sits in. */
export const TOAST_EDGE_GAP = 16;

/**
 * Left and right offsets, from the window edges, for a bar pinned to the
 * bottom of the app (the undo bar, the tip prompt). They are drawn at the
 * app root, over everything, so they are measured against the window. On
 * phones and narrow windows: the phone's 16px either side. In the wide
 * layout: clear of the sidebar, centred on the page area and no wider than
 * a sheet - a one-line message stretched across a desktop monitor is hard
 * to read and its Undo button ends up far from the eye.
 */
export const resolveToastInsets = (
  layout: WideLayout,
  windowWidth: number
): { left: number; right: number } => {
  const width = Number.isFinite(windowWidth) ? Math.max(0, windowWidth) : 0;
  if (!layout.wide) return { left: TOAST_EDGE_GAP, right: TOAST_EDGE_GAP };
  const areaWidth = Math.max(0, width - layout.railWidth);
  const barWidth = Math.max(0, Math.min(areaWidth - 2 * TOAST_EDGE_GAP, SHEET_MAX_WIDTH));
  const left = Math.round(layout.railWidth + (areaWidth - barWidth) / 2);
  return { left, right: Math.max(0, width - left - barWidth) };
};
