/**
 * BudgetArk - Synthwave Grid Background
 * File: src/components/SynthwaveGrid.tsx
 *
 * Ambient background for the Synthwave theme: a perspective floor grid
 * drawn with react-native-svg. Rendered by AppNavigator's ambient switch
 * (see AMBIENT_BACKGROUND_THEMES) and hidden when background effects are
 * off.
 *
 * The drawing is 350 units tall and scaled to the strip's height. A phone
 * strip shows the middle of a 600-unit-wide floor, where the lines visibly
 * converge. A wide desktop window would stretch those same 600 units across
 * it, so the floor zooms in and the vanishing point falls off the top: the
 * floor is widened instead (more lines at the same spacing), and every
 * window shows the phone's perspective.
 */

import React, { useCallback, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { FLOOR_HEIGHT as H, FLOOR_SPACING as SPACING, floorWidth } from "../utils/synthwaveFloor";

interface SynthwaveGridProps {
  color?: string;
}

/**
 * Retro synthwave floor grid with perspective convergence.
 * Square tiles that recede toward a horizon vanishing point.
 * No gradient overlay - just the lines.
 */
const SynthwaveGrid: React.FC<SynthwaveGridProps> = ({
  color = "#c44a90",
}) => {
  const [strip, setStrip] = useState({ width: 0, height: 0 });
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStrip((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);
  const W = floorWidth(strip.width, strip.height);

  const gridLines = useMemo(() => {
    const lines: React.ReactElement[] = [];
    const vanishX = W / 2;
    const vanishY = 0;
    const opacity = 0.2;

    // Vertical lines converging to vanishing point. A line's angle depends
    // only on its distance from the centre, so a wider floor keeps the
    // phone's lines and adds more further out.
    const vCount = W / SPACING;
    for (let i = 0; i <= vCount; i++) {
      const bottomX = i * SPACING;
      const topX = vanishX + (bottomX - vanishX) * 0.05;
      lines.push(
        <Line
          key={`v-${i}`}
          x1={topX}
          y1={vanishY}
          x2={bottomX}
          y2={H}
          stroke={color}
          strokeWidth={0.8}
          opacity={opacity * 0.7}
        />
      );
    }

    // Horizontal lines with perspective spacing (quadratic)
    const rows = 14;
    for (let i = 1; i <= rows; i++) {
      const t = i / rows;
      const y = vanishY + t * t * H;
      const rowOpacity = opacity * (0.2 + 0.8 * t);
      lines.push(
        <Line
          key={`h-${i}`}
          x1={0}
          y1={y}
          x2={W}
          y2={y}
          stroke={color}
          strokeWidth={0.8}
          opacity={rowOpacity}
        />
      );
    }

    return lines;
  }, [color, W]);

  return (
    <View style={styles.container} pointerEvents="none" onLayout={onLayout}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        {gridLines}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "45%",
  },
});

export default React.memo(SynthwaveGrid);
