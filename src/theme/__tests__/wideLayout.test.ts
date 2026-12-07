/**
 * Wide-window layout rules: phones and tablets never change, the desktop
 * page never exceeds the window or its caps, and a page only splits into
 * two columns when both get a usable width.
 */
import {
  CONTENT_MAX_WIDTH,
  SHEET_MAX_WIDTH,
  SIDEBAR_WIDTH,
  SIDE_COLUMN_MAX_WIDTH,
  SIDE_COLUMN_MIN_WIDTH,
  SINGLE_COLUMN_MAX_WIDTH,
  SPLIT_MIN_INNER_WIDTH,
  WIDE_MIN_WINDOW_WIDTH,
  resolveChartWidth,
  resolveSplit,
  resolveWideLayout,
  resolveToastInsets,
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

  it("switches to the sidebar and page at the breakpoint", () => {
    expect(resolveWideLayout(true, WIDE_MIN_WINDOW_WIDTH)).toEqual({
      wide: true,
      railWidth: SIDEBAR_WIDTH,
      contentWidth: WIDE_MIN_WINDOW_WIDTH - SIDEBAR_WIDTH,
      sheetWidth: SHEET_MAX_WIDTH,
    });
  });

  it("gives the page the rest of an ordinary desktop window", () => {
    expect(resolveWideLayout(true, 1440).contentWidth).toBe(1440 - SIDEBAR_WIDTH);
  });

  it("caps the page in a very wide window", () => {
    expect(resolveWideLayout(true, 3840)).toEqual({
      wide: true,
      railWidth: SIDEBAR_WIDTH,
      contentWidth: CONTENT_MAX_WIDTH,
      sheetWidth: SHEET_MAX_WIDTH,
    });
  });

  it("never hands out more width than the window has", () => {
    for (let width = WIDE_MIN_WINDOW_WIDTH; width <= 4000; width += 37) {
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

describe("resolveSplit", () => {
  it("is one full-width column when not wide (phones)", () => {
    for (const width of [320, 390, 1200]) {
      expect(resolveSplit(false, width, 20)).toEqual({ split: false, columnWidth: width });
    }
  });

  it("caps a single column in a medium desktop window", () => {
    expect(resolveSplit(true, 700, 20)).toEqual({ split: false, columnWidth: 700 });
    expect(resolveSplit(true, SPLIT_MIN_INNER_WIDTH - 1, 20)).toEqual({
      split: false,
      columnWidth: SINGLE_COLUMN_MAX_WIDTH,
    });
  });

  it("splits at the threshold with both columns usable", () => {
    const layout = resolveSplit(true, SPLIT_MIN_INNER_WIDTH, 20);
    expect(layout.split).toBe(true);
    if (!layout.split) return;
    expect(layout.sideWidth).toBeGreaterThanOrEqual(SIDE_COLUMN_MIN_WIDTH);
    expect(layout.mainWidth).toBeGreaterThanOrEqual(layout.sideWidth);
  });

  it("fills exactly the width given, gap included", () => {
    for (let width = SPLIT_MIN_INNER_WIDTH; width <= 1400; width += 23) {
      const layout = resolveSplit(true, width, 24);
      if (!layout.split) throw new Error("expected a split");
      expect(layout.mainWidth + 24 + layout.sideWidth).toBe(width);
      expect(layout.sideWidth).toBeLessThanOrEqual(SIDE_COLUMN_MAX_WIDTH);
      expect(layout.sideWidth).toBeGreaterThanOrEqual(SIDE_COLUMN_MIN_WIDTH);
    }
  });

  it("treats nonsense widths and gaps as zero", () => {
    expect(resolveSplit(true, Number.NaN, 20)).toEqual({ split: false, columnWidth: 0 });
    const layout = resolveSplit(true, 1000, Number.NaN);
    if (!layout.split) throw new Error("expected a split");
    expect(layout.mainWidth + layout.sideWidth).toBe(1000);
  });
});

describe("resolveChartWidth", () => {
  it("keeps the phone cap when not wide", () => {
    expect(resolveChartWidth(390, 68, 240, 320, false)).toBe(320 - 0);
    expect(resolveChartWidth(300, 68, 240, 320, false)).toBe(240);
    expect(resolveChartWidth(360, 68, 240, 320, false)).toBe(292);
  });

  it("fills the card on a wide page", () => {
    expect(resolveChartWidth(900, 68, 240, 320, true)).toBe(832);
  });

  it("never goes below the minimum", () => {
    expect(resolveChartWidth(100, 68, 240, 320, true)).toBe(240);
    expect(resolveChartWidth(Number.NaN, 68, 240, 320, true)).toBe(240);
  });
});

describe("resolveToastInsets", () => {
  it("keeps the phone margins when not wide", () => {
    expect(resolveToastInsets(resolveWideLayout(false, 1400), 1400)).toEqual({ left: 16, right: 16 });
    expect(resolveToastInsets(resolveWideLayout(true, 800), 800)).toEqual({ left: 16, right: 16 });
  });

  it("sits clear of the sidebar, centred on the page area, at most a sheet wide", () => {
    for (const width of [900, 1100, 1400, 1920, 3840]) {
      const { left, right } = resolveToastInsets(resolveWideLayout(true, width), width);
      const barWidth = width - left - right;
      expect(left).toBeGreaterThanOrEqual(SIDEBAR_WIDTH + 16);
      expect(right).toBeGreaterThanOrEqual(16);
      expect(barWidth).toBeLessThanOrEqual(SHEET_MAX_WIDTH);
      expect(Math.abs(left - SIDEBAR_WIDTH - right)).toBeLessThanOrEqual(1);
    }
  });
});
