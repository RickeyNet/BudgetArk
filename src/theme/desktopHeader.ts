/**
 * BudgetArk - Desktop page header styles
 * File: src/theme/desktopHeader.ts
 *
 * Every tab screen opens with a centred title block under a status-bar
 * gap: right for a phone, odd at the top of a desktop page, where titles
 * sit top-left and the sidebar already shows the app's name. Screens
 * layer these over their own header styles when useWideScreen() is true,
 * so the phone header styles stay exactly as they were.
 */

import { StyleSheet } from "react-native";

/** Space above the title on a wide desktop page (no status bar to clear). */
export const DESKTOP_HEADER_TOP = 32;

export const desktopHeader = StyleSheet.create({
  /** The title block: top-left, with room below before the first card. */
  section: {
    paddingTop: DESKTOP_HEADER_TOP,
    paddingBottom: 20,
    alignItems: "flex-start",
  },
  /** Title and subtitle text. */
  text: {
    textAlign: "left",
  },
  /** The small app-name line above the title: the sidebar shows it. */
  brandLine: {
    display: "none",
  },
});
