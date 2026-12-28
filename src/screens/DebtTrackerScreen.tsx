/**
 * BudgetArk - Debt Tracker Screen
 * File: src/screens/DebtTrackerScreen.tsx
 *
 * The primary screen of the app. Displays:
 * 1. A summary card with total debt, total paid, and overall progress ring
 * 2. A scrollable list of individual debt cards
 * 3. An "Add Debt" button that opens the AddDebtModal
 * 4. An empty state when no debts exist
 *
 * Data flow:
 * - On mount, loads debts from AsyncStorage via debtStorage utility
 * - All mutations (add, delete, pay) update both local state and storage
 * - Uses useCallback extensively to prevent unnecessary child re-renders
 */

import React, { useState, useCallback, useEffect, useRef } from "react";
import { usePresentAfterDismiss } from "../hooks/usePresentAfterDismiss";
import {
  View,
  Text,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  StyleSheet,
  InteractionManager,
  Modal,
  ScrollView,
  TextInput,
} from "react-native";
import ConfirmDialog from "../components/ConfirmDialog";
import ConfirmHost, { showConfirm } from "../components/ConfirmHost";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR_BASE_HEIGHT } from "../navigation/tabBarLayout";
import { useFabBottomOffset } from "../navigation/useFabBottomOffset";
import { useUndo } from "../undo/UndoProvider";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { parseMoneyInput } from "../utils/parseMoneyInput";
import { generateUUID } from "../utils/uuid";
import {
  AssetAccount,
  Debt,
  DebtMilestoneKey,
  DebtMilestonePlan,
  DebtOwner,
  BudgetEntry,
  NewDebtInput,
  Payment,
  RootTabParamList,
  SavingsGoal,
  ExternalAccountLink,
} from "../types";
import {
  getDebts,
  addDebt,
  getPayments,
  saveDebts,
  deleteDebt,
  restoreDebt,
  recordPayment,
  deletePayment,
  updateDebt,
  getPayoffStrategyPreference,
  savePayoffStrategyPreference,
} from "../storage/debtStorage";
import { subscribeDataChanged } from "../storage/dataChangeNotifier";
import { buildEntryDateISO, localYearMonth } from "../utils/entryDate";
import {
  dismissDebtDueForMonth,
  getDebtDueDismissals,
  type DebtDueDismissals,
} from "../storage/debtDueReminderStorage";
import {
  debtsDueOrOverdueNeedingPrompt,
  upcomingDebtDuesWithin,
} from "../utils/debtDueCalendar";
import { getMonthKey } from "../utils/budgetMonths";
import { minimumDuePaymentId } from "../utils/debtPaymentDedupe";
import DebtDueReminderBanner from "../components/DebtDueReminderBanner";
import DebtDuePaymentPromptModal from "../components/DebtDuePaymentPromptModal";
import CardKeepAliveBanner from "../components/CardKeepAliveBanner";
import CardBenefitsCard from "../components/CardBenefitsCard";
import CardBenefitsModal from "../components/CardBenefitsModal";
import {
  applyCardSetting,
  cardNowProgress,
  cardVerdict,
  dismissFeeNotice,
  feeNotices,
} from "../utils/cardBenefits";
import CardFeeBanner from "../components/CardFeeBanner";
import CardOfferBanner from "../components/CardOfferBanner";
import {
  BONUS_NOTICE_DAYS,
  INTRO_NOTICE_DAYS,
  bonusProgress,
  closeDebtInsights,
  debtHasInsights,
  dismissOfferNotice,
  introAprStatus,
  offerNotices,
  purgeDebtInsights,
  reopenDebtInsights,
  restoreDebtInsights,
  setCardOffers,
} from "../utils/cardOffers";
import { summarizeInterest } from "../utils/cardInterest";
import { useCardBenefits } from "../hooks/useCardBenefits";
import {
  dismissCardKeepAliveForMonth,
  getCardKeepAliveDismissals,
  type CardKeepAliveDismissals,
} from "../storage/cardKeepAliveDismissalStorage";
import { rescheduleCardKeepAliveReminders } from "../notifications/cardKeepAliveReminders";
import { getSavingsGoals } from "../storage/savingsGoalStorage";
import { getAssetAccounts } from "../storage/assetAccountStorage";
import { categoryLabel } from "../i18n/categoryLabel";
import { getEmergencyFundSource, sumEmergencyFundEntries, withFundTarget } from "../utils/emergencyFund";
import { getBudgetEntries, addBudgetEntry, deleteBudgetEntries } from "../storage/budgetStorage";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { syncNetWorthSnapshot } from "../storage/netWorthSnapshotStorage";
import {
  getDebtMilestonePlan,
  saveDebtMilestonePlan,
  updateDebtMilestoneStep,
} from "../storage/debtMilestoneStorage";
import { consumeArkSetupPromptRequest } from "../storage/arkSetupStorage";
import DebtCard from "../components/DebtCard";
import SheetKeyboardAvoider from "../components/SheetKeyboardAvoider";
import DebtFreeCountdownCard from "../components/DebtFreeCountdownCard";
import GlobalSearchModal from "../components/GlobalSearchModal";
import AddDebtModal, { type DebtBankLinkExtras } from "../components/AddDebtModal";
import { getLinks } from "../storage/externalAccountLinksStorage";
import { linkAccountToDebt } from "../services/connections/connectionsService";
import { linkUpdatesDebtBalance } from "../services/connections/debtBalances";
import ProgressRing from "../components/ProgressRing";
import PaymentHistoryModal from "../components/PaymentHistoryModal";
import DebtPayoffCelebrationModal from "../components/DebtPayoffCelebrationModal";
import DebtPaymentCelebrationModal from "../components/DebtPaymentCelebrationModal";
import { triggerHaptic } from "../utils/haptics";
import { useAchievements } from "../achievements/AchievementsProvider";
import { useTipJar } from "../tipjar/TipJarProvider";
import type { TipNudgeCopy } from "../utils/tipJarNudge";
import { describeUnsolvablePayoff, simulatePayoffPlan } from "../utils/calculations";
import {
  computeMilestoneProgress,
  shouldPromoteSecuredDebts,
  sortDebtsForPayoff,
  summarizeDebtTotals,
  type ComputedMilestone,
  type PayoffStrategy,
  emergencyFundTarget,
  ESSENTIAL_CATEGORIES,
  milestoneSpendInputs,
} from "../utils/debtTrackerMath";
import { keelDebtSuggestion } from "../utils/arkProgress";
import { describeError } from "../utils/errorMessage";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useTheme } from "../theme/ThemeProvider";
import { useDensity } from "../theme/DensityProvider";
import { useWideScreen, usePagePadding, usePageGrid } from "../theme/useWideScreen";
import { DESKTOP_HEADER_TOP, desktopHeader } from "../theme/desktopHeader";
import DesktopSplit, { DesktopSide } from "../components/DesktopSplit";
import { useCurrency } from "../currency/CurrencyProvider";
import { useTabCoachmark } from "../onboarding/useTabCoachmark";
import { useCoachmarkAnchor } from "../onboarding/CoachmarkAnchorContext";
import type { ThemeColors } from "../theme/themes";
import type { DensityTokens } from "../theme/density";
import { isCreditCardDebt } from "../utils/debtType";

/**
 * FAB layout constants. The vertical offset derives from the live bottom
 * safe-area inset via useFabBottomOffset() so the FAB always clears the tab
 * bar (whose height also grows with that inset). Keep RIGHT/SIZE in sync
 * with styles.fab below.
 */
const FAB_RIGHT = 20;
const FAB_SIZE = 52;


type DebtOwnerFilter = "all" | DebtOwner;

/** A step's target as the editor shows it; empty when it has none. */
const targetText = (step: ComputedMilestone | undefined): string =>
  typeof step?.targetAmount === "number" && Number.isFinite(step.targetAmount)
    ? String(Math.round(step.targetAmount))
    : "";

const formatPayoffMonths = (t: TFunction, months: number): string => {
  if (!Number.isFinite(months)) return t("debts.screen.payoff.notSolvable");
  if (months <= 0) return t("debts.screen.payoff.zeroMonths");
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  if (years <= 0) return t("debts.screen.payoff.months", { count: remainingMonths });
  if (remainingMonths <= 0) return t("debts.screen.payoff.years", { count: years });
  return t("debts.screen.payoff.yearsMonths", { years, months: remainingMonths });
};

const MILESTONE_CONGRATS_KEYS = {
  keel: "debts.screen.milestones.congrats.keel",
  hull: "debts.screen.milestones.congrats.hull",
  deck: "debts.screen.milestones.congrats.deck",
  supplies: "debts.screen.milestones.congrats.supplies",
  gather_animals: "debts.screen.milestones.congrats.gather_animals",
  moorings: "debts.screen.milestones.congrats.moorings",
  sail: "debts.screen.milestones.congrats.sail",
} as const satisfies Partial<Record<DebtMilestoneKey, string>>;

const getMilestoneCongratsMessage = (t: TFunction, key: DebtMilestoneKey): string =>
  t(MILESTONE_CONGRATS_KEYS[key as keyof typeof MILESTONE_CONGRATS_KEYS] ?? "debts.screen.milestones.congrats.default");

const MILESTONE_ACTION_KEYS = {
  supplies: "debts.screen.milestones.action.supplies",
  gather_animals: "debts.screen.milestones.action.gather_animals",
  moorings: "debts.screen.milestones.action.moorings",
  sail: "debts.screen.milestones.action.sail",
} as const satisfies Partial<Record<DebtMilestoneKey, string>>;

const getMilestoneBuildActionLabel = (t: TFunction, key: DebtMilestoneKey): string =>
  t(MILESTONE_ACTION_KEYS[key as keyof typeof MILESTONE_ACTION_KEYS] ?? "debts.screen.milestones.action.default");

const getNewlyPaidOffDebt = (
  previousDebts: Debt[],
  nextDebts: Debt[]
): Debt | null => {
  const previousById = new Map(previousDebts.map((debt) => [debt.id, debt]));

  for (const nextDebt of nextDebts) {
    const previousDebt = previousById.get(nextDebt.id);
    if (!previousDebt) continue;
    if (previousDebt.balance > 0 && nextDebt.balance <= 0) {
      return nextDebt;
    }
  }

  return null;
};

/**
 * Refresh the net-worth snapshot after a debt write that already landed.
 * Deliberately never rejects: a failure here must not read as "the save
 * failed" to the caller, and the next successful write rebuilds the snapshot.
 */
const refreshNetWorthSnapshot = async (): Promise<void> => {
  try {
    await syncNetWorthSnapshot();
  } catch (error) {
    if (__DEV__) console.error("Net worth snapshot refresh failed:", error);
  }
};

const DebtTrackerScreen: React.FC = () => {
  const { runCheck: notifyAchievementCheck } = useAchievements();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [pendingDeleteDebt, setPendingDeleteDebt] = useState<Debt | null>(null);
  const [deleteInsightsToo, setDeleteInsightsToo] = useState(false);
  const [strategy, setStrategy] = useState<PayoffStrategy>("custom");
  const [showHistory, setShowHistory] = useState(false);
  const [hullExtraDraft, setHullExtraDraft] = useState("100");
  const [ownerFilter, setOwnerFilter] = useState<DebtOwnerFilter>("all");
  const [milestonePlan, setMilestonePlan] = useState<DebtMilestonePlan | null>(null);
  const [showMilestonesModal, setShowMilestonesModal] = useState(false);
  const [showBenefitsModal, setShowBenefitsModal] = useState(false);
  const [markedSavings, setMarkedSavings] = useState(0);
  // Live asset accounts, for the EF-designated-accounts resolution: when any
  // savings account is flagged as the emergency fund, Keel/Deck progress
  // tracks the flagged accounts' combined balance instead of Savings entries.
  const [assetAccounts, setAssetAccounts] = useState<AssetAccount[]>([]);
  const [retirementInvestingMonthly, setRetirementInvestingMonthly] = useState(0);
  const [monthlyEssentialsEstimate, setMonthlyEssentialsEstimate] = useState(3000);
  const [essentialsAssumed, setEssentialsAssumed] = useState(true);
  const [expandedMilestones, setExpandedMilestones] = useState<
    Record<DebtMilestoneKey, boolean>
  >({
    keel: false,
    hull: false,
    deck: false,
    supplies: false,
    gather_animals: false,
    moorings: false,
    sail: false,
  });
  // Only what was typed since the screen opened; a step without a draft shows
  // its own target, so Deck's estimate stays live until the user types.
  const [targetDraftByStep, setTargetDraftByStep] = useState<
    Partial<Record<DebtMilestoneKey, string>>
  >({});
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  /** A storage read failed on the last load - see LoadErrorBanner. */
  const [loadError, setLoadError] = useState(false);
  const [savingsDraft, setSavingsDraft] = useState("");
  /**
   * Inline undo for the milestone savings editor. The Set button and the
   * +/- chips write a Savings budget entry on a single tap, inside a
   * full-screen Modal where the global undo snackbar can't be seen - so the
   * way back sits right under the chips. Consecutive taps accumulate: one
   * Undo returns to the amount from before the first of them.
   */
  const [savingsUndo, setSavingsUndo] = useState<{
    entryIds: string[];
    from: number;
    to: number;
    /** markedSavings before the first change, restored by Undo. */
    markedBefore: number;
  } | null>(null);
  const [celebrationDebt, setCelebrationDebt] = useState<Debt | null>(null);
  // The occasional Tip Jar note riding the payoff celebration (null = none).
  const [celebrationNudge, setCelebrationNudge] = useState<TipNudgeCopy | null>(null);
  // Lighter "payment logged" confetti for a confirmed reminder payment that
  // didn't clear the debt (a full payoff uses celebrationDebt instead).
  const [paymentCelebration, setPaymentCelebration] = useState<{
    debt: Debt;
    amount: number;
    nudge: TipNudgeCopy | null;
  } | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  /* "Now" for the Debt-Free Countdown. Stamped when the focus-effect load
   * lands (render must stay pure, so no new Date() during render); each
   * focus re-stamps it, which is all the freshness day-granularity needs. */
  const [countdownNow, setCountdownNow] = useState<Date | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  /** Reference time for search date presets - stamped when the sheet opens,
   * never in render (react-hooks/purity). */
  const [searchNow, setSearchNow] = useState<Date | null>(null);
  /** Budget entries are loaded for milestone math anyway; kept in state so
   * the global search sheet can search them from this tab too. */
  const [entriesForSearch, setEntriesForSearch] = useState<BudgetEntry[]>([]);
  // Card Benefits tracker: re-read whenever this tab reloads (focus, a
  // finished bank sync) - countdownNow is restamped on every load.
  const cardBenefits = useCardBenefits(entriesForSearch, countdownNow);
  const [dueDismissals, setDueDismissals] = useState<DebtDueDismissals>({});
  const [duePromptDebt, setDuePromptDebt] = useState<Debt | null>(null);
  const [keepAliveDismissals, setKeepAliveDismissals] =
    useState<CardKeepAliveDismissals>({});
  /**
   * Per-device bank-account links (ExternalAccountLink.debtId): which card
   * gets its balance from which connected account. Drives the "Balance from
   * <account>" line on DebtCard; the balance itself arrives via bank sync
   * and the dataChangeNotifier reload.
   */
  const [bankLinks, setBankLinks] = useState<ExternalAccountLink[]>([]);

  const navigation =
    useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const route = useRoute<RouteProp<RootTabParamList, "DebtTracker">>();

  const { t } = useTranslation();
  const { colors, showAmbientBackground } = useTheme();
  const { tokens } = useDensity();
  const { formatCurrency, preference } = useCurrency();
  const insets = useSafeAreaInsets();
  const fabBottom = useFabBottomOffset(insets.bottom);
  const { pushUndo } = useUndo();
  const coachmark = useTabCoachmark("DebtTracker");
  const listRef = useRef<FlatList<Debt>>(null);
  const anchorSummary = useCoachmarkAnchor("debts-summary-card", { scrollRef: listRef });
  const anchorMilestones = useCoachmarkAnchor("debts-milestones-card", { scrollRef: listRef });
  // FAB anchor is a phantom View rendered alongside the FAB at the exact same
  // layout position. The earlier computed-rect approach drifted on Android
  // when window-inset assumptions diverged from the screen's coordinate
  // space; using a real ref + measureInWindow means the spotlight lands
  // wherever the FAB actually paints, by definition.
  const anchorDebtsFab = useCoachmarkAnchor("debts-fab");

  const styles = React.useMemo(() => makeStyles(colors, tokens), [colors, tokens]);
  // Desktop page layout (sidebar showing): header top-left, summary and
  // notices side by side, debts as a grid.
  const wide = useWideScreen();
  const pagePadding = usePagePadding();
  const debtGrid = usePageGrid();
  const debtColumns = debtGrid.columns;
  const presentAfterDismiss = usePresentAfterDismiss();
  const { noteWin, showNudgeToast, openTipJar } = useTipJar();

  const primeMilestonesModal = useCallback((plan: DebtMilestonePlan) => {
    setTargetDraftByStep({});
    const currentStep = plan.steps.find((step) => step.key === plan.currentStepKey);
    const shouldExpandCurrent = !!currentStep && !currentStep.isCompleted;
    setExpandedMilestones({
      keel: shouldExpandCurrent && plan.currentStepKey === "keel",
      hull: shouldExpandCurrent && plan.currentStepKey === "hull",
      deck: shouldExpandCurrent && plan.currentStepKey === "deck",
      supplies: shouldExpandCurrent && plan.currentStepKey === "supplies",
      gather_animals: shouldExpandCurrent && plan.currentStepKey === "gather_animals",
      moorings: shouldExpandCurrent && plan.currentStepKey === "moorings",
      sail: shouldExpandCurrent && plan.currentStepKey === "sail",
    });
  }, []);

  // Bumped when partner sync / bank sync / an import writes storage while
  // this tab is mounted; a dep of the focus loader below so it re-runs and
  // the screen shows the merged debts/payments instead of a stale snapshot.
  const [reloadTick, setReloadTick] = useState(0);
  useEffect(
    () => subscribeDataChanged(() => setReloadTick((tick) => tick + 1)),
    []
  );

  /** Load debts from device storage whenever this tab is focused */
  useFocusEffect(
    useCallback(() => {
      // Cancellation flag - guards every setState after an await so a stale
      // load can't overwrite a newer one's state on rapid tab thrash.
      let cancelled = false;
      const loadDebts = async () => {
        try {
          const [
            stored,
            storedPayments,
            storedDismissals,
            budgetEntries,
            storedMilestones,
            savedStrategy,
            storedGoals,
            shouldOpenArkSetup,
            storedKeepAliveDismissals,
            storedAssetAccounts,
            storedLinks,
          ] = await Promise.all([
            getDebts(),
            getPayments(),
            getDebtDueDismissals(),
            getBudgetEntries(),
            getDebtMilestonePlan(),
            getPayoffStrategyPreference(),
            getSavingsGoals(),
            consumeArkSetupPromptRequest(),
            getCardKeepAliveDismissals(),
            getAssetAccounts(),
            // Display-only: a link-store hiccup must not block the debts.
            getLinks().catch((): ExternalAccountLink[] => []),
          ]);
          if (cancelled) return;
          // Filter out any corrupted entries from earlier sessions
          const valid = stored.filter(
            (d) =>
              d &&
              typeof d.id === "string" &&
              typeof d.balance === "number" &&
              typeof d.originalBalance === "number" &&
              d.originalBalance > 0
          );
          if (valid.length !== stored.length) {
            // Clean up corrupted data
            await saveDebts(valid);
          }
          if (cancelled) return;
          setDebts(valid);
          setPayments(storedPayments);
          setEntriesForSearch(budgetEntries);
          setCountdownNow(new Date());
          setDueDismissals(storedDismissals);
          setKeepAliveDismissals(storedKeepAliveDismissals);
          setBankLinks(storedLinks);
          // The "minimum due today" prompt is now opened on app launch by the
          // app-root DebtDueReminderHost (so it fires regardless of the active
          // tab). Auto-opening it here too would stack a second copy when the
          // Debts tab is focused. The in-tab reminder banner below still opens
          // this screen's own prompt on demand.
          setMilestonePlan(storedMilestones);
          if (shouldOpenArkSetup) {
            primeMilestonesModal(storedMilestones);
            setShowMilestonesModal(true);
          }
          if (savedStrategy) {
            setStrategy(savedStrategy);
          }
          setSavingsGoals(storedGoals);
          setAssetAccounts(storedAssetAccounts);

          // Emergency-fund / keel reserve. Only Savings entries the user
          // marked for the fund count here - Retirement and Investing flow into the
          // gather_animals milestone via retirementInvestingMonthly below
          // because those funds aren't liquid emergency money.
          setMarkedSavings(sumEmergencyFundEntries(budgetEntries));

          const spend = milestoneSpendInputs(budgetEntries);
          setRetirementInvestingMonthly(spend.retirementInvestingMonthly);
          setMonthlyEssentialsEstimate(spend.monthlyEssentialsEstimate);
          setEssentialsAssumed(spend.essentialsAssumed);
          setLoadError(false);
        } catch (error) {
          if (cancelled) return;
          if (__DEV__) console.error("Failed to load debts:", error);
          // Deliberately no setDebts([]) here: a failed read is not "no
          // debts". The last good load stays on screen (nothing, on a cold
          // start) under a banner that says the read failed and offers a
          // retry - an empty list alone reads as every debt being gone.
          setLoadError(true);
        }
      };
      loadDebts();
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- reloadTick re-runs the loader after a background write (see its declaration)
    }, [primeMilestonesModal, reloadTick])
  );

  // A keep-alive notification tap (or the Bridge banner) navigates here with
  // openKeepAlive set. The banner sits at the top of the list, so the only
  // action is scrolling it into view. Deferred past the tab-switch
  // transition, matching the openInbox pattern on BudgetScreen.
  React.useEffect(() => {
    if (!route.params?.openKeepAlive) return;
    const task = InteractionManager.runAfterInteractions(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
      navigation.setParams({ openKeepAlive: undefined });
    });
    return () => task.cancel();
  }, [navigation, route.params?.openKeepAlive]);

  // A payment result tap in the Budget tab's search sheet navigates here
  // with openHistory set. Deferred past the tab-switch transition -
  // presenting a Modal mid-navigation is the iOS silent-present failure
  // this codebase keeps hitting.
  React.useEffect(() => {
    if (!route.params?.openHistory) return;
    const task = InteractionManager.runAfterInteractions(() => {
      setShowHistory(true);
      navigation.setParams({ openHistory: undefined });
    });
    return () => task.cancel();
  }, [navigation, route.params?.openHistory]);

  /** "I used it" on a card's keep-alive tracker: stamp now, replan nudges. */
  const handleKeepAliveUse = useCallback(async (debtId: string) => {
    try {
      const updated = await updateDebt(debtId, {
        keepAliveLastUsedAt: new Date().toISOString(),
      });
      setDebts(updated);
      void rescheduleCardKeepAliveReminders();
      triggerHaptic("success");
    } catch (error) {
      triggerHaptic("error");
      showConfirm(
        t("debts.screen.alerts.couldntSave"),
        describeError(error, t("debts.screen.alerts.keepAliveUse")),
      );
    }
  }, [t]);

  /** "Later" on the keep-alive banner: mute that card for this month. */
  const handleKeepAliveDismiss = useCallback(async (debt: Debt) => {
    try {
      await dismissCardKeepAliveForMonth(debt.id);
      setKeepAliveDismissals(await getCardKeepAliveDismissals());
    } catch (error) {
      triggerHaptic("error");
      showConfirm(
        t("debts.screen.alerts.couldntSave"),
        describeError(error, t("debts.screen.alerts.keepAliveMute")),
      );
    }
  }, [t]);

  const filteredDebts = React.useMemo(() => {
    return ownerFilter === "all"
      ? debts
      : debts.filter((debt) => debt.owner === ownerFilter);
  }, [debts, ownerFilter]);

  /** Derived summary values */
  const { totalDebt, totalPaid, overallPercent } = React.useMemo(
    () => summarizeDebtTotals(filteredDebts),
    [filteredDebts]
  );
  const totalMine = debts
    .filter((debt) => debt.owner === "mine")
    .reduce((sum, debt) => sum + debt.balance, 0);
  const totalPartner = debts
    .filter((debt) => debt.owner === "partner")
    .reduce((sum, debt) => sum + debt.balance, 0);
  const totalJoint = debts
    .filter((debt) => debt.owner === "joint")
    .reduce((sum, debt) => sum + debt.balance, 0);

  // EF-designated savings accounts (Bridge account editor). When any exist,
  // Keel and Deck track the flagged accounts' combined balance - the same
  // value the Bridge emergency-fund card shows - instead of the goal and
  // marked Savings entries, and the manual "Set Savings" editor is hidden.
  const efSource = React.useMemo(
    () => getEmergencyFundSource(assetAccounts),
    [assetAccounts]
  );
  // Same rule as resolveEmergencyFundAmount; the raw sum is kept because the
  // editor below logs the difference to it.
  const storedReserve =
    (savingsGoals.find((goal) => goal.category === "emergency_fund")?.currentAmount ?? 0) +
    markedSavings;
  const effectiveReserve = efSource.linked
    ? efSource.linkedAmount
    : Math.max(0, storedReserve);

  const computedMilestones = React.useMemo<ComputedMilestone[]>(
    () =>
      computeMilestoneProgress({
        plan: milestonePlan,
        debts,
        savingsGoals,
        effectiveReserve,
        monthlyEssentialsEstimate,
        retirementInvestingMonthly,
        formatCurrency,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t: the helper output is translated; recompute after a language switch
    [
      debts,
      effectiveReserve,
      formatCurrency,
      milestonePlan,
      monthlyEssentialsEstimate,
      retirementInvestingMonthly,
      savingsGoals,
      t,
    ]
  );

  const currentMilestone =
    computedMilestones.find((step) => step.key === milestonePlan?.currentStepKey) ||
    computedMilestones[0] ||
    null;
  const orderedMilestones = React.useMemo(() => {
    const completed = computedMilestones.filter((step) => step.isCompleted);
    const inProgress = computedMilestones.filter((step) => !step.isCompleted);
    return [...completed, ...inProgress];
  }, [computedMilestones]);
  const currentMilestoneKey = currentMilestone?.key;
  const currentMilestoneIndex = currentMilestone
    ? computedMilestones.findIndex((step) => step.key === currentMilestone.key)
    : 0;
  const allMilestonesCompleted =
    computedMilestones.length > 0 && computedMilestones.every((step) => step.isCompleted);
  const runwayMonths = monthlyEssentialsEstimate > 0 ? effectiveReserve / monthlyEssentialsEstimate : 0;
  const fundTarget = emergencyFundTarget(milestonePlan, monthlyEssentialsEstimate);
  const activeSavingsGoal = React.useMemo(() => {
    const openGoals = withFundTarget(savingsGoals, fundTarget.amount)
      .map((goal) =>
        goal.category === "emergency_fund" ? { ...goal, currentAmount: effectiveReserve } : goal
      )
      .filter((goal) => goal.currentAmount < goal.targetAmount);
    if (openGoals.length === 0) return null;
    const emergencyGoal = openGoals.find((goal) => goal.category === "emergency_fund");
    return emergencyGoal || openGoals[0];
  }, [effectiveReserve, fundTarget.amount, savingsGoals]);

  // Payoff comparison calculations for Hull step.
  // Hull covers non-mortgage debt (credit + car), so the simulator should
  // not roll the mortgage into the projection - feeding it the house would
  // make the months-to-payoff and total-interest numbers reflect a full
  // mortgage payoff instead of the Hull goal.
  const payoffActiveDebts = React.useMemo(
    () => debts.filter((d) => d.balance > 0 && d.debtClass !== "house"),
    [debts]
  );
  // Follows the target as it is typed. A suggestion only: nothing is capped.
  const keelSuggestion = keelDebtSuggestion(
    parseMoneyInput(
      targetDraftByStep.keel ?? targetText(computedMilestones.find((step) => step.key === "keel"))
    ) ?? NaN,
    payoffActiveDebts.reduce((sum, debt) => sum + debt.balance, 0),
    preference.currencyCode
  );
  const hullExtraAmount = React.useMemo(() => {
    const parsed = parseMoneyInput(hullExtraDraft) ?? NaN;
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }, [hullExtraDraft]);
  const avalancheBase = React.useMemo(() => simulatePayoffPlan(payoffActiveDebts, "avalanche", 0), [payoffActiveDebts]);
  const avalancheWhatIf = React.useMemo(() => simulatePayoffPlan(payoffActiveDebts, "avalanche", hullExtraAmount), [payoffActiveDebts, hullExtraAmount]);
  const snowballBase = React.useMemo(() => simulatePayoffPlan(payoffActiveDebts, "snowball", 0), [payoffActiveDebts]);
  const snowballWhatIf = React.useMemo(() => simulatePayoffPlan(payoffActiveDebts, "snowball", hullExtraAmount), [payoffActiveDebts, hullExtraAmount]);
  /**
   * Why the minimums-only plan isn't solvable, naming the debt(s) whose
   * minimum can't beat their interest. Method-independent: with no extra
   * payment both simulations only pay minimums, so one note serves both
   * cards. Null while the plan is solvable.
   */
  const hullUnsolvableNote = React.useMemo(
    () =>
      avalancheBase.isPayoffPossible
        ? null
        : describeUnsolvablePayoff(payoffActiveDebts, formatCurrency),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t: the helper output is translated; recompute after a language switch
    [avalancheBase.isPayoffPossible, payoffActiveDebts, formatCurrency, t]
  );
  /**
   * Interest line under a method column. An unsolvable plan's
   * totalInterestPaid is whatever accrued before the simulation gave up -
   * a truncated number that can run to thousands of dollars and means
   * nothing as a "total", so render a dash instead of printing it.
   */
  const formatPayoffInterest = useCallback(
    (plan: { monthsToPayoff: number; totalInterestPaid: number }): string =>
      Number.isFinite(plan.monthsToPayoff)
        ? t("debts.screen.payoff.interest", { amount: formatCurrency(plan.totalInterestPaid) })
        : t("debts.screen.payoff.interestDash"),
    [formatCurrency, t]
  );
  /**
   * "Save $X • N mo faster" line under each method card. An unsolvable base
   * plan reports monthsToPayoff: Infinity and a truncated interest total,
   * so raw subtraction renders "Infinity mo faster" / "NaN mo faster" with a
   * meaningless dollar figure - describe the outcome instead.
   */
  const formatPlanSavings = useCallback(
    (
      base: { monthsToPayoff: number; totalInterestPaid: number },
      whatIf: { monthsToPayoff: number; totalInterestPaid: number }
    ): string => {
      if (!Number.isFinite(base.monthsToPayoff)) {
        return Number.isFinite(whatIf.monthsToPayoff)
          ? t("debts.screen.payoff.makesPossible")
          : t("debts.screen.payoff.stillNotEnough");
      }
      const saved = Math.max(0, base.totalInterestPaid - whatIf.totalInterestPaid);
      const faster = Math.max(0, base.monthsToPayoff - whatIf.monthsToPayoff);
      return t("debts.screen.payoff.savings", { amount: formatCurrency(saved), months: faster });
    },
    [formatCurrency, t]
  );

  const payoffRecommendation = React.useMemo(() => {
    if (!avalancheWhatIf.isPayoffPossible || !snowballWhatIf.isPayoffPossible) {
      return t("debts.screen.payoff.rec.increase");
    }
    if (avalancheWhatIf.totalInterestPaid < snowballWhatIf.totalInterestPaid) {
      return t("debts.screen.payoff.rec.avalanche");
    }
    if (snowballWhatIf.totalInterestPaid < avalancheWhatIf.totalInterestPaid) {
      return t("debts.screen.payoff.rec.snowball");
    }
    return t("debts.screen.payoff.rec.tie");
  }, [avalancheWhatIf, snowballWhatIf, t]);

  /**
   * Points the chosen connected-account link at this debt ("this bank
   * account IS this card": balance mirroring + keep-alive auto-stamping,
   * see ExternalAccountLink.debtId) through the same service the wizard
   * and the Connections manager use (linkAccountToDebt), so all three
   * entry points enforce the same rules: one account per card (any other
   * link that fed this card lets go of it) and one balance destination per
   * account (a card replaces a Bridge target). Its balance seed is a no-op
   * here: the modal already submitted the bank's last-known balance as the
   * debt's balance when mirroring is on. Best-effort: the debt save must
   * not fail on a link hiccup. Applies to every debt type (cards and loans);
   * no-op when extras are undefined.
   */
  const applyBankLink = useCallback(
    async (debtId: string, extras?: DebtBankLinkExtras) => {
      if (!extras) return;
      try {
        if (extras.linkId) {
          await linkAccountToDebt(extras.linkId, debtId, {
            updateBalance: extras.updateBalance,
          });
        } else {
          // "Not connected": unlink every account that fed this card.
          for (const link of await getLinks()) {
            if (link.debtId === debtId) await linkAccountToDebt(link.id, null);
          }
        }
        setBankLinks(await getLinks());
      } catch (error) {
        if (__DEV__) console.error("Bank link update failed:", error);
      }
    },
    []
  );

  /**
   * Save the card-type setting from the edit sheet (card benefits live in
   * their own per-device store, keyed by this debt's id). Best-effort like
   * the bank link: the debt is already saved and must not report failure.
   */
  const applyCardBenefitsUpdate = cardBenefits.apply;
  const cardBenefitsState = cardBenefits.state;
  const applyCardType = useCallback(
    async (debtId: string, name: string, extras?: DebtBankLinkExtras) => {
      const card = extras?.card;
      const offers = extras?.offers;
      if (!card && !offers) return;
      try {
        const nowISO = new Date().toISOString();
        await applyCardBenefitsUpdate((state) => {
          const typed = card
            ? applyCardSetting(state, {
                debtId,
                name,
                accountKey: card.accountKey,
                accountName: card.accountName,
                setting: card.setting,
                nowISO,
              })
            : state;
          return offers ? setCardOffers(typed, debtId, offers) : typed;
        });
      } catch (error) {
        if (__DEV__) console.error("Card type update failed:", error);
      }
    },
    [applyCardBenefitsUpdate]
  );

  /** Add a new debt */
  const handleAddDebt = useCallback(async (
    input: NewDebtInput,
    bankLink?: DebtBankLinkExtras
  ): Promise<boolean> => {
    const now = new Date().toISOString();
    const newDebt: Debt = {
      ...input,
      id: generateUUID(),
      createdAt: now,
      updatedAt: now,
    };
    // Deliberately the storage-level append, not saveDebts([...debts, new]):
    // after a failed load this screen's list is empty (see loadError), and
    // saveDebts treats its input as the whole live collection - it would
    // drop every stored debt that is missing from it.
    let updated: Debt[];
    try {
      updated = await addDebt(newDebt);
    } catch (error) {
      // false tells the modal to stay open with the form intact for a retry.
      triggerHaptic("error");
      showConfirm(
        t("debts.screen.alerts.couldntSave"),
        describeError(error, t("debts.screen.alerts.addFailed")),
      );
      return false;
    }
    // The debt is on disk from here on, so nothing below may report a
    // failed save: the follow-up steps only refresh derived state.
    setDebts(updated);
    await applyBankLink(newDebt.id, bankLink);
    await applyCardType(newDebt.id, newDebt.name, bankLink);
    void rescheduleCardKeepAliveReminders();
    await refreshNetWorthSnapshot();
    setShowModal(false);
    void notifyAchievementCheck();
    // The read works again, so pull in what the failed load never set
    // (payments, milestones, ...) and let the loader clear the banner.
    if (loadError) setReloadTick((tick) => tick + 1);
    return true;
  }, [applyBankLink, applyCardType, loadError, notifyAchievementCheck, t]);

  const advanceDuePrompt = useCallback(
    (
      debtList: Debt[],
      paymentList: Payment[],
      dismissals: DebtDueDismissals,
      skipDebtId?: string
    ) => {
      const due = debtsDueOrOverdueNeedingPrompt(
        debtList,
        paymentList,
        dismissals
      );
      const next = due.find((debt) => debt.id !== skipDebtId);
      setDuePromptDebt(next ?? null);
    },
    []
  );

  /** Record a payment against a debt */
  const handlePayment = useCallback(async (
    debtId: string,
    amount: number,
    opts?: { suppressCelebration?: boolean; paymentId?: string }
  ) => {
    const paymentNow = new Date().toISOString();
    // Manual payments get a random id; the due prompt passes a
    // deterministic one so the same month's minimum logged on both paired
    // phones merges to a single record instead of double-counting.
    const result = await recordPayment({
      id: opts?.paymentId ?? generateUUID(),
      debtId,
      amount,
      date: paymentNow,
      updatedAt: paymentNow,
    });
    // The payment is on disk from here on. Nothing below may reject: the
    // card treats a rejection as "payment not saved" and invites a retry,
    // which would record it twice. Each follow-up step is deliberately
    // caught on its own - they only refresh derived state, which the next
    // load rebuilds anyway.
    const paidOffDebt = getNewlyPaidOffDebt(debts, result.debts);
    setDebts(result.debts);
    let freshPayments = result.payments;
    try {
      freshPayments = await getPayments();
    } catch (error) {
      if (__DEV__) console.error("Failed to reload payments after a payment:", error);
    }
    setPayments(freshPayments);
    // Every payment counts as a win; only the occasional one (utils/
    // tipJarNudge cadence) comes back with Tip Jar copy to show.
    let nudge: Awaited<ReturnType<typeof noteWin>> = null;
    try {
      nudge = await noteWin(
        paidOffDebt ? { kind: "debt-payoff", label: paidOffDebt.name } : { kind: "debt-payment" }
      );
    } catch (error) {
      if (__DEV__) console.error("Failed to note the payment win:", error);
    }
    if (paidOffDebt) {
      // Callers with their own Modal open (the due prompt) suppress this
      // and present the celebration themselves after their dismiss
      // animation - presenting while another Modal is dismissing leaves
      // one of the two hidden on iOS.
      if (!opts?.suppressCelebration) {
        setCelebrationNudge(nudge);
        setCelebrationDebt(paidOffDebt);
      }
    } else {
      triggerHaptic("success");
      // The card's inline pay field has no sheet open, so the note floats
      // up above the tab bar; a suppressed caller shows it in its own sheet.
      if (nudge && !opts?.suppressCelebration) showNudgeToast(nudge);
    }
    try {
      await syncNetWorthSnapshot(paymentNow);
    } catch (error) {
      if (__DEV__) console.error("Failed to sync net worth after a payment:", error);
    }
    void notifyAchievementCheck();
    return { debts: result.debts, payments: freshPayments, paidOffDebt, nudge };
  }, [debts, noteWin, notifyAchievementCheck, showNudgeToast]);

  /**
   * The debt card's inline pay field commits on one tap with no review
   * step, so it gets an undo: the payment is logged under an id minted
   * here, and Undo deletes exactly that payment (deletePayment puts the
   * balance back). Other callers of handlePayment - the due prompt - have
   * their own confirm step and keep their deterministic ids.
   */
  const handleInlinePayment = useCallback(
    async (debtId: string, amount: number) => {
      const paymentId = generateUUID();
      const name = debts.find((d) => d.id === debtId)?.name ?? "";
      const result = await handlePayment(debtId, amount, { paymentId });
      pushUndo({
        message: t("debts.screen.undo.payment", { amount: formatCurrency(amount), name }),
        // Longer than the default: this one moves a balance.
        durationMs: 8000,
        onUndo: async () => {
          const reverted = await deletePayment(paymentId);
          setDebts(reverted.debts);
          setPayments(reverted.payments);
          await syncNetWorthSnapshot();
          void notifyAchievementCheck();
        },
      });
      return result;
    },
    [debts, formatCurrency, handlePayment, notifyAchievementCheck, pushUndo, t]
  );

  const duePromptSubmittingRef = useRef(false);
  const handleDuePromptLogPayment = useCallback(
    async (debtId: string, amount: number) => {
      // The button stays mounted through several awaits; without this guard
      // a double-tap records the minimum payment twice (the serialized
      // storage queue applies both writes cleanly).
      if (duePromptSubmittingRef.current) return;
      duePromptSubmittingRef.current = true;
      try {
        const result = await handlePayment(debtId, amount, {
          suppressCelebration: true,
          paymentId: minimumDuePaymentId(debtId, getMonthKey()),
        });
        setDuePromptDebt(null);
        if (result.paidOffDebt) {
          // Let the prompt finish dismissing before the celebration
          // presents. Any remaining due debts re-prompt on next focus -
          // advancing now would pop the prompt over the celebration.
          const paidOff = result.paidOffDebt;
          presentAfterDismiss(() => {
            setCelebrationNudge(result.nudge);
            setCelebrationDebt(paidOff);
          });
        } else {
          // Celebrate the logged payment, then advance to the next due debt
          // once that confetti is dismissed (see the modal's onClose below).
          const updatedDebt = result.debts.find((d) => d.id === debtId) ?? null;
          if (updatedDebt) {
            presentAfterDismiss(() =>
              setPaymentCelebration({ debt: updatedDebt, amount, nudge: result.nudge })
            );
          } else {
            advanceDuePrompt(result.debts, result.payments, dueDismissals, debtId);
          }
        }
      } finally {
        duePromptSubmittingRef.current = false;
      }
    },
    [advanceDuePrompt, dueDismissals, handlePayment, presentAfterDismiss]
  );

  const handleDuePromptDismissMonth = useCallback(
    async (debtId: string) => {
      await dismissDebtDueForMonth(debtId);
      const dismissals = await getDebtDueDismissals();
      setDueDismissals(dismissals);
      setDuePromptDebt(null);
      advanceDuePrompt(debts, payments, dismissals, debtId);
    },
    [advanceDuePrompt, debts, payments]
  );

  /** Open edit modal for a debt */
  const handleEdit = useCallback((debt: Debt) => {
    setEditingDebt(debt);
    setShowModal(true);
  }, []);

  /** Open the global search sheet, stamping its date-preset reference. */
  const openSearch = useCallback(() => {
    triggerHaptic("selection");
    setSearchNow(new Date());
    setShowSearch(true);
  }, []);

  /** Save edits to an existing debt */
  const handleSaveEdit = useCallback(async (
    debtId: string,
    updates: Partial<Debt>,
    bankLink?: DebtBankLinkExtras
  ): Promise<boolean> => {
    // Snapshot the full prior record so undo can write every field back,
    // not just the keys this edit touched.
    const prior = debts.find((d) => d.id === debtId) ?? null;
    let updated: Debt[];
    try {
      updated = await updateDebt(debtId, updates);
    } catch (error) {
      // false tells the modal to stay open with the form intact for a retry.
      triggerHaptic("error");
      showConfirm(
        t("debts.screen.alerts.couldntSave"),
        describeError(error, t("debts.screen.alerts.editFailed")),
      );
      return false;
    }
    // The edit is on disk from here on, so nothing below may report a
    // failed save: the follow-up steps only refresh derived state.
    const paidOffDebt = getNewlyPaidOffDebt(debts, updated);
    setDebts(updated);
    await applyBankLink(debtId, bankLink);
    await applyCardType(
      debtId,
      updates.name ?? prior?.name ?? "",
      bankLink
    );
    void rescheduleCardKeepAliveReminders();
    await refreshNetWorthSnapshot();
    setShowModal(false);
    setEditingDebt(null);
    if (prior) {
      pushUndo({
        message: t("debts.screen.undo.edited", { name: prior.name }),
        // UndoProvider swallows a rejected onUndo, so the alert lives here.
        onUndo: async () => {
          try {
            // creditKind spelled out: a prior card has no key, and the
            // spread alone would leave the edit's "loan" in place.
            setDebts(
              await updateDebt(debtId, { ...prior, creditKind: prior.creditKind })
            );
          } catch (error) {
            triggerHaptic("error");
            showConfirm(
              t("debts.screen.alerts.couldntUndo"),
              describeError(error, t("debts.screen.alerts.undoEditFailed")),
            );
            return;
          }
          await refreshNetWorthSnapshot();
          void notifyAchievementCheck();
        },
      });
    }
    if (paidOffDebt) {
      // Defer the celebration Modal so the edit Modal's close animation
      // finishes first - RN can't stack two Modal presentations in the
      // same frame on iOS without one being queued or visually clipped.
      presentAfterDismiss(() => setCelebrationDebt(paidOffDebt));
    } else {
      triggerHaptic("success");
    }
    void notifyAchievementCheck();
    return true;
  }, [applyBankLink, applyCardType, debts, notifyAchievementCheck, presentAfterDismiss, pushUndo, t]);

  /** Delete a debt */
  const handleDelete = useCallback(async (debtId: string) => {
    const target = debts.find((d) => d.id === debtId) ?? null;
    // Insights are kept by default; deleting them is a fresh choice each time.
    setDeleteInsightsToo(false);
    setPendingDeleteDebt(target);
  }, [debts]);

  const confirmDelete = useCallback(async () => {
    if (!pendingDeleteDebt) return;
    const debtId = pendingDeleteDebt.id;
    // Soft-delete via the storage helper so a tombstone gets persisted -
    // a paired partner needs that to remove the debt locally on next sync,
    // otherwise their stale upsert would resurrect this deletion.
    const deletedName = pendingDeleteDebt.name;
    let updated: Debt[];
    try {
      updated = await deleteDebt(debtId);
    } catch (error) {
      // The confirm dialog stays open so Delete can be tried again.
      triggerHaptic("error");
      showConfirm(
        t("debts.screen.alerts.couldntDelete"),
        describeError(error, t("debts.screen.alerts.deleteFailed")),
      );
      return;
    }
    setDebts(updated);
    // Card insights: kept unless the user ticked "also delete". Either
    // way it is best-effort and never blocks the delete that already
    // happened; `insightsBefore` lets Undo put a purge back.
    const insightsBefore = cardBenefitsState;
    const purgeInsights = deleteInsightsToo;
    const nowISO = new Date().toISOString();
    try {
      await applyCardBenefitsUpdate((state) =>
        purgeInsights
          ? purgeDebtInsights(state, debtId, nowISO)
          : closeDebtInsights(state, { debtId, name: deletedName, nowISO })
      );
    } catch (error) {
      if (__DEV__) console.error("Card insights update on delete failed:", error);
    }
    await refreshNetWorthSnapshot();
    setPendingDeleteDebt(null);
    triggerHaptic("warning");
    pushUndo({
      message: t("debts.screen.undo.deleted", { name: deletedName }),
      // UndoProvider swallows a rejected onUndo, so the alert lives here.
      onUndo: async () => {
        try {
          setDebts(await restoreDebt(debtId));
        } catch (error) {
          triggerHaptic("error");
          showConfirm(
            t("debts.screen.alerts.couldntUndo"),
            describeError(error, t("debts.screen.alerts.undoDeleteFailed")),
          );
          return;
        }
        try {
          await applyCardBenefitsUpdate((state) =>
            purgeInsights
              ? restoreDebtInsights(state, insightsBefore, debtId)
              : reopenDebtInsights(state, debtId)
          );
        } catch (error) {
          if (__DEV__) console.error("Card insights restore failed:", error);
        }
        await refreshNetWorthSnapshot();
        void notifyAchievementCheck();
      },
    });
  }, [pendingDeleteDebt, deleteInsightsToo, cardBenefitsState, applyCardBenefitsUpdate, pushUndo, notifyAchievementCheck, t]);

  // Payment bulk-delete/undo (inside PaymentHistoryModal) re-adjusts debt
  // balances, so pull fresh debts + resnapshot net worth when it reports a
  // change.
  const handlePaymentsChanged = useCallback(async () => {
    const [fresh, freshPayments, dismissals] = await Promise.all([
      getDebts(),
      getPayments(),
      getDebtDueDismissals(),
    ]);
    setDebts(fresh);
    setPayments(freshPayments);
    setDueDismissals(dismissals);
    // Deliberately no due-prompt re-evaluation here: this callback fires
    // from inside the open Payment History sheet, and presenting the prompt
    // now would stack it over the sheet (covering its undo bar). The prompt
    // is re-evaluated when the sheet closes.
    await syncNetWorthSnapshot();
    void notifyAchievementCheck();
  }, [notifyAchievementCheck]);

  const handleToggleMilestoneComplete = useCallback(
    async (step: ComputedMilestone) => {
      const markingComplete = !step.isCompleted;
      const nextPlan = await updateDebtMilestoneStep(step.key, {
        isCompleted: markingComplete,
      });

      if (markingComplete && nextPlan) {
        const stepOrder: DebtMilestoneKey[] = ["keel", "hull", "deck", "supplies", "gather_animals", "moorings", "sail"];
        const currentIndex = stepOrder.indexOf(step.key);
        const nextKey = stepOrder[currentIndex + 1];
        if (nextKey) {
          nextPlan.currentStepKey = nextKey;
          nextPlan.updatedAt = new Date().toISOString();
          await saveDebtMilestonePlan(nextPlan);
          setExpandedMilestones((current) => ({
            ...current,
            [step.key]: false,
            [nextKey]: true,
          }));
        } else {
          setExpandedMilestones((current) => ({ ...current, [step.key]: false }));
        }
      }

      setMilestonePlan(nextPlan);
      void notifyAchievementCheck();
    },
    [notifyAchievementCheck]
  );

  const handleSetCurrentMilestone = useCallback(
    async (key: DebtMilestoneKey) => {
      if (!milestonePlan) return;
      const nextPlan: DebtMilestonePlan = {
        ...milestonePlan,
        currentStepKey: key,
        updatedAt: new Date().toISOString(),
      };
      setMilestonePlan(nextPlan);
      await saveDebtMilestonePlan(nextPlan);
      void notifyAchievementCheck();
    },
    [milestonePlan, notifyAchievementCheck]
  );

  const openMilestonesModal = useCallback(() => {
    if (milestonePlan) {
      primeMilestonesModal(milestonePlan);
    }
    setShowMilestonesModal(true);
  }, [milestonePlan, primeMilestonesModal]);

  // The Bridge navigates here with openArk (its Build Your Ark card) or
  // openFundTarget ("Edit target" in the emergency-fund dialog) set. Waits
  // for the plan (first visit to this tab loads it) and is deferred like
  // openHistory above.
  React.useEffect(() => {
    const openFundTarget = route.params?.openFundTarget;
    if ((!openFundTarget && !route.params?.openArk) || !milestonePlan) return;
    const task = InteractionManager.runAfterInteractions(() => {
      openMilestonesModal();
      if (openFundTarget) {
        setExpandedMilestones((current) => ({ ...current, [fundTarget.stepKey]: true }));
      }
      navigation.setParams({ openFundTarget: undefined, openArk: undefined });
    });
    return () => task.cancel();
  }, [fundTarget.stepKey, milestonePlan, navigation, openMilestonesModal, route.params?.openArk, route.params?.openFundTarget]);

  const toggleMilestoneExpanded = useCallback((key: DebtMilestoneKey) => {
    setExpandedMilestones((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  const setMilestoneTargetDraft = useCallback(
    (key: DebtMilestoneKey, value: string) => {
      const sanitized = value.replace(/[^0-9.]/g, "");
      setTargetDraftByStep((current) => ({ ...current, [key]: sanitized }));
    },
    []
  );

  const bumpMilestoneTargetDraft = useCallback(
    (step: ComputedMilestone, amount: number) => {
      setTargetDraftByStep((current) => {
        const base = parseMoneyInput((current[step.key] ?? targetText(step)) || "0") ?? NaN;
        const next = Math.max(0, (Number.isFinite(base) ? base : 0) + amount);
        return { ...current, [step.key]: String(Math.round(next)) };
      });
    },
    []
  );

  const handleSaveMilestoneTarget = useCallback(
    async (step: ComputedMilestone) => {
      const { key } = step;
      const raw = targetDraftByStep[key] ?? targetText(step);
      const parsed = parseMoneyInput(raw) ?? NaN;
      if (Number.isNaN(parsed) || parsed <= 0) return;
      const nextPlan = await updateDebtMilestoneStep(key, {
        targetAmount: parsed,
      });
      setMilestonePlan(nextPlan);
      setTargetDraftByStep((current) => ({
        ...current,
        [key]: String(Math.round(parsed)),
      }));
      void notifyAchievementCheck();
    },
    [notifyAchievementCheck, targetDraftByStep]
  );

  const handleSetSavingsReserve = useCallback(
    async (targetAmount: number) => {
      // Linked emergency fund: the milestones track the designated accounts'
      // balances, so logging a Savings-entry correction wouldn't move them -
      // the editor is hidden in that mode; this guard keeps the invariant.
      if (efSource.linked) return;
      if (!Number.isFinite(targetAmount) || targetAmount < 0) return;
      const delta = Math.round((targetAmount - storedReserve) * 100) / 100;
      if (delta === 0) { setSavingsDraft(""); return; }
      const now = new Date();
      const entry: BudgetEntry = {
        id: generateUUID(),
        type: "expense",
        category: "Savings",
        amount: delta,
        forEmergencyFund: true,
        description: delta > 0 ? t("debts.screen.savingsEntry.logged") : t("debts.screen.savingsEntry.correction"),
        // Local calendar day in the canonical noon-UTC form (the UTC day
        // from toISOString() filed evening entries into the wrong month).
        date: buildEntryDateISO(localYearMonth(now), now.getDate()),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
      await addBudgetEntry(entry);
      await syncNetWorthSnapshot();
      setMarkedSavings(markedSavings + delta);
      setSavingsDraft("");
      setSavingsUndo((prev) => ({
        entryIds: [...(prev?.entryIds ?? []), entry.id],
        from: prev?.from ?? effectiveReserve,
        markedBefore: prev?.markedBefore ?? markedSavings,
        to: targetAmount,
      }));
      void notifyAchievementCheck();
    },
    [effectiveReserve, efSource.linked, markedSavings, notifyAchievementCheck, storedReserve, t]
  );

  /** Take back every savings change made since the undo line appeared. */
  const handleUndoSavingsChange = useCallback(async () => {
    if (!savingsUndo) return;
    const { entryIds, markedBefore } = savingsUndo;
    setSavingsUndo(null);
    try {
      await deleteBudgetEntries(entryIds);
      setMarkedSavings(markedBefore);
      await syncNetWorthSnapshot();
      triggerHaptic("success");
      void notifyAchievementCheck();
    } catch (error) {
      if (__DEV__) console.error("Failed to undo the savings change:", error);
      // Nothing was removed: put the undo line back so it can be retried.
      setSavingsUndo(savingsUndo);
      triggerHaptic("error");
    }
  }, [notifyAchievementCheck, savingsUndo]);

  /** Closing the sheet ends the undo window for the savings editor. */
  const closeMilestonesModal = useCallback(() => {
    setShowMilestonesModal(false);
    setSavingsUndo(null);
  }, []);

  /** Sort debts based on payoff strategy.
   *
   * Tier order is applied first (credit/personal → car → house). Car and
   * mortgage only promote above credit once Hull is complete AND every
   * credit / personal-loan debt has a zero balance. Within each tier the
   * chosen strategy decides ordering: avalanche by APR desc, snowball by
   * balance asc, custom by creation order. */
  const promoteSecured = React.useMemo(
    () => shouldPromoteSecuredDebts(debts, milestonePlan),
    [debts, milestonePlan]
  );

  const sortedDebts = React.useMemo(
    () => sortDebtsForPayoff(filteredDebts, strategy, promoteSecured),
    [filteredDebts, strategy, promoteSecured]
  );

  const handleChangeStrategy = useCallback(async (nextStrategy: PayoffStrategy) => {
    setStrategy(nextStrategy);
    await savePayoffStrategyPreference(nextStrategy);
  }, []);


  const keyExtractor = useCallback((item: Debt) => item.id, []);

  /** The first active debt in sortedDebts is the priority payoff target */
  const focusDebtId = sortedDebts.find((d) => d.balance > 0)?.id ?? null;

  /**
   * Android keyboard handling for the inline pay input. iOS is covered by
   * automaticallyAdjustKeyboardInsets on the FlatList (the app-wide iOS
   * strategy - it also scrolls the focused field into view), so this stays
   * Android-only; running both would double-scroll. Android never
   * auto-scrolls a list to a focused input, so on focus we scroll the card
   * to the bottom of the keyboard-shrunken viewport ourselves - once the
   * keyboard has actually opened, since the viewport height is wrong
   * before that.
   */
  const pendingPayScrollId = useRef<string | null>(null);
  // Mirror of sortedDebts for the scroll handlers, updated post-commit so
  // handlePayInputFocus stays referentially stable (it feeds every
  // memoized DebtCard via renderDebtCard).
  const sortedDebtsRef = useRef(sortedDebts);
  React.useEffect(() => {
    sortedDebtsRef.current = sortedDebts;
  }, [sortedDebts]);

  /**
   * "Open this debt's payment input": set by the due banner when the next
   * minimum is still upcoming (nothing to confirm yet, so the due-day prompt
   * would be the wrong question). The nonce lets a repeat tap on the same
   * debt re-open a card the user has since collapsed. DebtCard owns its
   * expanded / pay-input state and reacts to the nonce; this screen only
   * scrolls the card into view.
   */
  const [payRequest, setPayRequest] = useState<{ debtId: string; nonce: number } | null>(null);

  const requestPayFor = useCallback((debt: Debt) => {
    // An owner filter that hides this debt would leave nothing to scroll to.
    setOwnerFilter((current) =>
      current === "all" || debt.owner === current ? current : "all"
    );
    setPayRequest((prev) => ({ debtId: debt.id, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  // Declared after the sortedDebtsRef mirror above so the ref already holds
  // this commit's order (including a filter reset from requestPayFor).
  React.useEffect(() => {
    if (!payRequest) return;
    const index = sortedDebtsRef.current.findIndex((d) => d.id === payRequest.debtId);
    if (index < 0) return;
    // One frame so the card's expanded height lands before the scroll
    // target is computed.
    const frame = requestAnimationFrame(() => {
      // A grid's list rows hold `debtColumns` cards each.
      listRef.current?.scrollToIndex({
        index: Math.floor(index / debtColumns),
        viewPosition: 0.5,
        animated: true,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [payRequest, debtColumns]);

  const scrollPayInputIntoView = useCallback((debtId: string) => {
    const index = sortedDebtsRef.current.findIndex((d) => d.id === debtId);
    if (index < 0) return;
    // viewPosition 1 puts the card's bottom edge (the pay input row) at the
    // viewport bottom; the negative viewOffset lifts it a further 12px so
    // the input isn't flush against the keyboard.
    listRef.current?.scrollToIndex({
      index: Math.floor(index / debtColumns),
      viewPosition: 1,
      viewOffset: -12,
      animated: true,
    });
  }, [debtColumns]);

  const handlePayInputFocus = useCallback(
    (debtId: string) => {
      if (Platform.OS !== "android") return;
      if (Keyboard.isVisible()) {
        // Keyboard already open (focus hopped from another input) - the
        // viewport is already its final size, scroll immediately.
        scrollPayInputIntoView(debtId);
      } else {
        pendingPayScrollId.current = debtId;
      }
    },
    [scrollPayInputIntoView]
  );

  React.useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      const debtId = pendingPayScrollId.current;
      pendingPayScrollId.current = null;
      if (!debtId) return;
      // One frame so the KeyboardAvoidingView's shrunken layout lands
      // before the scroll target is computed.
      requestAnimationFrame(() => scrollPayInputIntoView(debtId));
    });
    return () => sub.remove();
  }, [scrollPayInputIntoView]);

  /**
   * debtId -> the bank account linked to that card. Built from EVERY link
   * with a debtId, not only balance-mirroring ones: keep-alive auto-stamping
   * runs through any link, so the card should say it's linked even when
   * "Balance from bank" is off. When two links point at one card, a
   * mirroring link wins (it's the one that explains where the balance
   * comes from).
   */
  const bankLinkByDebt = React.useMemo(() => {
    const map = new Map<
      string,
      { accountName: string; asOf?: string; mirrorsBalance: boolean }
    >();
    for (const link of bankLinks) {
      if (!link.debtId) continue;
      const mirrorsBalance = linkUpdatesDebtBalance(link);
      const existing = map.get(link.debtId);
      if (existing && (existing.mirrorsBalance || !mirrorsBalance)) continue;
      map.set(link.debtId, {
        accountName: link.externalName,
        asOf: link.lastExternalBalanceAt,
        mirrorsBalance,
      });
    }
    return map;
  }, [bankLinks]);

  const feeNoticeList = React.useMemo(
    () => feeNotices(cardBenefits.summaries),
    [cardBenefits.summaries]
  );

  const offerNoticeList = React.useMemo(
    () => offerNotices(cardBenefits.state, debts, cardBenefits.now),
    [cardBenefits.state, cardBenefits.now, debts]
  );

  /** Card benefits per debt, for the thin bar on each card tile. */
  const openBenefits = useCallback(() => setShowBenefitsModal(true), []);
  const benefitsByDebt = React.useMemo(() => {
    const map = new Map<
      string,
      {
        cardName: string;
        verdictLabel: string;
        verdictTone: "good" | "bad" | "neutral";
        remaining: number;
        percent: number;
        onPress: () => void;
      }
    >();
    for (const summary of cardBenefits.summaries) {
      if (!summary.card.debtId) continue;
      const progress = cardNowProgress(summary);
      const { kind } = cardVerdict(summary, cardBenefits.now);
      map.set(summary.card.debtId, {
        cardName: summary.product.name,
        verdictLabel: t(`debts.benefits.verdict.${kind}`),
        verdictTone:
          kind === "ahead" || kind === "onTrack" || kind === "noFee"
            ? "good"
            : kind === "behind"
              ? "bad"
              : "neutral",
        remaining: progress.remaining,
        percent: progress.percent,
        onPress: openBenefits,
      });
    }
    return map;
  }, [cardBenefits.summaries, cardBenefits.now, openBenefits, t]);

  /** Interest line for credit cards that have no benefits bar. */
  const interestLineByDebt = React.useMemo(() => {
    const map = new Map<string, { text: string; warn: boolean; onPress: () => void }>();
    const records = cardBenefits.state.interest ?? [];
    for (const debt of debts) {
      if (!isCreditCardDebt(debt) || benefitsByDebt.has(debt.id)) continue;
      const summary = summarizeInterest(debt, records, cardBenefits.now);
      if (summary.verdict === "clear") continue;
      map.set(debt.id, {
        warn: summary.verdict !== "noneRecorded",
        onPress: openBenefits,
        text:
          summary.verdict === "underwater"
            ? t("debts.benefits.interest.tileUnderwater")
            : summary.verdict === "paying"
              ? t("debts.benefits.interest.tilePaying", {
                  amount: formatCurrency(summary.thisYear),
                })
              : t("debts.benefits.interest.tileEstimate", {
                  amount: formatCurrency(summary.estimatedMonthly),
                }),
      });
    }
    return map;
  }, [debts, benefitsByDebt, cardBenefits.state.interest, cardBenefits.now, openBenefits, formatCurrency, t]);

  /** A dated offer per card, for a one-line countdown on its tile. */
  const offerLineByDebt = React.useMemo(() => {
    const map = new Map<string, { text: string; warn: boolean; onPress: () => void }>();
    for (const debt of debts) {
      const offers = cardBenefits.state.offers?.[debt.id];
      if (!offers) continue;
      const intro = introAprStatus(offers, debt, cardBenefits.now);
      if (intro && intro.daysLeft >= 0 && intro.balance > 0) {
        map.set(debt.id, {
          warn: intro.daysLeft <= INTRO_NOTICE_DAYS,
          onPress: openBenefits,
          text: t("debts.benefits.offers.tileIntro", { days: intro.daysLeft }),
        });
        continue;
      }
      const bonus = offers.bonus ? bonusProgress(offers.bonus, cardBenefits.now) : null;
      if (bonus && !bonus.met && !bonus.expired) {
        map.set(debt.id, {
          warn: bonus.daysLeft <= BONUS_NOTICE_DAYS,
          onPress: openBenefits,
          text: t("debts.benefits.offers.tileBonus", {
            remaining: formatCurrency(bonus.remaining),
            days: bonus.daysLeft,
          }),
        });
      }
    }
    return map;
  }, [debts, cardBenefits.state.offers, cardBenefits.now, openBenefits, formatCurrency, t]);

  const renderDebtCard = useCallback(
    ({ item }: { item: Debt }) => (
      <DebtCard
        debt={item}
        bankLink={bankLinkByDebt.get(item.id) ?? null}
        benefits={benefitsByDebt.get(item.id) ?? null}
        interestLine={interestLineByDebt.get(item.id) ?? null}
        offerLine={offerLineByDebt.get(item.id) ?? null}
        onPayment={handleInlinePayment}
        onDelete={handleDelete}
        onEdit={handleEdit}
        onKeepAliveUse={handleKeepAliveUse}
        onPayInputFocus={handlePayInputFocus}
        isFocusDebt={item.id === focusDebtId}
        payRequestNonce={payRequest?.debtId === item.id ? payRequest.nonce : undefined}
      />
    ),
    [handleInlinePayment, handleDelete, handleEdit, handleKeepAliveUse, handlePayInputFocus, bankLinkByDebt, benefitsByDebt, interestLineByDebt, offerLineByDebt, focusDebtId, payRequest]
  );

  /** Desktop grid cell: a fixed-width slot, so a lone last card keeps its size. */
  const debtCellWidth = debtGrid.cellWidth;
  const renderDebtCell = useCallback(
    (info: { item: Debt }) => (
      <View style={{ width: debtCellWidth }}>{renderDebtCard(info)}</View>
    ),
    [debtCellWidth, renderDebtCard]
  );

  /** Summary + section header rendered above the debt list */
  const listHeader = (
    <View>
      <View
        style={[
          styles.titleSection,
          loadError && !wide && styles.titleSectionBelowBanner,
          wide && desktopHeader.section,
        ]}
      >
        <Text style={[styles.appLabel, wide && desktopHeader.brandLine]}>BudgetArk</Text>
        <Text style={[styles.screenTitle, wide && desktopHeader.text]}>
          {t("debts.screen.header.title")}
        </Text>
        <Text style={[styles.screenSubtitle, wide && desktopHeader.text]}>
          {t("debts.screen.header.subtitle")}
        </Text>
        <TouchableOpacity
          style={[
            styles.searchIconBtn,
            wide && { top: DESKTOP_HEADER_TOP, left: "auto", right: 0 },
          ]}
          onPress={openSearch}
          activeOpacity={0.7}
          accessibilityLabel={t("debts.screen.header.searchA11y")}
        >
          <Text style={styles.searchIconGlyph}>🔍</Text>
        </TouchableOpacity>
      </View>

      {/* Desktop: the summary takes the main column, notices and card
          benefits the side one. One column, in this order, on phones. */}
      <DesktopSplit>
      <View ref={anchorSummary} collapsable={false} style={styles.summaryCard}>
        <View style={styles.summaryRow}>
          <View style={styles.summaryLeft}>
            <Text style={styles.summaryLabel}>{t("debts.screen.summary.totalRemaining")}</Text>
            <Text style={styles.summaryAmount}>{formatCurrency(totalDebt)}</Text>
            <Text style={styles.paidText}>{t("debts.screen.summary.paidOff", { amount: formatCurrency(totalPaid) })}</Text>
          </View>
          {/* Tap ring → payment history */}
          <TouchableOpacity
            style={styles.summaryRingWrap}
            onPress={() => setShowHistory(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t("debts.screen.summary.ringA11y", { percent: overallPercent })}
          >
            <View style={styles.summaryRingInner}>
              <ProgressRing
                percent={overallPercent}
                size={80}
                strokeWidth={6}
                color={overallPercent >= 60 ? colors.success : colors.accent}
              />
              <Text
                style={[
                  styles.summaryRingLabel,
                  { color: overallPercent >= 60 ? colors.success : colors.accent },
                ]}
              >
                {overallPercent}%
              </Text>
            </View>
            <View style={[styles.summaryRingHint, { backgroundColor: `${colors.accent}20` }]}>
              <Text style={[styles.summaryRingHintText, { color: colors.accent }]}>
                {t("debts.screen.summary.viewHistory")}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Owner summary row doubles as filter - tap to filter */}
        <View style={styles.ownerSummaryRow}>
          {([
            { id: "all" as DebtOwnerFilter, label: t("debts.screen.owner.all"), value: totalMine + totalPartner + totalJoint },
            { id: "mine" as DebtOwnerFilter, label: t("debts.screen.owner.mine"), value: totalMine },
            { id: "partner" as DebtOwnerFilter, label: t("debts.screen.owner.partner"), value: totalPartner },
            { id: "joint" as DebtOwnerFilter, label: t("debts.screen.owner.joint"), value: totalJoint },
          ]).map((item) => {
            const isSelected = ownerFilter === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.ownerSummaryCard,
                  {
                    backgroundColor: colors.bg,
                    borderWidth: 1,
                    borderColor: isSelected ? colors.accent : "transparent",
                  },
                ]}
                onPress={() => setOwnerFilter(item.id)}
                activeOpacity={0.7}
              >
                <Text style={[styles.ownerSummaryLabel, isSelected && { color: colors.accent }]}>{item.label}</Text>
                <Text style={styles.ownerSummaryValue}>{formatCurrency(item.value)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Milestone bar - tap opens milestones */}
        <TouchableOpacity
          ref={anchorMilestones}
          style={[styles.milestonesCard, { backgroundColor: colors.bg, borderColor: colors.cardBorder }]}
          onPress={openMilestonesModal}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.milestonesInlineText}>
              {t("debts.screen.milestoneBar.step", {
                step: Math.max(currentMilestoneIndex + 1, 1),
                total: computedMilestones.length || 7,
                title: (currentMilestone?.title || t("helpers.planning.milestones.steps.keel.title")).toUpperCase(),
              })}
              {currentMilestoneKey === "deck"
                ? t("debts.screen.milestoneBar.runway", { months: runwayMonths.toFixed(1) })
                : ""}
              {currentMilestoneKey === "supplies" && activeSavingsGoal
                ? t("debts.screen.milestoneBar.goal", {
                    name: activeSavingsGoal.name,
                    percent: Math.round(Math.min(activeSavingsGoal.currentAmount / Math.max(activeSavingsGoal.targetAmount, 1), 1) * 100),
                  })
                : ""}
            </Text>
            <Text style={styles.milestonesSubText}>
              {t("debts.screen.milestoneBar.tapToPlan", { strategy: t(`debts.screen.strategy.labels.${strategy}`) })}
            </Text>
          </View>
          <Text style={styles.milestoneArkLabel}>{t("debts.screen.milestoneBar.ark")}</Text>
        </TouchableOpacity>
      </View>

      {/* The banners render nothing when there is nothing to flag, so the
          spacing rides on their own style - a wrapper View would leave an
          empty gap above the list. DesktopSide adds no View on phones. */}
      <DesktopSide>
      <DebtDueReminderBanner
        style={{ marginBottom: tokens.gap }}
        debts={debts}
        payments={payments}
        dismissals={dueDismissals}
        onOpen={() => {
          const due = debtsDueOrOverdueNeedingPrompt(
            debts,
            payments,
            dueDismissals
          );
          if (due[0]) {
            setDuePromptDebt(due[0]);
            return;
          }
          // Not due yet: the banner promises a way to pay, so land on the
          // card with its payment input open (it used to open Edit Debt).
          const upcoming = upcomingDebtDuesWithin(
            debts,
            payments,
            7,
            dueDismissals
          );
          if (upcoming[0]) requestPayFor(upcoming[0].debt);
        }}
        daysAhead={7}
      />

      <CardKeepAliveBanner
        style={{ marginBottom: tokens.gap }}
        debts={debts}
        dismissals={keepAliveDismissals}
        onOpen={(debt) => {
          setEditingDebt(debt);
          setShowModal(true);
        }}
        onDismiss={handleKeepAliveDismiss}
      />

      <CardOfferBanner
        notices={offerNoticeList}
        onOpen={openBenefits}
        onDismiss={(notice) => {
          cardBenefits
            .apply((state) => dismissOfferNotice(state, notice.debtId, notice.key))
            .catch(() => {
              // The banner simply stays if the write fails.
            });
        }}
      />

      <CardFeeBanner
        notices={feeNoticeList}
        onOpen={openBenefits}
        onDismiss={(notice) => {
          const nowISO = new Date().toISOString();
          cardBenefits
            .apply((state) =>
              dismissFeeNotice(state, notice.cardId, notice.yearEndKey, nowISO)
            )
            .catch(() => {
              // The banner simply stays if the write fails.
            });
        }}
      />

      <CardBenefitsCard
        style={{ marginBottom: tokens.gap }}
        view={cardBenefits}
        onOpen={() => setShowBenefitsModal(true)}
      />
      </DesktopSide>
      </DesktopSplit>

      {/* Section header - just title + sort hint */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t("debts.screen.sections.debts")}</Text>
        <Text style={[styles.strategyHint, { marginBottom: 0 }]}>
          {t(`debts.screen.strategy.order.${strategy}`)}
        </Text>
      </View>
    </View>
  );

  /**
   * The debt-free countdown sits BELOW the list: it is a projection to read
   * after the debts themselves, and above them it pushed the first debt off
   * the first screen on small phones.
   */
  const listFooter =
    countdownNow !== null && debts.length > 0 ? (
      <View style={{ marginTop: tokens.gap }}>
        <DebtFreeCountdownCard
          debts={debts}
          payments={payments}
          strategy={strategy}
          now={countdownNow}
        />
      </View>
    ) : null;

  /** Empty state when user has no debts */
  const emptyState = (
    <View style={styles.emptyWrap}>
      <Text style={styles.emptyEmoji}>🧭</Text>
      <Text style={styles.emptyTitle}>{t("debts.screen.empty.title")}</Text>
      <Text style={styles.emptySub}>{t("debts.screen.empty.sub")}</Text>
      <TouchableOpacity
        style={[styles.emptyActionBtn, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
        onPress={openMilestonesModal}
      >
        <Text style={[styles.emptyActionText, { color: colors.text }]}>{t("debts.screen.empty.setUp")}</Text>
      </TouchableOpacity>
    </View>
  );

  /** Target field + quick steps; shared by the open and completed step cards. */
  const renderTargetEditor = (step: ComputedMilestone) => (
    <>
      {typeof step.targetAmount === "number" ? (
        <View style={styles.msTargetEditorRow}>
          <TextInput
            style={styles.msTargetInput}
            placeholder={t("debts.screen.milestones.targetPlaceholder")}
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            value={targetDraftByStep[step.key] ?? targetText(step)}
            onChangeText={(value) => setMilestoneTargetDraft(step.key, value)}
          />
          <TouchableOpacity
            style={[styles.msTargetSaveBtn, { backgroundColor: colors.bg }]}
            onPress={() => handleSaveMilestoneTarget(step)}
          >
            <Text style={styles.msTargetSaveText}>{t("debts.screen.milestones.saveTarget")}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {typeof step.targetAmount === "number" ? (
        <View style={styles.msTargetQuickRow}>
          {step.key === "deck" && monthlyEssentialsEstimate > 0
            ? [3, 6].map((count) => (
                <TouchableOpacity
                  key={`months-${count}`}
                  style={[styles.msTargetQuickBtn, { borderColor: colors.cardBorder }]}
                  onPress={() =>
                    setMilestoneTargetDraft("deck", String(Math.round(monthlyEssentialsEstimate * count)))
                  }
                >
                  <Text style={styles.msTargetQuickText}>{t("debts.screen.payoff.months", { count })}</Text>
                </TouchableOpacity>
              ))
            : null}
          {(step.key === "keel" ? [50, 100, 500] : [100, 250, 500]).map((amount) => (
            <TouchableOpacity
              key={amount}
              style={[styles.msTargetQuickBtn, { borderColor: colors.cardBorder }]}
              onPress={() => bumpMilestoneTargetDraft(step, amount)}
            >
              <Text style={styles.msTargetQuickText}>+{amount}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.msTargetQuickBtn, { borderColor: colors.cardBorder }]}
            onPress={() => bumpMilestoneTargetDraft(step, -100)}
          >
            <Text style={styles.msTargetQuickText}>-100</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {step.key === "deck" && monthlyEssentialsEstimate > 0 ? (
        <Text style={[styles.msStepDescription, { marginTop: 8 }]}>
          {t(
            essentialsAssumed
              ? "debts.screen.milestones.deckAssumedHint"
              : "debts.screen.milestones.deckEssentialsHint",
            {
              monthly: formatCurrency(Math.round(monthlyEssentialsEstimate)),
              low: formatCurrency(Math.round(monthlyEssentialsEstimate * 3)),
              high: formatCurrency(Math.round(monthlyEssentialsEstimate * 6)),
              categories: ESSENTIAL_CATEGORIES.map((category) => categoryLabel(t, category)).join(", "),
            }
          )}
        </Text>
      ) : null}
      {step.key === "keel" && keelSuggestion ? (
        <Text style={[styles.msStepDescription, { marginTop: 8 }]}>
          {t("debts.screen.milestones.keelDebtHint", {
            max: formatCurrency(keelSuggestion.suggestedMax),
            extra: formatCurrency(keelSuggestion.extra),
          })}
        </Text>
      ) : null}
    </>
  );

  return (
    <View
      style={[
        styles.screen,
        showAmbientBackground && { backgroundColor: "transparent" },
      ]}
    >
      {/* Keyboard strategy for the inline pay input (see handlePayInputFocus):
          iOS scrolls via automaticallyAdjustKeyboardInsets; Android needs the
          KAV to shrink the list above the keyboard, then an explicit
          scrollToIndex. keyboardShouldPersistTaps lets the ✓ confirm button
          work in one tap while the keyboard is up. */}
      {loadError ? (
        <LoadErrorBanner
          topInset={insets.top}
          onRetry={() => setReloadTick((tick) => tick + 1)}
        />
      ) : null}
      <KeyboardAvoidingView
        behavior={Platform.OS === "android" ? "padding" : undefined}
        style={styles.keyboardAvoider}
      >
        <FlatList
          ref={listRef}
          // Desktop: a two-card grid on a large page. A FlatList cannot
          // change its column count in place, hence the key.
          key={`debts-${debtColumns}`}
          numColumns={debtColumns}
          columnWrapperStyle={debtColumns > 1 ? { gap: debtGrid.gap } : undefined}
          data={sortedDebts}
          keyExtractor={keyExtractor}
          renderItem={debtColumns > 1 ? renderDebtCell : renderDebtCard}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={emptyState}
          ListFooterComponent={listFooter}
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: pagePadding },
            { paddingBottom: TAB_BAR_BASE_HEIGHT + insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          onScrollToIndexFailed={(info) => {
            // Only reachable if the target card was virtualized out between
            // focus and scroll; land near it instead of crashing.
            listRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: true,
            });
          }}
        />
      </KeyboardAvoidingView>
      {/* Phantom anchor for the coachmark spotlight. Rendered at the FAB's
          exact layout position (same styles, invisible and non-interactive)
          so measureInWindow returns the real on-screen rect regardless of
          platform inset quirks. */}
      <View
        ref={anchorDebtsFab}
        collapsable={false}
        pointerEvents="none"
        style={[
          styles.fab,
          { bottom: fabBottom, opacity: 0 },
        ]}
      />

      {/* FAB - Add Debt. */}
      <TouchableOpacity
        style={[styles.fab, { bottom: fabBottom }]}
        onPress={() => setShowModal(true)}
        activeOpacity={0.8}
      >
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <AddDebtModal
        visible={showModal}
        onClose={() => { setShowModal(false); setEditingDebt(null); }}
        onAdd={handleAddDebt}
        editDebt={editingDebt}
        onEdit={handleSaveEdit}
      />

      <PaymentHistoryModal
        visible={showHistory}
        onClose={() => {
          setShowHistory(false);
          // Deleting this month's payment can re-arm today's due prompt;
          // present it only after the sheet's dismiss animation finishes.
          presentAfterDismiss(() => advanceDuePrompt(debts, payments, dueDismissals));
        }}
        debts={debts}
        onPaymentsChanged={handlePaymentsChanged}
      />

      <CardBenefitsModal
        visible={showBenefitsModal}
        onClose={() => setShowBenefitsModal(false)}
        view={cardBenefits}
        debts={debts}
        payments={payments}
        dueDismissals={dueDismissals}
      />

      {showSearch && searchNow !== null && (
        <GlobalSearchModal
          onClose={() => setShowSearch(false)}
          debts={debts}
          payments={payments}
          entries={entriesForSearch}
          now={searchNow}
          onSelectDebt={(debt) => {
            // Wait for the search sheet's dismiss animation before
            // presenting the edit Modal - iOS doesn't reliably handle
            // dismiss-then-present in the same frame.
            setShowSearch(false);
            presentAfterDismiss(() => handleEdit(debt));
          }}
          onSelectPayment={() => {
            setShowSearch(false);
            presentAfterDismiss(() => setShowHistory(true));
          }}
          onSelectEntry={(entry) => {
            // Cross-tab hop: BudgetScreen consumes searchEntryId on focus
            // (deferred there past the tab transition).
            setShowSearch(false);
            presentAfterDismiss(() => navigation.navigate("Budget", { searchEntryId: entry.id }));
          }}
        />
      )}

      <DebtPayoffCelebrationModal
        visible={celebrationDebt !== null}
        debt={celebrationDebt}
        onClose={() => {
          setCelebrationDebt(null);
          setCelebrationNudge(null);
        }}
        onViewHistory={() => {
          // Wait for the celebration Modal close animation before presenting
          // the history Modal - iOS doesn't reliably handle dismiss-then-
          // present in the same frame and one of the two ends up hidden.
          setCelebrationDebt(null);
          setCelebrationNudge(null);
          presentAfterDismiss(() => setShowHistory(true));
        }}
        tipNudge={celebrationNudge}
        onTipJar={() => {
          // The provider waits out this dismiss before presenting the jar.
          setCelebrationDebt(null);
          setCelebrationNudge(null);
          openTipJar();
        }}
      />

      <DebtDuePaymentPromptModal
        visible={duePromptDebt !== null}
        debt={duePromptDebt}
        onLogPayment={handleDuePromptLogPayment}
        onDismissForMonth={handleDuePromptDismissMonth}
        onClose={() => setDuePromptDebt(null)}
      />

      <DebtPaymentCelebrationModal
        visible={paymentCelebration !== null}
        debt={paymentCelebration?.debt ?? null}
        amount={paymentCelebration?.amount ?? 0}
        onClose={() => {
          setPaymentCelebration(null);
          // Advance to the next due debt after the confetti dismisses; reads
          // current state so it reflects the payment just recorded.
          presentAfterDismiss(() => advanceDuePrompt(debts, payments, dueDismissals));
        }}
        tipNudge={paymentCelebration?.nudge ?? null}
        onTipJar={() => {
          // No due-prompt advance on this path: it would stack over the Tip
          // Jar. Remaining due debts re-prompt on the next focus as usual.
          setPaymentCelebration(null);
          openTipJar();
        }}
      />

      <Modal
        visible={showMilestonesModal}
        animationType="slide"
        transparent={false}
        onRequestClose={closeMilestonesModal}
      >
        {/* Keyboard strategy per SheetKeyboardAvoider: Android KAV lifts the
            sheet, iOS relies on automaticallyAdjustKeyboardInsets below -
            without it the last step's ("Sail") target input hides behind the
            keyboard. */}
        <SheetKeyboardAvoider style={styles.msFullOverlay}>
          <View style={[styles.msFullBox, { paddingTop: Math.max(insets.top, 20) + 12, paddingBottom: Math.max(insets.bottom, 12) }]}>
            <Text style={styles.msFullTitle}>{t("debts.screen.milestones.title")}</Text>
            <Text style={styles.msFullMessage}>{t("debts.screen.milestones.message")}</Text>
            <ScrollView
              style={styles.msFullList}
              contentContainerStyle={styles.msFullListContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
            >
              {orderedMilestones.map((step) => {
                const isCurrent = milestonePlan?.currentStepKey === step.key;
                const isExpanded = step.isCompleted
                  ? !!expandedMilestones[step.key]
                  : isCurrent || expandedMilestones[step.key];
                if (step.isCompleted) {
                  if (!isExpanded) {
                    return (
                      <TouchableOpacity
                        key={step.key}
                        style={[styles.msStepCard, { borderColor: colors.success }]}
                        onPress={() => toggleMilestoneExpanded(step.key)}
                      >
                        <View style={styles.msStepHeaderRow}>
                          <Text style={styles.msStepName}>{step.title}</Text>
                          <View style={[styles.msStepBadge, { backgroundColor: `${colors.success}20` }]}> 
                            <Text style={[styles.msStepBadgeText, { color: colors.success }]}>{t("debts.screen.milestones.complete")}</Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  }

                  return (
                    <View key={step.key} style={[styles.msStepCard, { borderColor: colors.success }]}> 
                      <View style={styles.msStepHeaderRow}>
                        <Text style={styles.msStepName}>{step.title}</Text>
                        <View style={[styles.msStepBadge, { backgroundColor: `${colors.success}20` }]}> 
                          <Text style={[styles.msStepBadgeText, { color: colors.success }]}>{t("debts.screen.milestones.completed")}</Text>
                        </View>
                      </View>
                      <Text style={styles.msStepDescription}>{getMilestoneCongratsMessage(t, step.key)}</Text>
                      {/* Keel's and Deck's targets are also the emergency fund's
                          target, so they stay editable after the step is done. */}
                      {step.key === "keel" || step.key === "deck" ? renderTargetEditor(step) : null}
                      <View style={styles.msStepActionRow}>
                        <TouchableOpacity
                          style={[styles.msStepActionBtn, { borderColor: colors.cardBorder, backgroundColor: colors.bg }]}
                          onPress={() => handleToggleMilestoneComplete(step)}
                        >
                          <Text style={styles.msStepActionText}>{t("debts.screen.milestones.rebuild")}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                }

                if (!isExpanded) {
                  return (
                    <TouchableOpacity
                      key={step.key}
                      style={[styles.msStepCard, { borderColor: colors.cardBorder }]}
                      onPress={() => toggleMilestoneExpanded(step.key)}
                    >
                      <View style={styles.msStepHeaderRow}>
                        <Text style={styles.msStepName}>{step.title}</Text>
                        <Text style={styles.msStepExpandIcon}>+</Text>
                      </View>
                    </TouchableOpacity>
                  );
                }

                return (
                  <View key={step.key} style={[styles.msStepCard, { borderColor: colors.cardBorder }]}> 
                    <View style={styles.msStepHeaderRow}>
                      <Text style={styles.msStepName}>{step.title}</Text>
                      {isCurrent && (
                        <View style={[styles.msStepBadge, { backgroundColor: `${colors.accent}20` }]}> 
                          <Text style={[styles.msStepBadgeText, { color: colors.accent }]}>{t("debts.screen.milestones.current")}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.msStepDescription}>{step.description}</Text>
                    <Text style={styles.msStepMetric}>{step.metricLabel}</Text>
                    {renderTargetEditor(step)}
                    <View style={styles.msProgressTrack}>
                      <View
                        style={[
                          styles.msProgressFill,
                          {
                            width: `${Math.round(step.progress * 100)}%`,
                            backgroundColor: step.isCompleted ? colors.success : colors.accent,
                          },
                        ]}
                      />
                    </View>
                    {step.key === "hull" && payoffActiveDebts.length > 0 && !step.isCompleted ? (
                      <View style={styles.msPayoffSection}>
                        <Text style={styles.msPayoffTitle}>{t("debts.screen.milestones.compareTitle")}</Text>
                        <Text style={styles.msPayoffLabel}>{t("debts.screen.milestones.extraLabel")}</Text>
                        <TextInput
                          style={styles.msPayoffInput}
                          keyboardType="decimal-pad"
                          value={hullExtraDraft}
                          onChangeText={(v) => setHullExtraDraft(v.replace(/[^0-9.]/g, ""))}
                          placeholder="0"
                          placeholderTextColor={colors.textMuted}
                        />
                        <View style={styles.msPayoffChips}>
                          {[50, 100, 250, 500].map((amt) => (
                            <TouchableOpacity
                              key={amt}
                              style={[styles.msPayoffChip, { borderColor: colors.cardBorder }]}
                              onPress={() => setHullExtraDraft(String(amt))}
                            >
                              <Text style={styles.msPayoffChipText}>+{formatCurrency(amt)}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <View style={[styles.msPayoffRecBox, { borderColor: colors.cardBorder }]}>
                          <Text style={styles.msPayoffRecText}>{payoffRecommendation}</Text>
                          {hullUnsolvableNote ? (
                            <Text style={[styles.msPayoffRecText, { color: colors.warning, marginTop: 4 }]}>
                              {hullUnsolvableNote}
                            </Text>
                          ) : null}
                        </View>
                        {/* Avalanche */}
                        <View style={[styles.msPayoffCard, { borderColor: strategy === "avalanche" ? colors.accent : colors.cardBorder }]}>
                          <Text style={styles.msPayoffCardTitle}>{t("debts.screen.strategy.labels.avalanche")}</Text>
                          <Text style={styles.msPayoffCardHint}>{t("debts.screen.milestones.avalancheHint")}</Text>
                          <View style={styles.msPayoffMetricRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.msPayoffMetricLabel}>{t("debts.screen.milestones.currentColumn")}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffMonths(t, avalancheBase.monthsToPayoff)}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffInterest(avalancheBase)}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.msPayoffMetricLabel}>{t("debts.screen.milestones.perMonth", { amount: formatCurrency(hullExtraAmount) })}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffMonths(t, avalancheWhatIf.monthsToPayoff)}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffInterest(avalancheWhatIf)}</Text>
                            </View>
                          </View>
                          <Text style={[styles.msPayoffSaved, { color: colors.success }]}>
                            {formatPlanSavings(avalancheBase, avalancheWhatIf)}
                          </Text>
                          <TouchableOpacity
                            style={[styles.msPayoffUseBtn, strategy === "avalanche" && { borderColor: colors.accent, backgroundColor: `${colors.accent}20` }]}
                            onPress={() => handleChangeStrategy("avalanche")}
                          >
                            <Text style={[styles.msPayoffUseBtnText, strategy === "avalanche" && { color: colors.accent }]}>
                              {strategy === "avalanche" ? t("debts.screen.milestones.currentMethod") : t("debts.screen.milestones.useAvalanche")}
                            </Text>
                          </TouchableOpacity>
                        </View>
                        {/* Snowball */}
                        <View style={[styles.msPayoffCard, { borderColor: strategy === "snowball" ? colors.accent : colors.cardBorder }]}>
                          <Text style={styles.msPayoffCardTitle}>{t("debts.screen.strategy.labels.snowball")}</Text>
                          <Text style={styles.msPayoffCardHint}>{t("debts.screen.milestones.snowballHint")}</Text>
                          <View style={styles.msPayoffMetricRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.msPayoffMetricLabel}>{t("debts.screen.milestones.currentColumn")}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffMonths(t, snowballBase.monthsToPayoff)}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffInterest(snowballBase)}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.msPayoffMetricLabel}>{t("debts.screen.milestones.perMonth", { amount: formatCurrency(hullExtraAmount) })}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffMonths(t, snowballWhatIf.monthsToPayoff)}</Text>
                              <Text style={styles.msPayoffMetricValue}>{formatPayoffInterest(snowballWhatIf)}</Text>
                            </View>
                          </View>
                          <Text style={[styles.msPayoffSaved, { color: colors.success }]}>
                            {formatPlanSavings(snowballBase, snowballWhatIf)}
                          </Text>
                          <TouchableOpacity
                            style={[styles.msPayoffUseBtn, strategy === "snowball" && { borderColor: colors.accent, backgroundColor: `${colors.accent}20` }]}
                            onPress={() => handleChangeStrategy("snowball")}
                          >
                            <Text style={[styles.msPayoffUseBtnText, strategy === "snowball" && { color: colors.accent }]}>
                              {strategy === "snowball" ? t("debts.screen.milestones.currentMethod") : t("debts.screen.milestones.useSnowball")}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : null}
                    {/* Linked emergency fund: the reserve IS the designated
                        accounts' combined balance, so the manual editor
                        (which logs Savings budget entries) would no longer
                        move these milestones - point at the Bridge instead. */}
                    {(step.key === "keel" || step.key === "deck") &&
                    !step.isCompleted &&
                    efSource.linked ? (
                      <Text style={[styles.msPayoffMetricLabel, { marginBottom: 4 }]}>
                        {t("debts.screen.milestones.trackedLinked", {
                          count: efSource.accounts.length,
                          amount: formatCurrency(effectiveReserve),
                        })}
                      </Text>
                    ) : null}
                    {(step.key === "keel" || step.key === "deck") &&
                    !step.isCompleted &&
                    !efSource.linked ? (
                      <View style={styles.msSavingsLogSection}>
                        <Text style={styles.msSavingsLogLabel}>{t("debts.screen.milestones.setSavings")}</Text>
                        <Text style={[styles.msPayoffMetricLabel, { marginBottom: 4 }]}>
                          {t("debts.screen.milestones.currentAmount", { amount: formatCurrency(effectiveReserve) })}
                        </Text>
                        <View style={styles.msSavingsLogRow}>
                          <TextInput
                            style={styles.msSavingsLogInput}
                            placeholder={String(Math.round(effectiveReserve))}
                            placeholderTextColor={colors.textMuted}
                            keyboardType="decimal-pad"
                            value={savingsDraft}
                            onChangeText={setSavingsDraft}
                          />
                          <TouchableOpacity
                            style={[styles.msSavingsLogBtn, { backgroundColor: colors.accent }]}
                            onPress={() => {
                              const parsed = parseMoneyInput(savingsDraft) ?? NaN;
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                handleSetSavingsReserve(parsed);
                              }
                            }}
                          >
                            <Text style={[styles.msSavingsLogBtnText, { color: colors.accentButtonText }]}>{t("debts.screen.milestones.set")}</Text>
                          </TouchableOpacity>
                        </View>
                        <View style={styles.msTargetQuickRow}>
                          {[-100, -50, 50, 100].map((amount) => (
                            <TouchableOpacity
                              key={amount}
                              style={[styles.msTargetQuickBtn, { borderColor: colors.cardBorder }]}
                              onPress={() => handleSetSavingsReserve(Math.max(0, effectiveReserve + amount))}
                            >
                              <Text style={styles.msTargetQuickText}>{amount > 0 ? "+" : ""}{formatCurrency(amount)}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        {savingsUndo ? (
                          <View style={styles.msSavingsUndoRow}>
                            <Text style={styles.msSavingsUndoText}>
                              {t("debts.screen.milestones.savingsChanged", {
                                from: formatCurrency(savingsUndo.from),
                                to: formatCurrency(savingsUndo.to),
                              })}
                            </Text>
                            <TouchableOpacity
                              style={styles.msSavingsUndoBtn}
                              onPress={() => void handleUndoSavingsChange()}
                              accessibilityRole="button"
                              accessibilityLabel={t("common.undoLastAction")}
                            >
                              <Text style={[styles.msSavingsUndoBtnText, { color: colors.accent }]}>
                                {t("common.undo")}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                    <Text style={styles.msNextAction}>{step.nextAction}</Text>
                    <View style={styles.msStepActionRow}>
                      {!isCurrent ? (
                        <TouchableOpacity
                          style={[styles.msStepActionBtn, { borderColor: colors.cardBorder, backgroundColor: colors.bg }]}
                          onPress={() => toggleMilestoneExpanded(step.key)}
                        >
                          <Text style={styles.msStepActionText}>{t("debts.screen.milestones.collapse")}</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={[styles.msStepActionBtn, { borderColor: colors.cardBorder, backgroundColor: colors.bg }]}
                        onPress={() => handleSetCurrentMilestone(step.key)}
                      >
                        <Text style={styles.msStepActionText}>{getMilestoneBuildActionLabel(t, step.key)}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.msStepActionBtn,
                          {
                            borderColor: step.isCompleted ? colors.success : colors.accent,
                            backgroundColor: step.isCompleted ? `${colors.success}20` : `${colors.accent}20`,
                          },
                        ]}
                        onPress={() => handleToggleMilestoneComplete(step)}
                      >
                        <Text
                          style={[
                            styles.msStepActionText,
                            { color: step.isCompleted ? colors.success : colors.accent },
                          ]}
                        >
                          {step.isCompleted ? t("debts.screen.milestones.markInProgress") : t("debts.screen.milestones.markComplete")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
              {allMilestonesCompleted ? (
                <View style={[styles.msJourneyCompleteCard, { borderColor: colors.success, backgroundColor: `${colors.success}12` }]}>
                  <Text style={[styles.msJourneyCompleteTitle, { color: colors.success }]}>{t("debts.screen.milestones.arkComplete")}</Text>
                  <Text style={styles.msJourneyCompleteMessage}>{t("debts.screen.milestones.arkCompleteMessage")}</Text>
                </View>
              ) : null}
            </ScrollView>
            <TouchableOpacity
              style={styles.msFullDoneBtn}
              onPress={closeMilestonesModal}
            >
              <Text style={styles.msFullDoneText}>{t("common.done")}</Text>
            </TouchableOpacity>
          </View>
        </SheetKeyboardAvoider>
        <ConfirmHost />
      </Modal>

      <ConfirmDialog
        visible={pendingDeleteDebt !== null}
        title={t("debts.screen.deleteDialog.title")}
        message={t("debts.screen.deleteDialog.message", { name: pendingDeleteDebt?.name ?? "" })}
        onRequestClose={() => setPendingDeleteDebt(null)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "cancel",
            onPress: () => setPendingDeleteDebt(null),
          },
          { text: t("common.delete"), style: "destructive", onPress: confirmDelete },
        ]}
      >
        {pendingDeleteDebt &&
        debtHasInsights(cardBenefitsState, pendingDeleteDebt.id) ? (
          <TouchableOpacity
            style={styles.dialogInsightsRow}
            onPress={() => setDeleteInsightsToo((current) => !current)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: deleteInsightsToo }}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.dialogCheck,
                deleteInsightsToo && styles.dialogCheckOn,
              ]}
            >
              {deleteInsightsToo ? (
                <Text style={styles.dialogCheckMark}>✓</Text>
              ) : null}
            </View>
            <View style={styles.dialogInsightsText}>
              <Text style={styles.dialogInsightsLabel}>
                {t("debts.benefits.deleteCard.alsoDelete")}
              </Text>
              <Text style={styles.dialogInsightsHint}>
                {deleteInsightsToo
                  ? t("debts.benefits.deleteCard.deleteHint")
                  : t("debts.benefits.deleteCard.keepHint")}
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}
      </ConfirmDialog>
      {coachmark}
    </View>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    keyboardAvoider: { flex: 1 },
    listContent: { paddingHorizontal: tokens.pad },

    // With the LoadErrorBanner above the list, the banner has already cleared
    // the status bar, so the fixed top padding would stack on it as a blank
    // band. A negative margin (not a smaller paddingTop) pulls the whole
    // section up, so the absolutely positioned header icons move with it.
    titleSectionBelowBanner: { marginTop: -(56 - tokens.gap) },
    titleSection: { paddingTop: 56, paddingBottom: tokens.gap, alignItems: "center" as const, position: "relative" as const },
    searchIconBtn: {
      position: "absolute" as const,
      top: 56,
      right: 0,
      width: 40,
      height: 40,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center" as const,
      justifyContent: "center" as const,
    },
    searchIconGlyph: { fontSize: 20 },
    appLabel: { fontSize: scale(12), color: colors.textDim, letterSpacing: 2, marginBottom: 4, textAlign: "center" as const },
    screenTitle: { fontSize: scale(28), fontWeight: "700" as const, color: colors.text, marginBottom: 4, textAlign: "center" as const },
    screenSubtitle: { fontSize: scale(14), color: colors.textMuted, textAlign: "center" as const },

    summaryCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: `${colors.accent}30`,
      borderRadius: tokens.radius + 4,
      padding: tokens.padLg,
      marginBottom: tokens.gapLg,
    },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryLeft: { flex: 1 },
  summaryLabel: { fontSize: scale(11), color: colors.textDim, letterSpacing: 1, marginBottom: 4 },
  summaryAmount: { fontSize: scale(32), fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
  paidText: { fontSize: scale(14), color: colors.success, fontWeight: "600", marginTop: 4 },
  summaryRingWrap: { alignItems: "center", justifyContent: "center" },
  summaryRingInner: { width: 80, height: 80, justifyContent: "center", alignItems: "center" },
  summaryRingLabel: { position: "absolute", fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  summaryRingHint: { marginTop: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: tokens.radiusPill },
  summaryRingHintText: { fontSize: scale(10), fontWeight: "700", letterSpacing: 0.2 },

   badgeRow: { flexDirection: "row", gap: 8, marginTop: 14 },
   badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
   badgeText: { fontSize: 11, fontWeight: "600" },
   ownerSummaryRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
   },
   ownerSummaryCard: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
   },
   ownerSummaryLabel: {
    fontSize: 11,
    color: colors.textMuted,
    marginBottom: 2,
   },
   ownerSummaryValue: {
    fontSize: 13,
    color: colors.text,
    fontWeight: "700",
   },
   smartPlanChipRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
   },
   smartPlanChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
   },
   smartPlanChipLabel: {
    fontSize: 11,
    color: colors.textMuted,
    marginBottom: 3,
   },
   smartPlanChipValue: {
    fontSize: 13,
    color: colors.text,
    fontWeight: "700",
   },
    milestonesCard: {
      marginTop: tokens.gapSm,
      borderWidth: 1,
      borderRadius: tokens.radiusSm,
      paddingHorizontal: tokens.padSm,
      paddingVertical: 7,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    milestonesInlineText: {
      fontSize: 10,
      color: colors.textDim,
      fontWeight: "600",
      maxWidth: "95%",
    },
    milestonesSubText: {
      fontSize: 9,
      color: colors.textMuted,
      marginTop: 2,
    },
    milestoneArrow: {
      color: colors.textDim,
      fontSize: 18,
      fontWeight: "600",
    },
    milestoneArkLabel: {
      color: colors.accent,
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.3,
    },

  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: tokens.gap },
  sectionTitle: { fontSize: scale(16), fontWeight: "600", color: colors.text },
  sectionActions: { flexDirection: "row", gap: 8, alignItems: "center" },
  addBtn: {
    backgroundColor: colors.accent,
    borderRadius: tokens.radiusSm,
    paddingHorizontal: tokens.pad,
    paddingVertical: 8,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  addBtnText: { color: colors.accentButtonText, fontSize: 13, fontWeight: "600" },
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.card,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  ownerFilterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: tokens.gapSm,
  },
  ownerFilterBtn: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ownerFilterText: {
    fontSize: 12,
    fontWeight: "600",
  },

  strategyRow: {
    marginBottom: tokens.gap,
  },
  strategyHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  strategyLabel: {
    fontSize: 11,
    color: colors.textDim,
    letterSpacing: 1,
  },
  strategyPlannerBtn: {
    borderWidth: 1,
    borderRadius: tokens.radiusPill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.card,
  },
  strategyPlannerBtnText: {
    fontSize: 11,
    fontWeight: "700",
  },
  strategyButtons: {
    flexDirection: "row",
    gap: 8,
  },
  strategyButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: "center",
    backgroundColor: colors.card,
  },
  strategyButtonActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  strategyButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textDim,
  },
  strategyButtonTextActive: {
    color: colors.accentButtonText,
  },
  strategyHint: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 6,
  },
  milestoneDescription: {
    fontSize: 12,
    color: colors.textDim,
  },
  milestoneMetric: {
    fontSize: 12,
    color: colors.text,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  targetEditorRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  targetInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 8,
    backgroundColor: colors.bg,
    color: colors.text,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    fontWeight: "600",
  },
  targetSaveBtn: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  targetSaveText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textDim,
  },
  targetQuickRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  targetQuickBtn: {
    borderWidth: 1,
    borderRadius: tokens.radiusPill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.bg,
  },
  targetQuickText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textDim,
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.cardBorder,
    borderRadius: tokens.radiusPill,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: tokens.radiusPill,
    minWidth: 2,
  },

  /* ── Full-screen milestones modal ── */
  msFullOverlay: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  msFullBox: {
    flex: 1,
    paddingHorizontal: 20,
  },
  msFullTitle: {
    fontSize: 26,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 8,
  },
  msFullMessage: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.textDim,
    marginBottom: 20,
  },
  msFullList: {
    flex: 1,
  },
  msFullListContent: {
    gap: 14,
    paddingBottom: 12,
  },
  msFullDoneBtn: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    marginTop: 8,
  },
  msFullDoneText: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
  },

  /* ── Milestone step cards (full-screen) ── */
  msStepCard: {
    borderWidth: 1,
    borderRadius: tokens.radius - 2,
    padding: tokens.padSm,
    gap: tokens.gapSm,
    backgroundColor: colors.card,
  },
  msStepHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  msStepName: {
    color: colors.text,
    fontSize: scale(17),
    fontWeight: "700",
    flexShrink: 1,
  },
  msStepBadge: {
    borderRadius: tokens.radiusPill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  msStepBadgeText: {
    fontSize: 13,
    fontWeight: "700",
  },
  msStepExpandIcon: {
    color: colors.textDim,
    fontSize: 22,
    fontWeight: "600",
  },
  msStepDescription: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.textDim,
  },
  msStepMetric: {
    fontSize: 15,
    color: colors.text,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  msTargetEditorRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  msTargetInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 10,
    backgroundColor: colors.bg,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: "600",
  },
  msTargetSaveBtn: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  msTargetSaveText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textDim,
  },
  msTargetQuickRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  msTargetQuickBtn: {
    borderWidth: 1,
    borderRadius: tokens.radiusPill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: colors.bg,
  },
  msTargetQuickText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textDim,
  },
  msProgressTrack: {
    height: 10,
    backgroundColor: colors.cardBorder,
    borderRadius: tokens.radiusPill,
    overflow: "hidden",
  },
  msProgressFill: {
    height: "100%",
    borderRadius: tokens.radiusPill,
    minWidth: 2,
  },
  msNextAction: {
    fontSize: 13,
    color: colors.textMuted,
  },
  msSavingsLogSection: {
    marginTop: 12,
    marginBottom: 8,
    gap: 8,
  },
  msSavingsUndoRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  msSavingsUndoText: {
    flex: 1,
    fontSize: 13,
    color: colors.textDim,
  },
  msSavingsUndoBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: "center" as const,
  },
  msSavingsUndoBtnText: {
    fontSize: 13,
    fontWeight: "800" as const,
    letterSpacing: 0.5,
  },
  msSavingsLogLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: colors.text,
  },
  msSavingsLogRow: {
    flexDirection: "row" as const,
    gap: 10,
    alignItems: "center" as const,
  },
  msSavingsLogInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  msSavingsLogBtn: {
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  msSavingsLogBtnText: {
    fontSize: 15,
    fontWeight: "700" as const,
  },
  // Up to three actions share this row. Content-sized + wrap rather than
  // equal thirds: "Als erledigt markieren" / "Отметить завершённым" do not
  // fit a third of a 360dp sheet, so a long label takes its own line.
  msStepActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  msStepActionBtn: {
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  msStepActionText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textDim,
  },
  msJourneyCompleteCard: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
    marginBottom: 8,
  },
  msJourneyCompleteTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 4,
  },
  msJourneyCompleteMessage: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },

  /* ── Hull payoff comparison (inside milestone modal) ── */
  msPayoffSection: {
    marginTop: 6,
    gap: 8,
  },
  msPayoffTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: colors.text,
    marginBottom: 2,
  },
  msPayoffLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    letterSpacing: 0.5,
    color: colors.textDim,
  },
  msPayoffInput: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 10,
    backgroundColor: colors.bg,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    fontWeight: "600" as const,
  },
  msPayoffChips: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  msPayoffChip: {
    borderWidth: 1,
    borderRadius: tokens.radiusPill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.bg,
  },
  msPayoffChipText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: colors.textDim,
  },
  msPayoffRecBox: {
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  msPayoffRecText: {
    fontSize: 12,
    color: colors.textDim,
    lineHeight: 18,
  },
  msPayoffCard: {
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: colors.card,
    padding: 12,
    gap: 6,
  },
  msPayoffCardTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: colors.text,
  },
  msPayoffCardHint: {
    fontSize: 12,
    color: colors.textDim,
  },
  msPayoffMetricRow: {
    flexDirection: "row" as const,
    gap: 10,
  },
  msPayoffMetricLabel: {
    fontSize: 11,
    color: colors.textDim,
    marginBottom: 2,
  },
  msPayoffMetricValue: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: colors.text,
    fontVariant: ["tabular-nums"] as const,
  },
  msPayoffSaved: {
    fontSize: 13,
    fontWeight: "700" as const,
  },
  msPayoffUseBtn: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center" as const,
    backgroundColor: colors.bg,
  },
  msPayoffUseBtnText: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: colors.textDim,
  },

  emptyWrap: { alignItems: "center", paddingVertical: 48 },
  emptyEmoji: { fontSize: scale(40), marginBottom: 12 },
  emptyTitle: { fontSize: scale(16), fontWeight: "600", color: colors.text, marginBottom: 4 },
  emptySub: { fontSize: scale(13), color: colors.textMuted, textAlign: "center" },
  emptyActionBtn: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  emptyActionText: {
    fontSize: 13,
    fontWeight: "600",
  },

  dialogInsightsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: -6,
    marginBottom: 18,
  },
  dialogCheck: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  dialogCheckOn: { borderColor: colors.danger, backgroundColor: colors.danger },
  dialogCheckMark: { fontSize: 13, fontWeight: "800", color: colors.bg },
  dialogInsightsText: { flex: 1, gap: 2 },
  dialogInsightsLabel: { fontSize: 14, fontWeight: "600", color: colors.text },
  dialogInsightsHint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },

  /* FAB */
  fab: {
    position: "absolute",
    // `bottom` is applied inline at the call site from the live safe-area
    // inset (useFabBottomOffset) so the FAB always clears the tab bar.
    right: FAB_RIGHT,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: tokens.radius,
    backgroundColor: colors.accent,
    justifyContent: "center",
    alignItems: "center",
    elevation: 6,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  fabText: {
    fontSize: scale(26),
    fontWeight: "300",
    color: colors.accentButtonText || colors.bg,
    lineHeight: 28,
  },
});
};

export default DebtTrackerScreen;
