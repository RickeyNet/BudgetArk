/**
 * BudgetArk - First-Run Hold
 * File: src/utils/firstRunHold.ts
 *
 * Decides when the app-level pop-ups (the automatic OTA check and its
 * "Update Ready" dialog, the "what's new" prompt, the feature-debut
 * carousel, the minimum-due prompt) may run. On a fresh install an OTA
 * check fired right after onboarding, and its dialog presented while the
 * guided walkthrough was switching tabs: the iOS mid-navigation Modal
 * failure, a stuck invisible window that froze every touch (a
 * user-reported bug). So the whole first-run sequence is quiet: nothing
 * app-level pops up until the walkthrough has ended.
 *
 * Pure logic so the release rules are covered by Jest; App.tsx owns the
 * state and the AppState listener.
 */

/**
 * - "tour": onboarding started the guided walkthrough; released when it ends.
 * - "resume": no walkthrough, but another first-run surface owns the screen
 *   (Build Your Ark's milestones); released the next time the app returns
 *   to the foreground.
 * - null: no hold.
 */
export type FirstRunHold = "tour" | "resume" | null;

export type OnboardingFinish = {
  openArkSetup?: boolean;
  /** false = the walkthrough was declined or setup skipped. */
  guidedTour?: boolean;
};

/** The hold that starts when onboarding completes. Mirrors App.tsx's tour choice. */
export const firstRunHoldAfterOnboarding = (options?: OnboardingFinish): FirstRunHold => {
  if (options?.openArkSetup) return "resume";
  if (options?.guidedTour === false) return null;
  return "tour";
};

export type TourState = {
  /** A chained walkthrough still has tabs to visit. */
  guidedTourActive: boolean;
  /** Some tab's coachmark overlay is on screen right now. */
  tourVisible: boolean;
};

/**
 * The hold after the tour state changes. "tour" ends only once the chain is
 * done AND no overlay is up, so the last tab's final step isn't interrupted.
 */
export const releaseHoldForTour = (hold: FirstRunHold, tour: TourState): FirstRunHold =>
  hold === "tour" && !tour.guidedTourActive && !tour.tourVisible ? null : hold;

/**
 * Returning to the foreground ends any first-run hold. This also caps the
 * "tour" hold: a walkthrough abandoned halfway can't hold updates back for
 * longer than the current session in the foreground.
 */
export const releaseHoldOnResume = (_hold: FirstRunHold): FirstRunHold => null;

/**
 * True when app-level pop-ups and the automatic update check may run.
 * App.tsx still waits a short settle delay plus runAfterInteractions after
 * this turns true before it presents anything, so the hand-off between two
 * tabs' overlays (a frame or two with neither shown) never opens a gap.
 */
export const isQuietForPrompts = (state: {
  onboardingComplete: boolean | null;
  hold: FirstRunHold;
  tourVisible: boolean;
}): boolean => state.onboardingComplete === true && state.hold === null && !state.tourVisible;
