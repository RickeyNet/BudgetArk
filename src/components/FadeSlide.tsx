/**
 * BudgetArk - Fade + slide content transition
 * File: src/components/FadeSlide.tsx
 *
 * The Insights sheet swaps whole pages inside ONE Modal (Month / Year,
 * report → category → entries) because a second Modal is the iOS
 * silent-present failure. Swapping content in place with no motion reads
 * as a glitch, so this wrapper replays a short fade-and-slide every time
 * `transitionKey` changes: forward pages arrive from the right, back from
 * the left, "rise" lifts gently, "fade" only fades.
 *
 * Runs on the native driver (opacity + transform only) and does nothing
 * when the OS Reduce Motion setting is on.
 */

import React, { useLayoutEffect, useRef } from "react";
import { Animated, Easing, useAnimatedValue, type StyleProp, type ViewStyle } from "react-native";
import { useReduceMotion } from "../hooks/useReduceMotion";

export type FadeSlideDirection = "forward" | "back" | "rise" | "fade";

interface FadeSlideProps {
  /** A change replays the transition. */
  transitionKey: string;
  direction?: FadeSlideDirection;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

const DURATION_MS = 240;
const SLIDE_PX = 28;
const RISE_PX = 10;

const FadeSlide: React.FC<FadeSlideProps> = ({
  transitionKey,
  direction = "fade",
  style,
  children,
}) => {
  const reduceMotion = useReduceMotion();
  // useAnimatedValue instead of useRef(new Animated.Value()).current so no
  // ref is read during render.
  const progress = useAnimatedValue(1);
  const isFirstRender = useRef(true);

  // Layout effect, so the new content never paints one frame at full
  // opacity before the transition starts.
  useLayoutEffect(() => {
    // The first mount appears with its parent (the Modal's own slide);
    // only later key changes animate.
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
    // direction is read at the moment the key changes; it must not
    // retrigger the animation on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transitionKey, reduceMotion]);

  const offset =
    direction === "forward" ? SLIDE_PX : direction === "back" ? -SLIDE_PX : 0;
  const transform =
    direction === "rise"
      ? [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [RISE_PX, 0],
            }),
          },
        ]
      : [
          {
            translateX: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [offset, 0],
            }),
          },
        ];

  return (
    <Animated.View style={[style, { opacity: progress, transform }]}>
      {children}
    </Animated.View>
  );
};

export default FadeSlide;
