/**
 * BudgetArk - Synthwave floor size tests
 * File: src/utils/__tests__/synthwaveFloor.test.ts
 */

import {
  FLOOR_HEIGHT,
  FLOOR_SPACING,
  PHONE_FLOOR_WIDTH,
  floorWidth,
} from "../synthwaveFloor";

describe("floorWidth", () => {
  it("keeps the phone floor on phones and before the first layout", () => {
    expect(floorWidth(400, 380)).toBe(PHONE_FLOOR_WIDTH);
    expect(floorWidth(430, 420)).toBe(PHONE_FLOOR_WIDTH);
    expect(floorWidth(0, 0)).toBe(PHONE_FLOOR_WIDTH);
    expect(floorWidth(1400, 0)).toBe(PHONE_FLOOR_WIDTH);
  });

  it("widens to cover a wide window at the phone's scale", () => {
    const width = floorWidth(1400, 405);
    expect(width).toBeGreaterThanOrEqual((1400 * FLOOR_HEIGHT) / 405);
    expect(width - (1400 * FLOOR_HEIGHT) / 405).toBeLessThan(2 * FLOOR_SPACING);
  });

  it("is a whole number of tiles either side of the centre", () => {
    for (const [w, h] of [[1400, 405], [1920, 486], [801, 300], [3840, 972]]) {
      expect((floorWidth(w, h) / 2) % FLOOR_SPACING).toBe(0);
    }
  });
});
