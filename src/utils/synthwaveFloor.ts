/**
 * BudgetArk - Synthwave floor size
 * File: src/utils/synthwaveFloor.ts
 *
 * The Synthwave theme's floor grid (components/SynthwaveGrid.tsx) is drawn
 * FLOOR_HEIGHT units tall and scaled to its strip's height. On a phone the
 * strip shows the middle of a 600-unit floor, where the lines visibly meet.
 * Stretched across a wide desktop window the same floor zooms in until the
 * vanishing point is off screen and only a few huge tiles remain, so the
 * floor is widened to the window instead. Pure so Jest can pin it.
 */

/** Height of the drawing in viewBox units. */
export const FLOOR_HEIGHT = 350;
/** Floor width on a phone, and the least it is ever drawn at. */
export const PHONE_FLOOR_WIDTH = 600;
/** Distance between the floor's lines where they meet the bottom edge. */
export const FLOOR_SPACING = 30;

/**
 * Floor width, in viewBox units, for a strip of the given size in pixels:
 * enough to span it at the phone's scale, never narrower than the phone
 * floor, and a whole number of tiles either side of the centre line.
 * Unmeasured (zero) strips get the phone floor.
 */
export const floorWidth = (stripWidth: number, stripHeight: number): number => {
  if (!(stripWidth > 0) || !(stripHeight > 0)) return PHONE_FLOOR_WIDTH;
  const needed = (stripWidth * FLOOR_HEIGHT) / stripHeight;
  if (needed <= PHONE_FLOOR_WIDTH) return PHONE_FLOOR_WIDTH;
  return Math.ceil(needed / (2 * FLOOR_SPACING)) * 2 * FLOOR_SPACING;
};
