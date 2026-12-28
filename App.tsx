/**
 * BudgetArk - App Root
 * File: App.tsx
 *
 * The app's root component. Owns the provider stack (order is load-bearing:
 * Language above everything visual, Theme depending on SurfaceStyle and
 * BackgroundEffects above it), the onboarding gate, the app-lock gate, the
 * navigation container with its root-mounted Hosts (reminders, quick-add deep
 * link), the OTA update check and its "Update ready" dialog, and the launch
 * tasks deferred past first paint (auto-backup, receipt-photo sweep).
 */

import "react-native-get-random-values";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
// Side-effect: clamps the OS font-scale multiplier app-wide. Must run before
// any <Text>/<TextInput> renders, so keep it among the top imports.
import "./src/theme/fontScalingPolicy";
// Side-effect: initializes i18next with the bundled translations (sync, no
// network). Must run before any screen renders so t() never sees a bare key.
import "./src/i18n";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import {
  View,
  ActivityIndicator,
  StyleSheet,
  AppState,
  InteractionManager,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  NativeModules,
  Platform,
  Linking,
} from "react-native";
import ConfirmHost from "./src/components/ConfirmHost";

import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Updates from "expo-updates";
import AppNavigator from "./src/navigation/AppNavigator";
import OnboardingScreen, { type OnboardingCompleteOptions } from "./src/screens/OnboardingScreen";
import AppLockGate from "./src/components/AppLockGate";
import DesktopColumn from "./src/components/DesktopColumn";
import DebtDueReminderHost from "./src/components/DebtDueReminderHost";
import TrackingReminderHost from "./src/components/TrackingReminderHost";
import CardKeepAliveReminderHost from "./src/components/CardKeepAliveReminderHost";
import PaymentReminderHost from "./src/components/PaymentReminderHost";
import CardFeeReminderHost from "./src/components/CardFeeReminderHost";
import QuickAddLinkHost from "./src/components/QuickAddLinkHost";
import SynthwaveGrid from "./src/components/SynthwaveGrid";
import { LanguageProvider } from "./src/i18n/LanguageProvider";
import { useTranslation } from "react-i18next";
import { BackgroundEffectsProvider } from "./src/theme/BackgroundEffectsProvider";
import { SurfaceStyleProvider } from "./src/theme/SurfaceStyleProvider";
import { ThemeProvider, useTheme } from "./src/theme/ThemeProvider";
import { DensityProvider } from "./src/theme/DensityProvider";
import { CurrencyProvider } from "./src/currency/CurrencyProvider";
import { CoachmarksProvider, useCoachmarks } from "./src/onboarding/CoachmarksProvider";
import { CoachmarkAnchorProvider } from "./src/onboarding/CoachmarkAnchorContext";
import { OnboardingGateProvider } from "./src/onboarding/OnboardingGateContext";
import { AchievementsProvider } from "./src/achievements/AchievementsProvider";
import { CustomCategoriesProvider } from "./src/categories/CustomCategoriesProvider";
import { PeopleProvider } from "./src/people/PeopleProvider";
import { ConnectionsProvider } from "./src/connections/ConnectionsProvider";
import { UndoProvider } from "./src/undo/UndoProvider";
import { TipJarProvider } from "./src/tipjar/TipJarProvider";
import { getOrCreateUser } from "./src/storage/userStorage";
import { repairDuplicateMinimumDuePayments } from "./src/storage/debtStorage";
import { runAttachmentSweepIfDue } from "./src/services/attachments/attachmentSweepRunner";
import { runAutoBackupIfDue } from "./src/services/autoBackup/autoBackupRunner";
import {
  getLastSeenReleaseNotesVersion,
  setLastSeenReleaseNotesVersion,
  setOtaUpdateInstalled,
  consumeOtaUpdateInstalled,
} from "./src/storage/releaseNotesStorage";
import {
  getSeenSpotlightIds,
  markSpotlightsSeen,
  seedAllFeatureDebutsSeen,
} from "./src/storage/featureSpotlightStorage";
import {
  selectReplaySpotlights,
  selectUnseenSpotlights,
  type FeatureSpotlight,
} from "./src/data/featureSpotlights";
import { SPOTLIGHTS } from "./src/data/spotlightsForPlatform";
import FeatureSpotlightModal from "./src/components/FeatureSpotlightModal";
import { FeatureTourProvider } from "./src/components/FeatureTourContext";
import { CURRENT_APP_VERSION, RELEASE_NOTES, type ReleaseNote } from "./src/data/releaseNotes";
import type { RootTabParamList } from "./src/types";
import {
  getUpdatePreferences,
  setLastUpdateCheckAt,
} from "./src/storage/updatePreferencesStorage";
import { requestArkSetupPrompt } from "./src/storage/arkSetupStorage";
import { isUpdateSafe } from "./src/utils/versionGuard";
import { getPrivacyMode } from "./src/storage/privacyStorage";
import { getDesktopCaptureGuard } from "./src/platform/desktopCapture";
import {
  RELEASE_NOTES_GITHUB_URL,
  RELEASE_NOTES_WEBSITE_URL,
  countHiddenHighlights,
  resolveUpdateInfo,
  summarizeHighlight,
} from "./src/utils/updateReleaseNotes";
import { createUpdateChecker, type UpdateCheckOutcome } from "./src/utils/updateCheck";
import {
  firstRunHoldAfterOnboarding,
  isQuietForPrompts,
  releaseHoldForTour,
  releaseHoldOnResume,
  type FirstRunHold,
} from "./src/utils/firstRunHold";
import { UpdateCheckProvider } from "./src/components/UpdateCheckContext";
import {
  AppErrorBoundary,
  BareCrashFallback,
  ThemedCrashFallback,
} from "./src/components/AppErrorBoundary";

const FlagSecureModule = Platform.OS === "android" ? NativeModules.FlagSecureModule : null;
const ScreenGuardModule = Platform.OS === "ios" ? NativeModules.ScreenGuardModule : null;

/** How long the screen must stay quiet before an app-level pop-up presents. */
const PROMPT_SETTLE_MS = 600;

type UpdatePrompt = {
  message: string;
  createdAt?: string;
  runtimeVersion?: string;
  appVersion?: string;
  releaseNote?: ReleaseNote;
};

/**
 * App entry point.
 *
 * IMPORTANT:
 * - This file must have EXACTLY ONE default export.
 * - ThemeProvider wraps navigation so every screen/component can read the active theme.
 * - Conditionally shows onboarding on first launch
 */

/**
 * Inner app component that has access to theme context
 */
const AppContent: React.FC = () => {
  const { colors, themeId, backgroundEffectsEnabled } = useTheme();
  const { t } = useTranslation();
  const {
    startGuidedTour,
    skipAll: skipAllCoachmarks,
    guidedTourActive,
    tourVisible,
  } = useCoachmarks();
  const navigationRef = useMemo(() => createNavigationContainerRef<RootTabParamList>(), []);
  const [isOnboardingComplete, setIsOnboardingComplete] = useState<boolean | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<UpdatePrompt | null>(null);
  const [showReleaseNotesPrompt, setShowReleaseNotesPrompt] = useState(false);
  const [spotlightQueue, setSpotlightQueue] = useState<FeatureSpotlight[] | null>(null);
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const canCheckUpdates = !__DEV__ && Updates.isEnabled;
  const latestRelease = RELEASE_NOTES[0];

  /**
   * First-run quiet period (see utils/firstRunHold). After onboarding the
   * automatic OTA check and every app-level pop-up wait for the guided
   * walkthrough to end: an "Update Ready" dialog presented while the tour
   * switched tabs froze a fresh install (the iOS mid-navigation Modal
   * failure). Render-time release, same pattern as useValueChanged.
   */
  const [firstRunHold, setFirstRunHold] = useState<FirstRunHold>(null);
  const releasedHold = releaseHoldForTour(firstRunHold, { guidedTourActive, tourVisible });
  if (releasedHold !== firstRunHold) setFirstRunHold(releasedHold);

  const quietForPrompts = isQuietForPrompts({
    onboardingComplete: isOnboardingComplete,
    hold: firstRunHold,
    tourVisible,
  });

  /**
   * Pop-ups present only once the screen has stayed quiet for a moment and
   * any running navigation/animation has finished. The delay covers the
   * frame or two between one tab's coachmark hiding and the next one's
   * showing, and runAfterInteractions keeps a Modal from presenting
   * mid-navigation. Dropping back to "not settled" is immediate.
   */
  const [promptsSettled, setPromptsSettled] = useState(false);
  if (!quietForPrompts && promptsSettled) setPromptsSettled(false);
  useEffect(() => {
    if (!quietForPrompts) return;
    let task: { cancel: () => void } | null = null;
    const timer = setTimeout(() => {
      task = InteractionManager.runAfterInteractions(() => setPromptsSettled(true));
    }, PROMPT_SETTLE_MS);
    return () => {
      clearTimeout(timer);
      task?.cancel();
    };
  }, [quietForPrompts]);

  /** Coming back to the foreground ends any first-run hold (caps an abandoned tour). */
  useEffect(() => {
    if (firstRunHold === null) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setFirstRunHold((hold) => releaseHoldOnResume(hold));
    });
    return () => subscription.remove();
  }, [firstRunHold]);

  /**
   * A thrown read here means the user record EXISTS but couldn't be read
   * (DecryptionError, storage timeout on degraded/full flash) - a missing
   * record resolves to a fresh user instead of throwing. Treating that
   * error as "new user" used to re-run onboarding on every launch for
   * devices with failing storage, so it gets a retry screen instead.
   */
  const [startupError, setStartupError] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);

  /** Check onboarding status on mount (re-runs when Try Again bumps startupAttempt) */
  useEffect(() => {
    const checkOnboarding = async () => {
      try {
        const user = await getOrCreateUser();
        setStartupError(false);
        setIsOnboardingComplete(user.onboardingComplete);
      } catch (error) {
        if (__DEV__) console.error("Failed to load user:", error);
        setStartupError(true);
      }
    };
    void checkOnboarding();
  }, [startupAttempt]);

  /**
   * Launch-time data repair: collapse duplicate minimum-due payment rows
   * created when both paired phones confirmed the same "minimum due"
   * prompt before syncing (see debtPaymentDedupe). Cheap no-op on healthy
   * data; deferred past first paint like the update check below because it
   * decrypts debts + payments.
   */
  useEffect(() => {
    if (isOnboardingComplete !== true) return;
    const task = InteractionManager.runAfterInteractions(() => {
      repairDuplicateMinimumDuePayments().catch((error) => {
        if (__DEV__) console.error("Duplicate payment repair failed:", error);
      });
      // Receipt-photo orphan sweep (throttled to once/24h internally) - the
      // ONLY garbage collector for attachment files; see attachmentSweep.ts.
      void runAttachmentSweepIfDue();
      // Scheduled local auto-backup (weekly/monthly, due-ness derived from
      // the files themselves). After the repair above so a backup written
      // this launch captures repaired data.
      void runAutoBackupIfDue();
    });
    return () => task.cancel();
  }, [isOnboardingComplete]);

  /**
   * Re-shows the onboarding flow (used by Reset All Data and the Profile
   * screen's "Redo onboarding" row via OnboardingGateContext). Callers
   * persist the onboardingComplete=false flag themselves before invoking.
   */
  const restartOnboarding = useCallback(() => {
    setIsOnboardingComplete(false);
  }, []);

  const onboardingGate = useMemo(
    () => ({ restartOnboarding }),
    [restartOnboarding]
  );

  /** Handle onboarding completion */
  const handleOnboardingComplete = useCallback(async (options?: OnboardingCompleteOptions) => {
    try {
      if (options?.openArkSetup) {
        await requestArkSetupPrompt();
      }
    } catch (error) {
      if (__DEV__) console.error("Failed to request ark setup:", error);
    }
    try {
      // A fresh install must never get a "NEW!" debut for features that were
      // always there for this user. Await it: the spotlight check effect
      // fires as soon as the flag below flips.
      await seedAllFeatureDebutsSeen();
    } catch (error) {
      if (__DEV__) console.error("Failed to seed feature debuts:", error);
    }
    try {
      // Same reasoning as the debut seed: a fresh install has nothing "new" to
      // be told about. Await it - the release-notes check effect fires as soon
      // as the flag below flips, and the prompt would stack over the Bridge
      // tour. Own try/catch so one failed seed doesn't skip the other.
      await setLastSeenReleaseNotesVersion(CURRENT_APP_VERSION);
    } catch (error) {
      if (__DEV__) console.error("Failed to seed release notes version:", error);
    }
    // Onboarding flows straight into the guided walkthrough: the initial tab
    // (Bridge) fires its own tour on focus, and this queue chains the rest so
    // each tab auto-navigates after its last "Got it". Skipped when the user
    // chose Build Your Ark - the milestones modal owns the Debts tab's first
    // visit, and a spotlight presented over it would stack (the iOS
    // silent-present failure). Per-tab tips still fire as they explore.
    if (options?.guidedTour === false) {
      // Tour declined on the last step, or setup skipped outright. Clearing
      // the queue is not enough - every tab fires its own tips on first
      // focus - so mark the whole tour skipped. Awaited before the flag
      // flips so Bridge never mounts eligible; skipAll sets its in-memory
      // state before persisting, so a failed write still spares this
      // session. Profile > Help brings the tips back.
      try {
        await skipAllCoachmarks();
      } catch (error) {
        if (__DEV__) console.error("Failed to save tour opt-out:", error);
      }
    } else if (!options?.openArkSetup) {
      startGuidedTour(["DebtTracker", "Budget", "Utilities", "Profile"]);
    }
    // Set in the same batch as the flag below, so the update check effect
    // never sees onboarding complete without the hold.
    setFirstRunHold(firstRunHoldAfterOnboarding(options));
    setIsOnboardingComplete(true);
  }, [skipAllCoachmarks, startGuidedTour]);

  const formatDateTime = useCallback((iso?: string) => {
    if (!iso) return "Unknown";
    const parsed = Date.parse(iso);
    if (Number.isNaN(parsed)) return "Unknown";
    return new Date(parsed).toLocaleString();
  }, []);

  // The ONE update checker for the whole app (see utils/updateCheck.ts). The
  // automatic check below and the Settings "Check for Updates" row both go
  // through it, and only this component presents the "Update Ready" dialog -
  // two checkers with a dialog each is how the dialogs came to stack.
  const updateChecker = useMemo(
    () =>
      createUpdateChecker({
        getPreferences: getUpdatePreferences,
        setLastCheckedAt: setLastUpdateCheckAt,
        checkForUpdate: async () =>
          (await Updates.checkForUpdateAsync()) as { isAvailable: boolean; manifest?: unknown },
        fetchUpdate: async () => (await Updates.fetchUpdateAsync()) as { manifest?: unknown },
        resolveUpdate: (manifest) => resolveUpdateInfo(manifest, CURRENT_APP_VERSION),
        isSafe: (incomingRuntime) => isUpdateSafe(Updates.runtimeVersion ?? undefined, incomingRuntime),
        now: Date.now,
      }),
    []
  );

  const checkForUpdates = useCallback(
    async (source: "auto" | "manual"): Promise<UpdateCheckOutcome> => {
      if (!canCheckUpdates) return { status: "unavailable" };
      setIsCheckingUpdates(true);
      try {
        const outcome = await updateChecker.check(source);
        if (outcome.status === "ready") setPendingUpdate(outcome.update);
        return outcome;
      } finally {
        setIsCheckingUpdates(updateChecker.isChecking());
      }
    },
    [canCheckUpdates, updateChecker]
  );

  const runAutoUpdateCheck = useCallback(async () => {
    if (!quietForPrompts) return;
    const outcome = await checkForUpdates("auto");
    if (__DEV__) {
      if (outcome.status === "rejected") console.warn("Blocked OTA downgrade");
      if (
        outcome.status === "error" &&
        !outcome.message.includes("not supported in development builds") &&
        !outcome.message.includes("call to function")
      ) {
        console.error("Auto update check failed:", outcome.message);
      }
    }
  }, [checkForUpdates, quietForPrompts]);

  const updateCheck = useMemo(
    () => ({
      checkForUpdatesNow: () => checkForUpdates("manual"),
      isCheckingUpdates,
    }),
    [checkForUpdates, isCheckingUpdates]
  );

  useEffect(() => {
    // Held through onboarding and the guided walkthrough (quietForPrompts):
    // the check starts once the tour has ended, not underneath it.
    if (!quietForPrompts || !canCheckUpdates) return;

    // Deferred past the first paint: the check (and a possible background
    // bundle download) is network + disk work that shouldn't compete with
    // the navigator's initial render. Foreground resumes stay immediate -
    // the app is already painted by then.
    const task = InteractionManager.runAfterInteractions(() => {
      void runAutoUpdateCheck();
    });
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void runAutoUpdateCheck();
      }
    });

    return () => {
      task.cancel();
      subscription.remove();
    };
  }, [canCheckUpdates, quietForPrompts, runAutoUpdateCheck]);

  /** Apply screen-capture prevention based on privacy mode preference */
  useEffect(() => {
    // Desktop: the window is excluded from capture where the OS allows it
    // (null on phones, and on Linux, which cannot block screenshots).
    const privacyModule =
      FlagSecureModule || ScreenGuardModule || getDesktopCaptureGuard();
    if (!privacyModule) return;

    const applyPrivacyMode = async () => {
      const enabled = await getPrivacyMode();
      if (enabled) {
        privacyModule.enable();
      } else {
        privacyModule.disable();
      }
    };

    void applyPrivacyMode();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void applyPrivacyMode();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (isOnboardingComplete !== true) return;

    const checkReleaseNotesPrompt = async () => {
      const ota = await consumeOtaUpdateInstalled();

      // Feature spotlights outrank the plain release-notes prompt: when a
      // debut is owed, the carousel IS this version's "what's new" moment
      // (its last slide links to the full notes, and dismissing it marks the
      // version seen). Checked per-feature rather than per-version because a
      // feature can debut later than its version - e.g. it shipped dormant
      // via OTA and only works once the store build with its native modules
      // arrives (see requiresRuntimeVersion in featureSpotlights.ts).
      const seenSpotlightIds = await getSeenSpotlightIds();
      const unseenSpotlights = selectUnseenSpotlights(
        SPOTLIGHTS,
        seenSpotlightIds,
        Updates.runtimeVersion ?? undefined
      );
      if (unseenSpotlights.length > 0) {
        setSpotlightQueue(unseenSpotlights);
        return;
      }

      if (ota.installed && ota.notesShown) {
        // OTA update was just applied AND the install dialog already showed
        // the notes for this version, so mark as seen and skip the prompt.
        await setLastSeenReleaseNotesVersion(CURRENT_APP_VERSION);
        return;
      }
      // Either a normal launch, or an OTA install whose pre-install dialog
      // could not resolve notes (published without the stamped message). In
      // the latter case we deliberately fall through: the prompt below sources
      // from the baked-in RELEASE_NOTES, so notes can never be missing here.
      const lastSeenVersion = await getLastSeenReleaseNotesVersion();
      if (lastSeenVersion !== CURRENT_APP_VERSION) {
        setShowReleaseNotesPrompt(true);
      }
    };

    void checkReleaseNotesPrompt();
  }, [isOnboardingComplete]);

  const handleInstallUpdate = useCallback(async () => {
    try {
      // Record whether this dialog actually showed the notes so the post-reload
      // prompt knows whether it still needs to surface them.
      await setOtaUpdateInstalled(!!pendingUpdate?.releaseNote);
      setPendingUpdate(null);
      await Updates.reloadAsync();
    } catch (error) {
      if (__DEV__) console.error("Failed to apply update:", error);
    }
  }, [pendingUpdate]);

  const handleDismissReleaseNotesPrompt = useCallback(async () => {
    setShowReleaseNotesPrompt(false);
    await setLastSeenReleaseNotesVersion(CURRENT_APP_VERSION);
  }, []);

  const handleOpenReleaseHistory = useCallback(async () => {
    setShowReleaseNotesPrompt(false);
    await setLastSeenReleaseNotesVersion(CURRENT_APP_VERSION);

    await new Promise((resolve) => {
      setTimeout(resolve, 220);
    });

    if (navigationRef.isReady()) {
      try {
        navigationRef.navigate("Profile", { openReleaseNotes: true });
      } catch (e) {
        if (__DEV__) console.warn("Navigation to Profile failed:", e);
      }
    } else if (__DEV__) {
      console.warn("Navigation not ready - could not open release notes");
    }
  }, [navigationRef]);

  /**
   * Close the debut carousel: every queued spotlight counts as seen (skip
   * included - re-showing a skipped tour reads as nagging), and the release
   * version is marked seen so the plain "what's new" prompt the carousel
   * replaced doesn't pop on the next launch.
   */
  const closeSpotlights = useCallback(async () => {
    const ids = (spotlightQueue ?? []).map((spotlight) => spotlight.id);
    setSpotlightQueue(null);
    await markSpotlightsSeen(ids);
    await setLastSeenReleaseNotesVersion(CURRENT_APP_VERSION);
  }, [spotlightQueue]);

  const handleSpotlightDone = useCallback(() => {
    void closeSpotlights();
  }, [closeSpotlights]);

  /**
   * Follow a spotlight's CTA: the carousel's "Try it" and the feature
   * guide's "Try it" share this. Callers dismiss their own Modal first.
   */
  const openSpotlightCta = useCallback(
    (spotlight: FeatureSpotlight) => {
      const cta = spotlight.cta;
      if (!cta || !navigationRef.isReady()) return;
      try {
        if (cta.kind === "budget-add-entry") {
          navigationRef.navigate("Budget", { quickAdd: {} });
        } else if (cta.kind === "budget") {
          navigationRef.navigate("Budget");
        } else if (cta.kind === "bridge") {
          navigationRef.navigate("Bridge");
        } else if (cta.kind === "charts") {
          // Route key stays "Utilities"; the tab displays as "Charts".
          navigationRef.navigate("Utilities");
        } else if (cta.kind === "debt-tracker") {
          navigationRef.navigate("DebtTracker", { openKeepAlive: true });
        } else {
          navigationRef.navigate("Profile", { openSection: cta.section });
        }
      } catch (e) {
        if (__DEV__) console.warn("Spotlight navigation failed:", e);
      }
    },
    [navigationRef]
  );

  const handleSpotlightCta = useCallback(
    async (spotlight: FeatureSpotlight) => {
      await closeSpotlights();

      // Same deferral as handleOpenReleaseHistory: let the modal's fade-out
      // finish before navigating, or iOS can silently drop the presentation.
      await new Promise((resolve) => {
        setTimeout(resolve, 220);
      });

      openSpotlightCta(spotlight);
    },
    [closeSpotlights, openSpotlightCta]
  );

  const handleSpotlightOpenNotes = useCallback(async () => {
    await closeSpotlights();

    await new Promise((resolve) => {
      setTimeout(resolve, 220);
    });

    if (navigationRef.isReady()) {
      try {
        navigationRef.navigate("Profile", { openReleaseNotes: true });
      } catch (e) {
        if (__DEV__) console.warn("Navigation to Profile failed:", e);
      }
    }
  }, [closeSpotlights, navigationRef]);

  /** The carousel's links into Profile: close, then open the feature guide or the feedback form. */
  const openProfileFromSpotlight = useCallback(
    async (openSection: "featureGuide" | "feedback") => {
      await closeSpotlights();

      await new Promise((resolve) => {
        setTimeout(resolve, 220);
      });

      if (navigationRef.isReady()) {
        try {
          navigationRef.navigate("Profile", { openSection });
        } catch (e) {
          if (__DEV__) console.warn("Navigation to Profile failed:", e);
        }
      }
    },
    [closeSpotlights, navigationRef]
  );

  /**
   * Re-open the debut carousel on demand (Profile → Help → Update
   * spotlight). Replays every carousel-worthy spotlight of the current
   * release line that works on this install, seen or not; closing re-marks
   * everything seen, a no-op for a replay. An empty selection (older store
   * build enables nothing) leaves the queue null so the modal never mounts
   * with zero slides.
   */
  const replayFeatureTour = useCallback(() => {
    const tour = selectReplaySpotlights(
      SPOTLIGHTS,
      Updates.runtimeVersion ?? undefined
    );
    if (tour.length > 0) setSpotlightQueue(tour);
  }, []);

  const featureTour = useMemo(
    () => ({ replayFeatureTour, openSpotlightCta }),
    [replayFeatureTour, openSpotlightCta]
  );

  /** Storage read failed - offer retry rather than restarting onboarding */
  if (startupError) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.bg }]}>
        <Text style={[styles.startupErrorTitle, { color: colors.text }]}>
          {t("common.startupError.title")}
        </Text>
        <Text style={[styles.startupErrorBody, { color: colors.textDim }]}>
          {t("common.startupError.body")}
        </Text>
        <TouchableOpacity
          style={[styles.startupErrorButton, { backgroundColor: colors.accent }]}
          onPress={() => setStartupAttempt((n) => n + 1)}
          accessibilityRole="button"
          accessibilityLabel={t("common.startupError.retry")}
        >
          <Text style={[styles.startupErrorButtonText, { color: colors.accentButtonText }]}>
            {t("common.startupError.retry")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  /** Show loading indicator while checking onboarding status */
  if (isOnboardingComplete === null) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  /** Show onboarding if not complete */
  if (!isOnboardingComplete) {
    return (
      <DesktopColumn>
        <OnboardingScreen onComplete={handleOnboardingComplete} />
      </DesktopColumn>
    );
  }

  const isSynthwave = themeId === "synthwave" && backgroundEffectsEnabled;

  /** Show main app navigation */
  return (
    <OnboardingGateProvider value={onboardingGate}>
    <FeatureTourProvider value={featureTour}>
    <UpdateCheckProvider value={updateCheck}>
    {/* Everything financial mounts behind the optional PIN gate. While
        locked the tree below is NOT rendered (see AppLockGate header). */}
    <AppLockGate>
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavigationContainer ref={navigationRef}>
        <AppNavigator />
      </NavigationContainer>
      {isSynthwave && <SynthwaveGrid color={colors.accent} />}

      {/* Surfaces the "minimum due today" prompt on app open over any tab.
          Paused while the update / release-notes dialogs own the screen so the
          fade modals never stack (one would end up hidden on iOS). */}
      <DebtDueReminderHost
        paused={
          !promptsSettled ||
          pendingUpdate !== null ||
          showReleaseNotesPrompt ||
          spotlightQueue !== null
        }
      />

      {/* Keeps scheduled expense-tracking check-in notifications anchored to
          the user's latest entry, and routes taps to the Budget tab. */}
      <TrackingReminderHost navigationRef={navigationRef} />

      {/* Keeps card keep-alive "use it or lose it" nudges in sync with the
          debts' keep-alive state, and routes taps to the DebtTracker tab. */}
      <CardKeepAliveReminderHost navigationRef={navigationRef} />

      {/* Keeps the opt-in "a bill / card payment is due" reminders in sync
          with bills, debts and logged payments, and routes taps to the
          Budget or DebtTracker tab. */}
      <PaymentReminderHost navigationRef={navigationRef} />

      {/* Keeps the opt-in annual-fee decision reminders in sync with Card
          insights, and routes taps to the DebtTracker tab. */}
      <CardFeeReminderHost navigationRef={navigationRef} />

      {/* Routes the home-screen Quick Entry widget's deep links
          (budgetark://quick-add) to the Budget tab's Add Entry modal. */}
      <QuickAddLinkHost navigationRef={navigationRef} />

      <Modal
        visible={pendingUpdate !== null && promptsSettled}
        animationType="fade"
        transparent
        onRequestClose={() => setPendingUpdate(null)}
      >
        <View style={styles.dialogOverlay}>
          <View
            style={[
              styles.dialogBox,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: colors.text }]}>{t("modals.engage.updateReady.title")}</Text>
            <ScrollView
              style={styles.dialogScroll}
              contentContainerStyle={styles.dialogScrollContent}
              showsVerticalScrollIndicator
            >
              {pendingUpdate?.appVersion ? (
                <View style={[styles.updateVersionBadge, { backgroundColor: colors.accent }]}>
                  <Text style={[styles.updateVersionText, { color: colors.accentButtonText }]}>
                    v{pendingUpdate.appVersion}
                  </Text>
                </View>
              ) : null}
              {pendingUpdate?.releaseNote ? (
                <>
                  <Text style={[styles.updateReleaseTitle, { color: colors.accent }]}>
                    {pendingUpdate.releaseNote.title}
                  </Text>
                  {pendingUpdate.releaseNote.highlights.slice(0, 4).map((line, i) => (
                    <Text key={`${pendingUpdate.releaseNote?.version}-${i}`} style={[styles.dialogBullet, { color: colors.textDim }]}>
                      {"\u2022"} {summarizeHighlight(line)}
                    </Text>
                  ))}
                  {countHiddenHighlights(pendingUpdate.releaseNote, 4) > 0 ? (
                    <Text style={[styles.dialogBullet, { color: colors.textMuted }]}>
                      {t("modals.engage.updateReady.moreInReleaseNotes", {
                        n: countHiddenHighlights(pendingUpdate.releaseNote, 4),
                      })}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={[styles.dialogMessage, { color: colors.textDim }]}>
                  {pendingUpdate?.message ?? t("modals.engage.updateReady.defaultMessage")}
                </Text>
              )}
              {pendingUpdate?.createdAt && (
                <Text style={[styles.updateMeta, { color: colors.textMuted }]}>
                  {t("modals.engage.updateReady.published", {
                    when: formatDateTime(pendingUpdate.createdAt),
                  })}
                </Text>
              )}
              {/* Headlines only above - this is the way to read every change
                  BEFORE installing. The links open a public changelog in the
                  browser (website or GitHub, the reader's choice) because
                  this (older) bundle's Release Notes screen doesn't have the
                  incoming version yet, and the OTA message is too small to
                  carry the full text (OTA_MESSAGE_MAX). */}
              <View style={styles.updateNotesLinks}>
                <Text style={[styles.updateNotesLabel, { color: colors.textDim }]}>
                  {t("modals.engage.updateReady.seeFullNotes")}
                </Text>
                <View style={styles.updateNotesLinkRow}>
                  {(
                    [
                      ["onWebsite", RELEASE_NOTES_WEBSITE_URL],
                      ["onGitHub", RELEASE_NOTES_GITHUB_URL],
                    ] as const
                  ).map(([key, url]) => (
                    <TouchableOpacity
                      key={key}
                      style={[styles.updateNotesLink, { borderColor: colors.cardBorder }]}
                      onPress={() => {
                        void Linking.openURL(url).catch(() => {});
                      }}
                      accessibilityRole="link"
                      accessibilityLabel={`${t("modals.engage.updateReady.seeFullNotes")} ${t(`modals.engage.updateReady.${key}`)}`}
                      accessibilityHint={t("modals.engage.updateReady.seeFullNotesHint")}
                    >
                      <Text
                        style={[styles.updateNotesLinkText, { color: colors.accent }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {t(`modals.engage.updateReady.${key}`)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={[styles.updateMeta, { color: colors.textMuted }]}>
                  {t("modals.engage.updateReady.seeFullNotesHint")}
                </Text>
              </View>
            </ScrollView>
            <View style={styles.dialogActions}>
              <TouchableOpacity
                style={[styles.dialogButton, { backgroundColor: colors.bg }]}
                onPress={() => setPendingUpdate(null)}
              >
                <Text style={[styles.dialogButtonText, { color: colors.text }]}>{t("modals.engage.updateReady.later")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dialogButton, { backgroundColor: colors.accent }]}
                onPress={handleInstallUpdate}
              >
                <Text style={[styles.dialogButtonText, { color: colors.accentButtonText }]}>{t("modals.engage.updateReady.installNow")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <ConfirmHost />
      </Modal>

      {/* Mutually exclusive with the update prompt above: never stack the
          "what's new" prompt on top of (or under) the "Update Ready" dialog.
          The update prompt wins; this one shows once it clears. */}
      <Modal
        visible={showReleaseNotesPrompt && pendingUpdate === null && promptsSettled}
        animationType="fade"
        transparent
        onRequestClose={handleDismissReleaseNotesPrompt}
      >
        <View style={styles.dialogOverlay}>
          <View
            style={[
              styles.dialogBox,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: colors.text }]}>{t("modals.engage.whatsNew.title", { version: latestRelease.version })}</Text>
            <ScrollView
              style={styles.dialogScroll}
              contentContainerStyle={styles.dialogScrollContent}
              showsVerticalScrollIndicator
            >
              <Text style={[styles.featureTitle, { color: colors.accent }]}>{latestRelease.title}</Text>
              {latestRelease.highlights.slice(0, 3).map((line, i) => (
                <Text key={i} style={[styles.dialogBullet, { color: colors.textDim }]}>
                  {"\u2022"} {summarizeHighlight(line)}
                </Text>
              ))}
              {latestRelease.highlights.length > 3 && (
                <Text style={[styles.dialogBullet, { color: colors.textMuted }]}>
                  {t("modals.engage.whatsNew.more", { n: latestRelease.highlights.length - 3 })}
                </Text>
              )}
            </ScrollView>
            <TouchableOpacity
              style={[styles.dialogButton, { backgroundColor: colors.accent }]}
              onPress={handleOpenReleaseHistory}
            >
              <Text style={[styles.dialogButtonText, { color: colors.accentButtonText }]}>{t("modals.engage.whatsNew.seeWhatsNew")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dialogButton, { backgroundColor: "transparent" }]}
              onPress={handleDismissReleaseNotesPrompt}
            >
              <Text style={[styles.dialogButtonText, { color: colors.textMuted }]}>{t("modals.engage.whatsNew.maybeLater")}</Text>
            </TouchableOpacity>
          </View>
        </View>
        <ConfirmHost />
      </Modal>

      {/* Debut carousel for newly-arrived features. Replaces the plain
          release-notes prompt when a debut is owed (the check effect never
          sets both), and defers to the "Update Ready" dialog the same way
          the release-notes prompt does. */}
      <FeatureSpotlightModal
        visible={spotlightQueue !== null && pendingUpdate === null && promptsSettled}
        spotlights={spotlightQueue ?? []}
        onDone={handleSpotlightDone}
        onCtaPress={handleSpotlightCta}
        onOpenReleaseNotes={handleSpotlightOpenNotes}
        onOpenFeatureGuide={() => void openProfileFromSpotlight("featureGuide")}
        onOpenFeedback={() => void openProfileFromSpotlight("feedback")}
      />
    </View>
    </AppLockGate>
      {/* Draws showConfirm() dialogs when no sheet is open (each Modal has its own). */}
      <ConfirmHost />
    </UpdateCheckProvider>
    </FeatureTourProvider>
    </OnboardingGateProvider>
  );
};

/**
 * Root app component with theme provider
 */
export default function App(): React.JSX.Element {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Crash screen, two layers (see components/AppErrorBoundary). This
            bare one only catches a crash in the language / theme providers
            themselves; the themed one below handles everything else. */}
        <AppErrorBoundary Fallback={BareCrashFallback}>
        {/* Language sits above everything visual: it depends on nothing and
            every screen (onboarding included) must render in the chosen
            language. See src/i18n/LanguageProvider.tsx. */}
        <LanguageProvider>
        <BackgroundEffectsProvider>
          <SurfaceStyleProvider>
            <ThemeProvider>
              <DensityProvider>
                <AppErrorBoundary Fallback={ThemedCrashFallback}>
                <CurrencyProvider>
                  <CoachmarksProvider>
                    <CoachmarkAnchorProvider>
                      <AchievementsProvider>
                        <CustomCategoriesProvider>
                          <PeopleProvider>
                          <ConnectionsProvider>
                            <UndoProvider>
                              {/* Tip Jar sheet + the occasional post-win nudge;
                                  innermost so its toast paints over the tabs
                                  like the undo snackbar does. */}
                              <TipJarProvider>
                                <AppContent />
                              </TipJarProvider>
                            </UndoProvider>
                          </ConnectionsProvider>
                          </PeopleProvider>
                        </CustomCategoriesProvider>
                      </AchievementsProvider>
                    </CoachmarkAnchorProvider>
                  </CoachmarksProvider>
                </CurrencyProvider>
                </AppErrorBoundary>
              </DensityProvider>
            </ThemeProvider>
          </SurfaceStyleProvider>
        </BackgroundEffectsProvider>
        </LanguageProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  startupErrorTitle: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 12,
    textAlign: "center",
    paddingHorizontal: 32,
  },
  startupErrorBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    paddingHorizontal: 32,
    marginBottom: 24,
  },
  startupErrorButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 10,
  },
  startupErrorButtonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  dialogBox: {
    width: "100%",
    maxHeight: "85%",
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
  },
  dialogScroll: {
    flexShrink: 1,
    alignSelf: "stretch",
  },
  dialogScrollContent: {
    paddingBottom: 4,
  },
  dialogTitle: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 10,
  },
  dialogMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 10,
  },
  dialogBullet: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: "left",
    alignSelf: "stretch",
    marginBottom: 4,
  },
  featureTitle: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  updateVersionBadge: {
    alignSelf: "center",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 12,
  },
  updateVersionText: {
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  updateReleaseTitle: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 12,
  },
  updateMeta: {
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 8,
  },
  updateNotesLinks: {
    alignSelf: "stretch",
    paddingTop: 10,
  },
  updateNotesLabel: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 8,
  },
  updateNotesLinkRow: {
    flexDirection: "row",
    gap: 10,
  },
  updateNotesLink: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  updateNotesLinkText: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  dialogActions: {
    gap: 10,
    marginTop: 8,
  },
  dialogButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  dialogButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
