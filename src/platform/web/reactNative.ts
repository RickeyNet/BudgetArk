/**
 * BudgetArk - react-native additions for web
 * File: src/platform/web/reactNative.ts
 *
 * On the web platform Metro resolves the app's own `react-native` imports
 * to this file (see metro.config.js): everything react-native-web provides,
 * plus the newer React Native APIs it has not caught up with and the app
 * already uses. Adding the gap here keeps the ~40 call sites unchanged and
 * identical on phones.
 */

import { useState } from "react";
// The package root, not "react-native": that name resolves back to this file.
import { Animated } from "react-native-web";

export * from "react-native-web";

/**
 * React Native 0.71+ hook: one Animated.Value for the life of the
 * component. Lazy state initialiser rather than a ref so the value is
 * created exactly once and never read from a ref during render.
 */
export const useAnimatedValue = (
  initialValue: number,
  config?: { useNativeDriver: boolean }
) => {
  const [value] = useState(() => new Animated.Value(initialValue, config));
  return value;
};
