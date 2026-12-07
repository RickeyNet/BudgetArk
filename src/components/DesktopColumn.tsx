/**
 * BudgetArk - Desktop Column
 * File: src/components/DesktopColumn.tsx
 *
 * Wraps a full-screen view that lives outside the tab navigator (the
 * onboarding flow) so that, in a wide desktop window, it is a centred
 * column of readable width instead of a phone layout stretched edge to
 * edge. The tab screens get the same treatment from AppNavigator.
 *
 * On phones and tablets this renders its children and nothing else.
 */

import React from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { useTheme } from "../theme/ThemeProvider";
import { DrawingArea } from "../theme/drawingArea";
import { SINGLE_COLUMN_MAX_WIDTH, resolveWideLayout } from "../theme/wideLayout";

const DesktopColumn: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== "web") return <>{children}</>;

  // No sidebar here, so the column may use its share too.
  const { wide } = resolveWideLayout(true, width);
  const columnWidth = wide ? Math.min(width, SINGLE_COLUMN_MAX_WIDTH) : width;
  return (
    <DrawingArea width={columnWidth} height={height}>
      <View style={[styles.backdrop, { backgroundColor: colors.bg }]}>
        <View style={[styles.column, wide && { maxWidth: columnWidth }]}>
          {children}
        </View>
      </View>
    </DrawingArea>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  column: {
    flex: 1,
    width: "100%",
    alignSelf: "center",
  },
});

export default DesktopColumn;
