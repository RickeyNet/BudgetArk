/**
 * BudgetArk - Desktop sidebar order
 * File: src/navigation/sidebarOrder.ts
 *
 * The phone's bottom bar puts the Bridge in the middle, under the thumb.
 * A desktop sidebar reads top to bottom, so the overview comes first and
 * the settings-like Profile tab is pinned to the bottom, apart from the
 * places money is tracked. Only the drawing order changes: the route keys
 * and the navigator's own order are the phone's.
 *
 * Pure so the ordering is tested; a tab this list does not know about
 * (one added later) still shows, after the known ones, instead of
 * silently vanishing from the desktop app.
 */

export const SIDEBAR_MAIN_ORDER = ["Bridge", "Budget", "DebtTracker", "Utilities"] as const;
export const SIDEBAR_BOTTOM_ORDER = ["Profile"] as const;

export const sidebarSections = <Name extends string>(
  routeNames: readonly Name[]
): { main: Name[]; bottom: Name[] } => {
  const present = new Set(routeNames);
  const bottomKnown = new Set<string>(SIDEBAR_BOTTOM_ORDER);
  const mainKnown = new Set<string>(SIDEBAR_MAIN_ORDER);
  const main = SIDEBAR_MAIN_ORDER.filter((name) => present.has(name as Name)) as string[] as Name[];
  const unknown = routeNames.filter((name) => !mainKnown.has(name) && !bottomKnown.has(name));
  const bottom = SIDEBAR_BOTTOM_ORDER.filter((name) => present.has(name as Name)) as string[] as Name[];
  return { main: [...main, ...unknown], bottom };
};
