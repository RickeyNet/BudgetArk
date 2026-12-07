/**
 * BudgetArk - Tab bar layout tests
 * File: src/navigation/__tests__/tabBarLayout.test.ts
 *
 * The floating add button must clear the bottom tab bar on phones, and must
 * not leave a tab bar's worth of empty space under it when the desktop
 * app's wide window has moved the tabs to the side rail.
 */

import { FAB_GAP, TAB_BAR_BASE_HEIGHT, fabBottomOffset } from "../tabBarLayout";

describe("fabBottomOffset", () => {
  it("clears the tab bar and the safe-area inset by default (phones)", () => {
    expect(fabBottomOffset(0)).toBe(TAB_BAR_BASE_HEIGHT + FAB_GAP);
    expect(fabBottomOffset(34)).toBe(TAB_BAR_BASE_HEIGHT + 34 + FAB_GAP);
    expect(fabBottomOffset(34, true)).toBe(fabBottomOffset(34));
  });

  it("sits one gap above the bottom edge when the tabs are at the side", () => {
    expect(fabBottomOffset(0, false)).toBe(FAB_GAP);
    expect(fabBottomOffset(10, false)).toBe(10 + FAB_GAP);
  });
});
