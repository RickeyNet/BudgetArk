/**
 * BudgetArk - Drawing area
 * File: src/theme/drawingArea.tsx
 *
 * Charts, pagers and confetti size themselves from "the window width",
 * which on a phone is the width they have to draw in. On the desktop app
 * that stops being true: a screen is a centred column inside a wider
 * window, and a sheet is a narrower column still (see wideLayout.ts).
 *
 * This context carries the size of the box the current subtree really
 * draws in. On desktop, `useWindowDimensions` reads it (see
 * platform/web/reactNative.ts), so the same chart code gets the right
 * width without knowing about columns. On phones nothing provides it and
 * nothing reads it.
 */

import React, { createContext, useMemo } from "react";

export type DrawingAreaSize = { width: number; height: number };

/** null = the whole window. */
export const DrawingAreaContext = createContext<DrawingAreaSize | null>(null);

export const DrawingArea: React.FC<{
  width: number;
  height: number;
  children: React.ReactNode;
}> = ({ width, height, children }) => {
  const value = useMemo(() => ({ width, height }), [width, height]);
  return (
    <DrawingAreaContext.Provider value={value}>
      {children}
    </DrawingAreaContext.Provider>
  );
};
