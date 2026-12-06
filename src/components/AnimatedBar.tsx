/**
 * BudgetArk - Animated proportion bar
 * File: src/components/AnimatedBar.tsx
 *
 * The thin "how big is this compared with the biggest" bar used by the
 * yearly Insights lists. It grows from the left when it appears and glides
 * to its new length when the value changes (a month filter, a year
 * switch), so a list re-ranking is something you can follow rather than a
 * jump. The fill is a full-width rounded bar slid in from the left and
 * clipped by the track - scaling it instead would squash its rounded end.
 * Native driver; instant under Reduce Motion.
 */

import React, { useEffect, useState } from "react";
import { Animated, Easing, useAnimatedValue, StyleSheet, View } from "react-native";
import { useReduceMotion } from "../hooks/useReduceMotion";

interface AnimatedBarProps {
  /** 0-100. */
  percent: number;
  color: string;
  trackColor: string;
  height?: number;
}

const AnimatedBar: React.FC<AnimatedBarProps> = ({
  percent,
  color,
  trackColor,
  height = 6,
}) => {
  const reduceMotion = useReduceMotion();
  const target = Math.max(0, Math.min(100, percent)) / 100;
  // useAnimatedValue instead of useRef(new Animated.Value()).current so no
  // ref is read during render.
  const scale = useAnimatedValue(0);
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    if (reduceMotion) {
      scale.setValue(target);
      return;
    }
    const animation = Animated.timing(scale, {
      toValue: target,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, scale, target]);

  return (
    <View
      style={[
        styles.track,
        { height, borderRadius: height / 2, backgroundColor: trackColor },
      ]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            borderRadius: height / 2,
            backgroundColor: color,
            // Hidden until the track is measured, so it can't flash full.
            opacity: trackWidth > 0 ? 1 : 0,
            transform: [
              {
                translateX: scale.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-trackWidth, 0],
                }),
              },
            ],
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  track: {
    overflow: "hidden",
  },
  fill: {
    width: "100%",
    height: "100%",
  },
});

export default AnimatedBar;
