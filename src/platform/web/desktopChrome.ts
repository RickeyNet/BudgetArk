/**
 * BudgetArk - Desktop page chrome (desktop / web)
 * File: src/platform/web/desktopChrome.ts
 *
 * Imported once for its side effect. A phone hides scroll bars; a desktop
 * browser engine draws wide, bright ones down every scrolling list, which
 * on the app's dark themes is the loudest thing on screen. This asks for
 * thin, neutral scroll bars that sit quietly on any theme.
 *
 * The rule is added through the stylesheet API rather than as inline text,
 * and uses a translucent grey so it needs no theme colour.
 */

const SCROLLBAR_RULE =
  "* { scrollbar-width: thin; scrollbar-color: rgba(128, 128, 128, 0.45) transparent; }";

if (typeof document !== "undefined") {
  const style = document.createElement("style");
  document.head.appendChild(style);
  style.sheet?.insertRule(SCROLLBAR_RULE);
}

export {};
