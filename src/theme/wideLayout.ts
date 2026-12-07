/**
 * BudgetArk - Wide-window layout rules
 * File: src/theme/wideLayout.ts
 *
 * The phone layout is one full-width column with tabs along the bottom.
 * Stretched across a desktop window that is unusable: cards a metre wide,
 * calendar cells the size of a hand. On the desktop app, once the window is
 * wide enough, the tabs move to a rail down the left edge, each screen
 * becomes a centred column of readable width, and pop-up sheets become a
 * centred column too.
 *
 * This file is the arithmetic only, so it can be tested: given "is this the
 * desktop app" and a window width, how wide is each part. Phones and
 * tablets always get the answer "not wide" and are laid out exactly as
 * before - the wide layout is a desktop decision, not a screen-size one
 * (an iPad in landscape is wider than the breakpoint and must not change).
 */

/** Narrower than this, the desktop window keeps the phone layout. */
export const WIDE_MIN_WINDOW_WIDTH = 900;
/** Width of the tab rail on the left edge. */
export const SIDE_RAIL_WIDTH = 96;
/**
 * Widest a screen's content column gets. Deliberately not much wider than
 * a large phone: the cards and charts inside are designed (and capped) for
 * phone widths, and look sparse when stretched further.
 */
export const CONTENT_MAX_WIDTH = 760;
/** Widest a pop-up sheet or dialog gets. */
export const SHEET_MAX_WIDTH = 600;

/**
 * `nativeID` for a Modal that must keep the whole window on desktop instead
 * of the centred sheet column: overlays that point at things elsewhere on
 * screen (the coachmark spotlight). Has no effect on phones.
 */
export const FULL_WINDOW_MODAL_ID = "budgetark-full-window-modal";

export type WideLayout = {
  /** True when the rail + centred column layout applies. */
  wide: boolean;
  /** Width taken by the tab rail (0 when the tabs are along the bottom). */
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
    railWidth: SIDE_RAIL_WIDTH,
    contentWidth: Math.min(width - SIDE_RAIL_WIDTH, CONTENT_MAX_WIDTH),
    sheetWidth: Math.min(width, SHEET_MAX_WIDTH),
  };
};
