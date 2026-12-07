/**
 * BudgetArk - Tour for this platform
 * File: src/data/tourForPlatform.ts
 *
 * The guided tour and the Feature guide read their steps from here, not
 * from COACHMARKS directly, so the desktop app does not walk a new user
 * through a phone-only feature (the Android home-screen widget). The
 * content and the filter are pure and tested in coachmarkContent.ts; this
 * file only picks by platform, which Jest cannot import.
 */

import { Platform } from "react-native";
import {
  COACHMARKS,
  countCoachmarkSteps,
  withoutPhoneOnlySteps,
} from "./coachmarkContent";

export const TOUR = Platform.OS === "web" ? withoutPhoneOnlySteps(COACHMARKS) : COACHMARKS;

/** Tips in this platform's tour, as onboarding offers it. */
export const tourTipCount = (): number => countCoachmarkSteps(TOUR);
