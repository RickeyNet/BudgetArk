/**
 * BudgetArk - Reduce Motion preference
 * File: src/hooks/useReduceMotion.ts
 *
 * Page and chart transitions are decoration; someone who turned on the
 * OS "Reduce Motion" setting asked not to get them. Animated components
 * read this and jump straight to their end state instead. Starts false and
 * corrects itself once the OS answers, then follows live changes.
 */

import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

export const useReduceMotion = (): boolean => {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      })
      .catch(() => {
        // Unknown preference: keep the default (animations on).
      });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion
    );
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
};
