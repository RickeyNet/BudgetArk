/**
 * BudgetArk - Profile Screen
 * File: src/screens/ProfileScreen.tsx
 *
 * Displays the anonymous user's profile and app settings.
 * Features:
 * - Shows the auto-generated anonymous user ID (truncated)
 * - Editable display name
 * - Theme selection in settings
 * - Data management (export, reset)
 * - App info and version
 *
 * Privacy-first design:
 * - No email, phone, or personal data is collected
 * - User ID is a random UUID shown only for reference
 * - All data is stored locally on the device
 *
 * The screen itself is a thin orchestrator: each settings card lives in a
 * section component under src/screens/profile/. This file keeps only the
 * genuinely shared state - the user account, pairing/sync, the deep-link
 * targeted modal visibilities, the NEW-badge set, and the app-wide info
 * dialog - plus the deep-link effects that need them.
 */

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  KeyboardAvoidingView,
  ScrollView,
  Modal,
  InteractionManager,
  Platform,
} from "react-native";
import * as Updates from "expo-updates";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import {
  CurrencyPreferenceId,
  DEFAULT_CURRENCY_PREFERENCE_ID,
  RootTabParamList,
  UserAccount,
} from "../types";
import { CURRENT_APP_VERSION } from "../data/releaseNotes";
import { getOrCreateUser, deleteAccount } from "../storage/userStorage";
import { clearAllData } from "../storage/debtStorage";
import { clearAllAttachments } from "../services/attachments/attachmentStore";
import { clearAllAutoBackups } from "../services/autoBackup/autoBackupStore";
import { notifyDataChanged } from "../storage/dataChangeNotifier";
import {
  getBackupReminderState,
  type BackupReminderState,
} from "../storage/backupReminderStorage";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import { useWideScreen, usePagePadding } from "../theme/useWideScreen";
import { desktopHeader } from "../theme/desktopHeader";
import DesktopSplit, { DesktopSide } from "../components/DesktopSplit";
import { useTabCoachmark } from "../onboarding/useTabCoachmark";
import { useAndroidKeyboardInputScroll } from "../hooks/useAndroidKeyboardInputScroll";
import { useCoachmarks } from "../onboarding/CoachmarksProvider";
import { useOnboardingGate } from "../onboarding/OnboardingGateContext";
import { useCurrency } from "../currency/CurrencyProvider";
import {
  getPairingState,
  clearPairingState,
  getSyncMetadata,
  updateHomeSSID,
  setAutoSyncEnabled,
} from "../sync/pairingStorage";
import { syncNow } from "../sync/syncOrchestrator";
import { recordSyncActivity } from "../storage/syncActivityStorage";
import {
  getCurrentSSID,
  startMonitoring,
  stopMonitoring,
  requestLocationPermission,
} from "../sync/autoSyncManager";
import type { PairingState, SyncResult, SyncStatus } from "../sync/types";
import { describeError } from "../utils/errorMessage";
import { triggerHaptic } from "../utils/haptics";
import { getTrackingReminderSettings } from "../storage/trackingReminderSettingsStorage";
import { cancelAllTrackingReminders } from "../notifications/trackingReminders";
import { REMINDERS_SUPPORTED } from "../platform/reminderSupport";
import { cancelAllPaymentReminders } from "../notifications/paymentReminders";
import { cancelAllCardKeepAliveReminders } from "../notifications/cardKeepAliveReminders";
import { cancelAllCardFeeReminders } from "../notifications/cardFeeReminders";
import type { TrackingReminderSettings } from "../utils/trackingReminderPlanner";
import {
  selectNewBadgeIds,
  type ProfileSpotlightSection,
} from "../data/featureSpotlights";
import { SPOTLIGHTS } from "../data/spotlightsForPlatform";
import {
  ackFeatureBadge,
  getAckedFeatureBadgeIds,
} from "../storage/featureSpotlightStorage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR_BASE_HEIGHT } from "../navigation/tabBarLayout";

import { useProfileStyles } from "./profile/profileStyles";
import BackupReminderBanner from "./profile/BackupReminderBanner";
import MissionCard from "./profile/MissionCard";
import ProfileCard from "./profile/ProfileCard";
import SupportSection from "./profile/SupportSection";
import AppearanceSection from "./profile/AppearanceSection";
import PartnerSyncSection from "./profile/PartnerSyncSection";
import OrganizeSection from "./profile/OrganizeSection";
import type { PeopleSectionHandle } from "./profile/PeopleSection";
import DataSection, { type DataSectionHandle } from "./profile/DataSection";
import ConnectionsSection, {
  type ConnectionsSectionHandle,
} from "./profile/ConnectionsSection";
import SettingsSection, {
  type SettingsSectionHandle,
} from "./profile/SettingsSection";
import HelpSection, { type HelpSectionHandle } from "./profile/HelpSection";
import AboutSection from "./profile/AboutSection";

/**
 * Appends a successful sync to the device-local activity log (counts per
 * collection only - see sync/syncActivity). Best-effort: the log must
 * never turn a finished sync into an error, and a result from an older
 * orchestrator without counts is simply not logged.
 */
const noteSyncActivity = async (result: SyncResult): Promise<void> => {
  if (!result.success || !result.receivedCounts) return;
  try {
    const pairing = await getPairingState();
    if (!pairing) return;
    await recordSyncActivity({
      partnerName: pairing.partnerName,
      received: result.receivedCounts,
      sent: result.recordsSent,
      at: result.timestamp,
    });
  } catch {
    // Display-only log; nothing to recover.
  }
};

/** Which feature's NEW badge each openSection deep-link target clears. */
const SECTION_FEATURE_IDS: Record<ProfileSpotlightSection, string> = {
  connections: "bank-connections",
  businesses: "business-expenses",
  people: "people-assignment",
  owedToYou: "owed-to-you",
  tipJar: "tip-jar",
  trackingReminders: "tracking-reminders",
  theme: "theme-fleet",
  appLock: "app-lock",
  data: "bank-statement-import",
  language: "languages",
  featureGuide: "feature-guide",
};

const ProfileScreen: React.FC = () => {
  const route = useRoute<RouteProp<RootTabParamList, "Profile">>();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  /** Current theme context */
  const { colors, showAmbientBackground } = useTheme();
  const { tokens } = useDensity();
  const coachmark = useTabCoachmark("Profile");
  const { replay: replayCoachmarks } = useCoachmarks();
  const { restartOnboarding } = useOnboardingGate();
  const scrollRef = useRef<ScrollView>(null);
  // Keeps inline inputs (display-name editor) visible above the keyboard on
  // Android; iOS uses the ScrollView's automaticallyAdjustKeyboardInsets.
  const onKeyboardInputScroll = useAndroidKeyboardInputScroll(scrollRef);
  const styles = useProfileStyles(tokens, colors);
  // Desktop page layout (sidebar showing): header top-left, two columns.
  const wide = useWideScreen();
  const pagePadding = usePagePadding();
  const { setPreferenceId } = useCurrency();

  /** Imperative handles into sections for the banner + deep links. */
  const dataSectionRef = useRef<DataSectionHandle>(null);
  const connectionsSectionRef = useRef<ConnectionsSectionHandle>(null);
  const peopleSectionRef = useRef<PeopleSectionHandle>(null);
  const settingsSectionRef = useRef<SettingsSectionHandle>(null);
  const helpSectionRef = useRef<HelpSectionHandle>(null);

  /** Feature ids whose settings rows currently show a NEW badge. */
  const [newFeatureIds, setNewFeatureIds] = useState<ReadonlySet<string>>(
    new Set()
  );

  useEffect(() => {
    let cancelled = false;
    void getAckedFeatureBadgeIds().then((acked) => {
      if (cancelled) return;
      setNewFeatureIds(
        new Set(
          selectNewBadgeIds(
            SPOTLIGHTS,
            acked,
            Updates.runtimeVersion ?? undefined
          )
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Clear a row's NEW badge on first open (no-op once acked). */
  const dismissNewBadge = useCallback(
    (featureId: string) => {
      if (!newFeatureIds.has(featureId)) return;
      setNewFeatureIds((prev) => {
        const next = new Set(prev);
        next.delete(featureId);
        return next;
      });
      void ackFeatureBadge(featureId);
    },
    [newFeatureIds]
  );

  /** Current user account state */
  const [user, setUser] = useState<UserAccount | null>(null);

  /** Deep-link targeted modal visibilities (openSection / openReleaseNotes) */
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showManageBusinesses, setShowManageBusinesses] = useState(false);
  const [showManagePeople, setShowManagePeople] = useState(false);
  const [showReleaseNotesModal, setShowReleaseNotesModal] = useState(false);
  /** Tip Jar sheet - mounted only while open so the store connection
   *  (expo-iap) is established on demand, not at app start. */
  const [showTipJar, setShowTipJar] = useState(false);

  /** Expense-tracking check-in settings (row subtext + sheet). */
  const [showTrackingReminders, setShowTrackingReminders] = useState(false);
  const [reminderSettings, setReminderSettings] =
    useState<TrackingReminderSettings | null>(null);

  /** Generic themed info/alert modal (replaces all Alert.alert) */
  const [infoModal, setInfoModal] = useState<{
    title: string;
    message: string;
  } | null>(null);

  /** Partner sync state */
  const [pairing, setPairing] = useState<PairingState | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  /** Backup reminder banner state */
  const [backupState, setBackupState] = useState<BackupReminderState>({});

  const refreshBackupState = useCallback(async () => {
    const state = await getBackupReminderState();
    setBackupState(state);
  }, []);

  /**
   * True while the auto-sync NetInfo/AppState monitor is registered.
   * Component-level (not effect-local) because BOTH the mount effect and
   * the auto-sync toggle can start monitoring - the unmount cleanup must
   * stop it regardless of which path started it, or the listener (and its
   * setLastSyncTime against a torn-down component) leaks.
   */
  const monitoringActiveRef = useRef(false);

  /**
   * True when the mount-time user read failed (DecryptionError, storage
   * timeout). Without this the screen sat on "Loading profile..." forever
   * when any of the mount reads threw - now only the user record is
   * required, everything else degrades to its default.
   */
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  /** Load user on mount (re-runs when Try Again bumps loadAttempt) */
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [u, pairState, syncMeta, backup, reminders] =
        await Promise.allSettled([
          getOrCreateUser(),
          getPairingState(),
          getSyncMetadata(),
          getBackupReminderState(),
          getTrackingReminderSettings(),
        ]);
      if (cancelled) return;
      if (u.status === "rejected") {
        if (__DEV__) console.error("Failed to load profile:", u.reason);
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);
      setUser(u.value);
      if (reminders.status === "fulfilled") {
        setReminderSettings(reminders.value);
      }
      if (syncMeta.status === "fulfilled") {
        // Display timestamp survives the post-import watermark reset;
        // older metadata only has the watermark itself.
        setLastSyncTime(
          syncMeta.value.lastSyncCompletedAt ?? syncMeta.value.lastSyncTimestamp
        );
      }
      if (backup.status === "fulfilled") {
        setBackupState(backup.value);
      }
      if (pairState.status === "fulfilled") {
        setPairing(pairState.value);
        if (pairState.value?.autoSyncEnabled) {
          startMonitoring((result) => {
            if (result.success) {
              void noteSyncActivity(result).then(() => setLastSyncTime(result.timestamp));
            }
          });
          monitoringActiveRef.current = true;
        }
      }
      if (__DEV__) {
        [pairState, syncMeta, backup, reminders].forEach((r) => {
          if (r.status === "rejected") {
            console.error("Profile secondary read failed:", r.reason);
          }
        });
      }
    };
    load();
    return () => {
      cancelled = true;
      if (monitoringActiveRef.current) {
        stopMonitoring();
        monitoringActiveRef.current = false;
      }
    };
  }, [loadAttempt]);

  // "What's new" deep-link navigates here with openReleaseNotes set.
  // Deferred past the tab-switch transition: presenting a Modal
  // mid-navigation is the iOS silent-present failure this codebase keeps
  // hitting, and it also keeps the setState out of the effect's synchronous
  // body.
  useEffect(() => {
    if (!route.params?.openReleaseNotes) return;
    const task = InteractionManager.runAfterInteractions(() => {
      setShowReleaseNotesModal(true);
      navigation.setParams({ openReleaseNotes: undefined });
    });
    return () => task.cancel();
  }, [navigation, route.params?.openReleaseNotes]);

  // Feature-spotlight CTAs deep-link here with openSection set. Same
  // deferral rationale as the openReleaseNotes effect above: never present
  // a Modal mid-tab-transition. Opening the surface also clears its NEW
  // badge - the user has now seen the feature.
  useEffect(() => {
    const section = route.params?.openSection;
    if (!section) return;
    const task = InteractionManager.runAfterInteractions(() => {
      switch (section) {
        case "connections":
          connectionsSectionRef.current?.openConnections();
          break;
        case "businesses":
          setShowManageBusinesses(true);
          break;
        case "people":
          setShowManagePeople(true);
          break;
        case "owedToYou":
          peopleSectionRef.current?.openOwedToYou();
          break;
        case "tipJar":
          setShowTipJar(true);
          break;
        case "trackingReminders":
          // Not offered on desktop (platform/reminderSupport.ts).
          if (REMINDERS_SUPPORTED) setShowTrackingReminders(true);
          break;
        case "theme":
          setShowThemeModal(true);
          break;
        case "appLock":
          settingsSectionRef.current?.openAppLock();
          break;
        case "data":
          dataSectionRef.current?.openBankStatementImport();
          break;
        case "language":
          settingsSectionRef.current?.openLanguage();
          break;
        case "featureGuide":
          helpSectionRef.current?.openFeatureGuide();
          break;
      }
      dismissNewBadge(SECTION_FEATURE_IDS[section]);
      navigation.setParams({ openSection: undefined });
    });
    return () => task.cancel();
  }, [navigation, route.params?.openSection, dismissNewBadge]);

  /** Mirror a saved currency change onto the user account (SettingsSection). */
  const handleCurrencyApplied = useCallback((id: CurrencyPreferenceId) => {
    setUser((current) =>
      current ? { ...current, currencyPreferenceId: id } : current,
    );
  }, []);

  /* ─── Partner Sync Handlers ─── */

  const handlePaired = useCallback((state: PairingState) => {
    setPairing(state);
    setInfoModal({
      title: t("profile.main.sync.pairedTitle"),
      message: t("profile.main.sync.pairedMessage", { partnerName: state.partnerName }),
    });
  }, [t]);

  const handleSyncNow = useCallback(async () => {
    if (
      syncStatus === "syncing" ||
      syncStatus === "discovering" ||
      syncStatus === "connecting"
    )
      return;
    try {
      const result = await syncNow((status) => setSyncStatus(status));
      if (result.success) {
        await noteSyncActivity(result);
        setLastSyncTime(result.timestamp);
        setInfoModal({
          title: t("profile.main.sync.completeTitle"),
          message: t("profile.main.sync.completeMessage", {
            sent: result.recordsSent,
            received: result.recordsReceived,
          }),
        });
      } else {
        setInfoModal({
          title: t("profile.main.sync.failedTitle"),
          message: result.error || t("profile.main.sync.failedFallback"),
        });
      }
    } catch (error) {
      // A thrown sync used to set "error" and be reset to "idle" on the very
      // next line, so nothing ever rendered. Report it like a failed result.
      setInfoModal({
        title: t("profile.main.sync.failedTitle"),
        message: describeError(error, t("profile.main.sync.failedFallback")),
      });
    } finally {
      setSyncStatus("idle");
    }
  }, [syncStatus, t]);

  const handleUnpair = useCallback(async () => {
    await clearPairingState();
    stopMonitoring();
    monitoringActiveRef.current = false;
    setPairing(null);
    setLastSyncTime(null);
    setInfoModal({
      title: t("profile.main.sync.unpairedTitle"),
      message: t("profile.main.sync.unpairedMessage"),
    });
  }, [t]);

  const handleSetHomeNetwork = useCallback(async () => {
    if (Platform.OS === "android") {
      const granted = await requestLocationPermission();
      if (!granted) {
        setInfoModal({
          title: t("profile.main.sync.permissionTitle"),
          message: t("profile.main.sync.permissionMessage"),
        });
        return;
      }
    }
    const ssid = await getCurrentSSID();
    if (!ssid) {
      setInfoModal({
        title: t("profile.main.sync.noWifiTitle"),
        message:
          Platform.OS === "ios"
            ? t("profile.main.sync.noWifiIos")
            : t("profile.main.sync.noWifiAndroid"),
      });
      return;
    }
    try {
      await updateHomeSSID(ssid);
    } catch (error) {
      // savePairingState is fail-closed (the sync key must never be written
      // in plaintext); tell the user rather than pretend the toggle took.
      if (__DEV__) console.error("Failed to save home network:", error);
      setInfoModal({
        title: t("profile.main.sync.saveHomeNetworkFailedTitle"),
        message: t("profile.main.sync.saveFailedMessage"),
      });
      return;
    }
    setPairing((prev) => (prev ? { ...prev, homeSSID: ssid } : null));
    setInfoModal({
      title: t("profile.main.sync.homeNetworkSetTitle"),
      message: t("profile.main.sync.homeNetworkSetMessage", { ssid }),
    });
  }, [t]);

  const handleToggleAutoSync = useCallback(async () => {
    if (!pairing) return;
    const next = !pairing.autoSyncEnabled;
    try {
      await setAutoSyncEnabled(next);
    } catch (error) {
      // Same fail-closed write as the home-network toggle.
      if (__DEV__) console.error("Failed to save auto-sync setting:", error);
      setInfoModal({
        title: t("profile.main.sync.saveSettingFailedTitle"),
        message: t("profile.main.sync.saveFailedMessage"),
      });
      return;
    }
    setPairing((prev) => (prev ? { ...prev, autoSyncEnabled: next } : null));
    if (next) {
      startMonitoring((result) => {
        if (result.success) {
          void noteSyncActivity(result).then(() => setLastSyncTime(result.timestamp));
        }
      });
      monitoringActiveRef.current = true;
    } else {
      stopMonitoring();
      monitoringActiveRef.current = false;
    }
  }, [pairing, t]);

  /**
   * Resets all app data after user confirmation (DataSection's confirm
   * modal calls this). Clears all stored data, receipt photos, and the
   * on-device automatic backups (the dialog copy names each of these - keep
   * it in step when adding another wipe here), creates a fresh anonymous
   * account, and drops back into first-launch onboarding.
   */
  const confirmReset = useCallback(async () => {
    triggerHaptic("warning");
    try {
      await clearAllData();
    } catch (err) {
      // `clearAllData` throws `ResetIncompleteError` when a non-atomic
      // multi-key clear leaves some keys behind. Surface that to the user
      // instead of pretending the reset succeeded - the leftover keys could
      // make the next session look corrupt or partially-onboarded.
      const message =
        err instanceof Error && err.message
          ? err.message
          : t("profile.main.reset.incompleteFallback");
      setInfoModal({
        title: t("profile.main.reset.incompleteTitle"),
        message: t("profile.main.reset.incompleteRetry", { message }),
      });
      return;
    }
    await clearPairingState();
    stopMonitoring();
    monitoringActiveRef.current = false;
    // RESET_KEYS only clears AsyncStorage - receipt photo files live in the
    // document directory and must be wiped separately or a fresh account
    // inherits the previous user's encrypted receipts on disk.
    await clearAllAttachments();
    // Same for auto-backup files: a reset means "erase my data", and a
    // fresh account must not be able to restore the previous user's world.
    await clearAllAutoBackups();
    // App-wide providers (connections, people, categories) sit above the
    // onboarding gate and survive the restart below - tell them storage was
    // wiped so they don't keep showing the previous user's data from memory.
    notifyDataChanged("reset");
    // The reminder settings key was just wiped (disabled by default), so any
    // pending check-in notifications are orphaned - cancel them now. Same
    // for keep-alive nudges: the debts they were planned from are gone.
    await cancelAllTrackingReminders();
    await cancelAllCardKeepAliveReminders();
    await cancelAllPaymentReminders();
    await cancelAllCardFeeReminders();
    setReminderSettings(null);
    await deleteAccount();
    // The fresh account starts with onboardingComplete=false, so the gate
    // below relaunches straight into the first-launch flow.
    const freshUser = await getOrCreateUser();
    await setPreferenceId(DEFAULT_CURRENCY_PREFERENCE_ID);
    // Storage was wiped but the coachmarks provider still holds "seen" state
    // in memory - reset it so the fresh account gets the first-launch tour.
    await replayCoachmarks();
    setUser(freshUser);
    setPairing(null);
    setLastSyncTime(null);
    // No "Done" modal here: restarting onboarding unmounts this screen (and
    // any modal it would present) immediately.
    restartOnboarding();
  }, [replayCoachmarks, restartOnboarding, setPreferenceId, t]);

  const closeTrackingReminders = useCallback(() => {
    setShowTrackingReminders(false);
    // Refresh the settings-row subtext with whatever was saved.
    void getTrackingReminderSettings().then(setReminderSettings);
  }, []);

  if (!user) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: showAmbientBackground ? "transparent" : colors.bg,
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: 32,
        }}
      >
        {loadFailed ? (
          <>
            <Text
              style={{
                color: colors.text,
                fontSize: 16,
                fontWeight: "600",
                marginBottom: 8,
                textAlign: "center",
              }}
            >
              {t("profile.main.loading.failedTitle")}
            </Text>
            <Text
              style={{
                color: colors.textDim,
                fontSize: 14,
                lineHeight: 20,
                textAlign: "center",
                marginBottom: 20,
              }}
            >
              {t("profile.main.loading.failedBody")}
            </Text>
            <TouchableOpacity
              style={{
                backgroundColor: colors.accent,
                paddingHorizontal: 28,
                paddingVertical: 10,
                borderRadius: 10,
              }}
              onPress={() => setLoadAttempt((n) => n + 1)}
              accessibilityRole="button"
              accessibilityLabel={t("profile.main.loading.tryAgainA11y")}
            >
              <Text style={{ color: colors.accentButtonText, fontSize: 15, fontWeight: "600" }}>
                {t("profile.main.loading.tryAgain")}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={{ color: colors.textDim, fontSize: 14 }}>
            {t("profile.main.loading.loading")}
          </Text>
        )}
      </View>
    );
  }

  return (
    <>
      <KeyboardAvoidingView
        behavior={Platform.OS === "android" ? "padding" : undefined}
        style={styles.screen}
      >
      <ScrollView
        ref={scrollRef}
        style={[
          styles.screen,
          {
            backgroundColor: showAmbientBackground ? "transparent" : colors.bg,
          },
        ]}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding },
          { paddingBottom: TAB_BAR_BASE_HEIGHT + insets.bottom + 24 },
        ]}
        automaticallyAdjustKeyboardInsets
        onScroll={onKeyboardInputScroll}
        scrollEventThrottle={16}
      >
        {/* ── Backup reminder banner ── */}
        <BackupReminderBanner
          backupState={backupState}
          onBackUpNow={() => dataSectionRef.current?.openExport()}
          onRefreshBackupState={refreshBackupState}
        />

        {/* ── Header ── */}
        <View style={[styles.titleSection, wide && desktopHeader.section]}>
          <Text
            style={[
              styles.appLabel,
              { color: colors.textDim },
              wide && desktopHeader.brandLine,
            ]}
          >
            BudgetArk
          </Text>
          <Text style={[styles.screenTitle, { color: colors.text }, wide && desktopHeader.text]}>
            {t("profile.main.header.title")}
          </Text>
          <Text
            style={[styles.screenSubtitle, { color: colors.textMuted }, wide && desktopHeader.text]}
          >
            {t("profile.main.header.subtitle")}
          </Text>
        </View>

        {/* Desktop: the settings take the main column; who you are, help
            and about the side one. One column, in this order, on phones. */}
        <DesktopSplit>
        <DesktopSide>

        {/* ── Mission Statement ── */}
        <MissionCard />

        {/* ── Profile Card (name + Ship's Log) ── */}
        <ProfileCard user={user} onUserUpdated={setUser} />

        {/* ── Support (feedback + Tip Jar; stays at the top - user request) ── */}
        {/* Desktop: still near the top - of the side column. */}
        <SupportSection
          newFeatureIds={newFeatureIds}
          onDismissNewBadge={dismissNewBadge}
          showTipJar={showTipJar}
          onOpenTipJar={() => setShowTipJar(true)}
          onCloseTipJar={() => setShowTipJar(false)}
          showInfo={setInfoModal}
        />
        </DesktopSide>

        {/* ── Appearance (Theme + Currency) ── */}
        <AppearanceSection
          scrollRef={scrollRef}
          newFeatureIds={newFeatureIds}
          onDismissNewBadge={dismissNewBadge}
          showThemeModal={showThemeModal}
          onOpenThemeModal={() => setShowThemeModal(true)}
          onCloseThemeModal={() => setShowThemeModal(false)}
        />

        {/* ── Partner Sync ── */}
        <PartnerSyncSection
          pairing={pairing}
          syncStatus={syncStatus}
          lastSyncTime={lastSyncTime}
          onPaired={handlePaired}
          onSyncNow={handleSyncNow}
          onSetHomeNetwork={handleSetHomeNetwork}
          onToggleAutoSync={handleToggleAutoSync}
          onUnpair={handleUnpair}
        />

        {/* ── Organize (categories, people, businesses) ── */}
        <OrganizeSection
          newFeatureIds={newFeatureIds}
          onDismissNewBadge={dismissNewBadge}
          peopleRef={peopleSectionRef}
          showManagePeople={showManagePeople}
          onOpenManagePeople={() => setShowManagePeople(true)}
          onCloseManagePeople={() => setShowManagePeople(false)}
          showManageBusinesses={showManageBusinesses}
          onOpenManageBusinesses={() => setShowManageBusinesses(true)}
          onCloseManageBusinesses={() => setShowManageBusinesses(false)}
        />

        {/* ── Data (Export & Backups, Import, Reset) ── */}
        <DataSection
          ref={dataSectionRef}
          showInfo={setInfoModal}
          onRefreshBackupState={refreshBackupState}
          onConfirmReset={confirmReset}
        />

        {/* ── Bank Connections (BYO API) ── */}
        <ConnectionsSection
          ref={connectionsSectionRef}
          newFeatureIds={newFeatureIds}
          onDismissNewBadge={dismissNewBadge}
        />

        {/* ── Settings (privacy, updates) ── */}
        <SettingsSection
          ref={settingsSectionRef}
          pairing={pairing}
          showInfo={setInfoModal}
          onCurrencyApplied={handleCurrencyApplied}
          newFeatureIds={newFeatureIds}
          onDismissNewBadge={dismissNewBadge}
          reminderSettings={reminderSettings}
          showTrackingReminders={showTrackingReminders}
          onOpenTrackingReminders={() => setShowTrackingReminders(true)}
          onCloseTrackingReminders={closeTrackingReminders}
        />

        <DesktopSide>
        {/* ── Help (feature guide) ── */}
        <HelpSection
          ref={helpSectionRef}
          scrollRef={scrollRef}
          newFeatureIds={newFeatureIds}
          onFeatureOpened={dismissNewBadge}
        />

        {/* ── About (release notes, github) ── */}
        <AboutSection
          showReleaseNotesModal={showReleaseNotesModal}
          onOpenReleaseNotes={() => setShowReleaseNotesModal(true)}
          onCloseReleaseNotes={() => setShowReleaseNotesModal(false)}
        />

        {/* ── App Info ── */}
        <View style={styles.appInfo}>
          <Text style={[styles.appInfoText, { color: colors.textMuted }]}>
            {t("profile.main.appVersion", { version: CURRENT_APP_VERSION || "?" })}
          </Text>
        </View>
        </DesktopSide>
        </DesktopSplit>
      </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Generic Info/Alert Modal ── */}
      <Modal
        visible={infoModal !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setInfoModal(null)}
      >
        <View style={styles.dialogOverlay}>
          <View
            style={[
              styles.dialogBox,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: colors.text }]}>
              {infoModal?.title}
            </Text>
            <Text style={[styles.dialogMessage, { color: colors.textDim }]}>
              {infoModal?.message}
            </Text>
            <View style={styles.dialogActions}>
              <TouchableOpacity
                style={[styles.dialogBtn, { backgroundColor: colors.accent }]}
                onPress={() => setInfoModal(null)}
              >
                <Text style={[styles.dialogBtnText, { color: colors.accentButtonText }]}>
                  {t("common.ok")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {coachmark}
    </>
  );
};

export default ProfileScreen;
