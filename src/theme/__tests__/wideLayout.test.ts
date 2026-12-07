/**
 * Wide-window layout rules: phones and tablets never change, and the
 * desktop columns never exceed the window or their caps.
 */
import {
  CONTENT_MAX_WIDTH,
  SHEET_MAX_WIDTH,
  SIDE_RAIL_WIDTH,
  WIDE_MIN_WINDOW_WIDTH,
  resolveWideLayout,
} from "../wideLayout";

describe("resolveWideLayout", () => {
  it("leaves phones and tablets alone at every width", () => {
    for (const width of [320, 390, 768, 1024, 1366, 2732]) {
      expect(resolveWideLayout(false, width)).toEqual({
        wide: false,
        railWidth: 0,
        contentWidth: width,
        sheetWidth: width,
      });
    }
  });

  it("keeps the phone layout in a narrow desktop window", () => {
    expect(resolveWideLayout(true, 380)).toEqual({
      wide: false,
      railWidth: 0,
      contentWidth: 380,
      sheetWidth: 380,
    });
    expect(resolveWideLayout(true, WIDE_MIN_WINDOW_WIDTH - 1).wide).toBe(false);
  });

  it("switches to the rail and columns at the breakpoint", () => {
    expect(resolveWideLayout(true, WIDE_MIN_WINDOW_WIDTH)).toEqual({
      wide: true,
      railWidth: SIDE_RAIL_WIDTH,
      contentWidth: Math.min(
        WIDE_MIN_WINDOW_WIDTH - SIDE_RAIL_WIDTH,
        CONTENT_MAX_WIDTH
      ),
      sheetWidth: SHEET_MAX_WIDTH,
    });
  });

  it("caps the columns in a very wide window", () => {
    expect(resolveWideLayout(true, 2560)).toEqual({
      wide: true,
      railWidth: SIDE_RAIL_WIDTH,
      contentWidth: CONTENT_MAX_WIDTH,
      sheetWidth: SHEET_MAX_WIDTH,
    });
  });

  it("never hands out more width than the window has", () => {
    for (let width = WIDE_MIN_WINDOW_WIDTH; width <= 2000; width += 37) {
      const layout = resolveWideLayout(true, width);
      expect(layout.railWidth + layout.contentWidth).toBeLessThanOrEqual(width);
      expect(layout.sheetWidth).toBeLessThanOrEqual(width);
    }
  });

  it("treats a missing or nonsense width as zero, not wide", () => {
    for (const width of [Number.NaN, -5, Number.NEGATIVE_INFINITY]) {
      expect(resolveWideLayout(true, width)).toEqual({
        wide: false,
        railWidth: 0,
        contentWidth: 0,
        sheetWidth: 0,
      });
    }
    expect(resolveWideLayout(true, Number.POSITIVE_INFINITY).wide).toBe(false);
  });
});
