/**
 * BudgetArk - Crash Recovery
 * File: src/utils/crashRecovery.ts
 *
 * Pure logic behind the crash screen (components/AppErrorBoundary). Before
 * it existed, any render error closed the app outright. "Try again"
 * re-mounts the crashed tree, which fixes a one-off error but just crashes
 * again when the cause is persistent. Counting recent crashes lets the
 * screen stop offering a retry that can't work and point at a full restart
 * instead.
 */

/** Crashes closer together than this count as the same run of failures. */
export const CRASH_LOOP_WINDOW_MS = 30 * 1000;

/** This many crashes inside the window means "Try again" isn't helping. */
export const CRASH_LOOP_THRESHOLD = 3;

/** Timestamps (ms) of recent crashes, oldest first. */
export type CrashHistory = readonly number[];

/** Adds a crash at `now`, dropping any that fell out of the window. */
export const recordCrash = (history: CrashHistory, now: number): CrashHistory => [
  ...history.filter((at) => now - at < CRASH_LOOP_WINDOW_MS && at <= now),
  now,
];

/** True when retrying in place has stopped working. */
export const isCrashLoop = (history: CrashHistory): boolean =>
  history.length >= CRASH_LOOP_THRESHOLD;
