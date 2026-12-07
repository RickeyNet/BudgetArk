/**
 * BudgetArk - Window size as the app sees it (desktop / web)
 * File: src/platform/web/windowDimensions.ts
 *
 * Replaces `useWindowDimensions` for the app's own code on desktop. It
 * reports the size of the box the calling component draws in: the screen
 * column or the sheet column in a wide window (see theme/drawingArea.tsx),
 * otherwise the window itself. Charts and pagers that size themselves
 * from "the window width" then fit their column with no changes of their
 * own. Everything else (scale, fontScale) is the real window's.
 */

import { useContext } from "react";
// The package root, not "react-native": that name resolves to this folder.
import { useWindowDimensions as useRealWindowDimensions } from "react-native-web";
import { DrawingAreaContext } from "../../theme/drawingArea";

export const useWindowDimensions = (): {
  width: number;
  height: number;
  scale: number;
  fontScale: number;
} => {
  const real = useRealWindowDimensions();
  const area = useContext(DrawingAreaContext);
  return area ? { ...real, width: area.width, height: area.height } : real;
};

export default useWindowDimensions;
