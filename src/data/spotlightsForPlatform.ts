/**
 * BudgetArk - Spotlights for this platform
 * File: src/data/spotlightsForPlatform.ts
 *
 * The feature carousel, the NEW badges and the Feature guide read their
 * spotlights from here, so the desktop app never advertises a phone-only
 * feature (reminder notifications) it cannot offer. The list and the filter
 * are pure and tested in featureSpotlights.ts; this file only picks by
 * platform, which Jest cannot import. Seen/acked ids are untouched: a
 * spotlight left out here is simply never shown.
 */

import { Platform } from "react-native";
import { FEATURE_SPOTLIGHTS, withoutPhoneOnlySpotlights } from "./featureSpotlights";

export const SPOTLIGHTS =
  Platform.OS === "web" ? withoutPhoneOnlySpotlights(FEATURE_SPOTLIGHTS) : FEATURE_SPOTLIGHTS;
