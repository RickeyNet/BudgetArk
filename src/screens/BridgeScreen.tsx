/**
 * BudgetArk - Bridge Tab (net worth)
 * File: src/screens/BridgeScreen.tsx
 *
 * The app's home tab: assets vs debts, net worth history, per-account
 * rise/drop deltas, Live Holdings, and the emergency-fund summary. Asset
 * accounts are edited here (add/update via atomic assetAccountStorage
 * helpers); the debts themselves live on the DebtTracker tab.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost, { showConfirm } from "../components/ConfirmHost";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { TAB_BAR_BASE_HEIGHT } from "../navigation/tabBarLayout";
import { parseMoneyInput } from "../utils/parseMoneyInput";
import {
  isCryptoRow,
  resolveRowSymbol,
  type AccountFieldIssue,
  type AccountRowIssue,
  validateAccountEditor,
} from "../utils/accountEditorValidation";
import LoadErrorBanner from "../components/LoadErrorBanner";
import { generateUUID } from "../utils/uuid";
import { describeApy, describeApyGap, parseApyInput } from "../utils/savingsInterest";
import NetWorthHistoryCard from "../components/NetWorthHistoryCard";
import NetWorthProjectionCard from "../components/NetWorthProjectionCard";
import TrackingStripCard from "../components/TrackingStripCard";
import ArkProgressCard from "../components/ArkProgressCard";
import BridgeCustomizeModal from "../components/BridgeCustomizeModal";
import {
  getHiddenBridgeCards,
  setBridgeCardHidden,
  type BridgeCardId,
} from "../storage/bridgeLayoutStorage";
import { computeMilestoneProgress, emergencyFundTarget, milestoneSpendInputs } from "../utils/debtTrackerMath";
import { isArkUntouched, summarizeArk } from "../utils/arkProgress";
import CashFlowChart, { type CashFlowPoint } from "../components/CashFlowChart";
import Medal from "../components/Medal";
import AchievementsScreen from "./AchievementsScreen";
import { ACHIEVEMENT_DEFS } from "../data/achievementDefs";
import { useAchievements } from "../achievements/AchievementsProvider";
import {
  AssetAccount,
  AssetAccountCategory,
  ASSET_ACCOUNT_CATEGORIES,
  categorySupportsHoldings,
  categoryIsPureHoldings,
  CachedQuote,
  Debt,
  DebtMilestonePlan,
  Holding,
  HoldingsSettings,
  NetWorthSnapshot,
  RootTabParamList,
  SavingsGoal,
  BudgetEntry,
} from "../types";
import PurchasePlanList, {
  filterPurchasePlans,
} from "../components/PurchasePlanList";
import {
  getEmergencyFundNoticeSettled,
  settleEmergencyFundNotice,
} from "../storage/emergencyFundNoticeStorage";
import EmergencyFundSavingsBanner from "../components/EmergencyFundSavingsBanner";
import {
  addBudgetEntry,
  countUndecidedSavingsTowardEmergencyFund,
  getBudgetEntries,
} from "../storage/budgetStorage";
import { calcMonthlyCashFlow } from "../utils/purchasePlanner";
import { getDebts } from "../storage/debtStorage";
import CardKeepAliveBanner from "../components/CardKeepAliveBanner";
import ConnectionsAttentionBanner from "../components/ConnectionsAttentionBanner";
import {
  dismissCardKeepAliveForMonth,
  getCardKeepAliveDismissals,
  type CardKeepAliveDismissals,
} from "../storage/cardKeepAliveDismissalStorage";
import { getSavingsGoals, saveSavingsGoals } from "../storage/savingsGoalStorage";
import { getDebtMilestonePlan } from "../storage/debtMilestoneStorage";
import {
  getAssetAccounts,
  addAssetAccount,
  updateAssetAccount,
  deleteAssetAccount,
  restoreAssetAccount,
} from "../storage/assetAccountStorage";
import { subscribeDataChanged } from "../storage/dataChangeNotifier";
import {
  getHoldings,
  saveHoldings,
  deleteHolding as deleteHoldingRecord,
  restoreHolding,
} from "../storage/holdingsStorage";
import { getQuoteCache } from "../storage/quoteCacheStorage";
import {
  getHoldingsSettings,
  setHoldingsEnabled,
} from "../storage/holdingsSettingsStorage";
import { refreshQuotes } from "../services/quotesService";
import {
  collectSymbols,
  holdingMarketValue,
  holdingsTotalValue,
  holdingGainLoss,
  holdingKind,
  isCryptoPair,
  isValidSymbol,
  normalizeSymbol,
  accountHoldingsValue,
  isQuoteRefreshDue,
  unpricedSymbols,
} from "../utils/holdingsMath";
import { syncNetWorthSnapshot } from "../storage/netWorthSnapshotStorage";
import { getAccountValueHistory } from "../storage/accountValueSnapshotStorage";
import { getQuotePriceHistory } from "../storage/quotePriceHistoryStorage";
import type { QuotePriceHistory } from "../utils/netWorthAttribution";
import {
  ACCOUNT_CHANGE_PERIODS,
  combineChanges,
  type AccountChangePeriodKey,
  type AccountValueHistory,
  type CombinedChange,
} from "../utils/accountValueHistory";
import {
  buildAccountBreakdown,
  buildAccountChanges,
  buildAccountDonutSlices,
  buildHoldingsCategoryData,
  buildTrailingCashFlow,
  computeTrackedAccountsTotal,
  formatNextQuoteRefresh,
  hasAnyAccountChange,
} from "../utils/bridgeMath";
import { useTheme } from "../theme/ThemeProvider";
import { useUndo } from "../undo/UndoProvider";
import { triggerHaptic } from "../utils/haptics";
import { useDensity } from "../theme/DensityProvider";
import { useWideScreen, usePagePadding } from "../theme/useWideScreen";
import { desktopHeader } from "../theme/desktopHeader";
import DesktopSplit, { DesktopSide } from "../components/DesktopSplit";
import type { DensityTokens } from "../theme/density";
import { useCurrency } from "../currency/CurrencyProvider";
import { useTabCoachmark } from "../onboarding/useTabCoachmark";
import { useCoachmarkAnchor } from "../onboarding/CoachmarkAnchorContext";
import type { ThemeColors } from "../theme/themes";
import { calculateNetWorthTotals } from "../utils/netWorth";
import { applyAndPersistMissedContributions } from "../utils/linkedAccountRecurringApply";
import { planEmergencyFundChange } from "../utils/savingsGoals";
import { buildEntryDateISO, localYearMonth } from "../utils/entryDate";
import { usePresentAfterDismiss } from "../hooks/usePresentAfterDismiss";
import {
  getEmergencyFundSource,
  resolveEmergencyFundAmount,
  resolveEmergencyFundGoal,
  fundSavingsNotice,
  sumUndecidedSavings,
  sumEmergencyFundEntries,
} from "../utils/emergencyFund";
import DonutChart, { type DonutSlice } from "../components/DonutChart";
import { KeyboardAwareModalOverlay } from "../components/KeyboardAwareModalOverlay";
import {
  holdingsDisclosureTitle,
  holdingsDisclosureIntro,
  holdingsDisclosurePoints,
} from "../data/holdingsDisclosure";

/** Emoji glyph per asset category for the account-row icon chip. */
const ACCOUNT_ICONS: Record<AssetAccountCategory, string> = {
  checking: "🏦",
  savings: "💰",
  retirement: "📈",
  hsa: "🏥",
  investment: "📊",
  other: "💼",
};
const iconForCategory = (category: AssetAccountCategory): string =>
  ACCOUNT_ICONS[category] ?? "💼";

/** Default broker that pre-broker (orphaned) holdings get migrated into. */
const DEFAULT_BROKER_NAME = "My Holdings";

/**
 * One editable holding row inside the broker (holdings account) modal. `id` is
 * set for rows that map to an existing Holding; new rows leave it undefined
 * until save assigns one. `key` is a stable React list key independent of id.
 *
 * `kind` picks the layout/fields:
 *   - "ticker": a stock/ETF/crypto by symbol + shares (+ optional cost).
 *   - "fund":   a 401k fund with no public ticker - a name + current value,
 *     plus an OPTIONAL proxy ticker (e.g. VOO) entered in `symbol`. With a
 *     proxy it becomes a proxy-tracked holding (value drifts with the index);
 *     without one it's a manual fixed value.
 */
/**
 * Message key per validation issue. Spelled out as literals (not built from
 * the issue name) so the typed key tree checks every one.
 */
const ACCOUNT_FIELD_ERROR_KEYS = {
  name: "bridge.screen.assetModal.errors.name",
  balance: "bridge.screen.assetModal.errors.balance",
  apy: "bridge.screen.assetModal.errors.apy",
} as const satisfies Record<AccountFieldIssue, string>;

const ACCOUNT_ROW_ERROR_KEYS = {
  symbol: "bridge.screen.assetModal.errors.symbol",
  cryptoSymbol: "bridge.screen.assetModal.errors.cryptoSymbol",
  shares: "bridge.screen.assetModal.errors.shares",
  units: "bridge.screen.assetModal.errors.units",
  costBasis: "bridge.screen.assetModal.errors.costBasis",
  fundName: "bridge.screen.assetModal.errors.fundName",
  fundValue: "bridge.screen.assetModal.errors.fundValue",
  proxy: "bridge.screen.assetModal.errors.proxy",
} as const satisfies Record<AccountRowIssue, string>;

type TickerDraft = {
  key: string;
  id?: string;
  kind: "ticker" | "fund";
  /** Crypto rather than Stock/ETF (kind === "ticker"); see resolveRowSymbol. */
  isCrypto?: boolean;
  /** Symbol already stored for this holding; undefined on new rows. */
  savedSymbol?: string;
  symbol: string;
  shares: string;
  costBasis: string;
  /** Fund label, e.g. "Spartan 500 Index Pool Class D" (kind === "fund"). */
  name: string;
  /** Fund's current value in display currency (kind === "fund"). */
  value: string;
};

const BridgeScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors, showAmbientBackground } = useTheme();
  const { tokens } = useDensity();
  const { formatCurrency, formatCompactCurrency, preference, rates } = useCurrency();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const coachmark = useTabCoachmark("Bridge");
  const listRef = useRef<FlatList>(null);
  const anchorBridgeAccounts = useCoachmarkAnchor("bridge-accounts-card", { scrollRef: listRef });
  const anchorBridgeHistory = useCoachmarkAnchor("bridge-history-card", { scrollRef: listRef });
  const styles = useMemo(() => makeStyles(colors, tokens), [colors, tokens]);
  // Desktop page layout (sidebar showing): header top-left, two columns.
  const wide = useWideScreen();
  const pagePadding = usePagePadding();

  const [entries, setEntries] = useState<BudgetEntry[]>([]);
  /** Free-cash-flow context for the Purchase Plans header's fit verdict. */
  const planCashFlow = useMemo(() => calcMonthlyCashFlow(entries), [entries]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [assetAccounts, setAssetAccounts] = useState<AssetAccount[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [quotes, setQuotes] = useState<Record<string, CachedQuote>>({});
  const [holdingsSettings, setHoldingsSettings] = useState<HoldingsSettings>({
    enabled: false,
    disclosureAcknowledged: false,
  });
  const [netWorthSnapshots, setNetWorthSnapshots] = useState<NetWorthSnapshot[]>([]);
  const [accountValueHistory, setAccountValueHistory] = useState<AccountValueHistory>({});
  // Daily prices per held symbol: lets the history card say how much of a
  // net-worth change was the market.
  const [quotePriceHistory, setQuotePriceHistory] = useState<QuotePriceHistory>({});
  const [keepAliveDismissals, setKeepAliveDismissals] =
    useState<CardKeepAliveDismissals>({});
  // Window the rise/drop deltas compare against. 30D matches the net-worth
  // history card's default range.
  const [changePeriod, setChangePeriod] = useState<AccountChangePeriodKey>("30D");
  const [milestonePlan, setMilestonePlan] = useState<DebtMilestonePlan | null>(null);
  // Null until read, so a hidden card never flashes on screen first.
  const [hiddenCards, setHiddenCards] = useState<BridgeCardId[] | null>(null);
  const [showCustomize, setShowCustomize] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  const [showHoldingsDisclosure, setShowHoldingsDisclosure] = useState(false);
  // Count of holding records in storage even while the feature is off, so we
  // can nudge a device whose partner shared holdings it can't yet see.
  const [syncedHoldingsCount, setSyncedHoldingsCount] = useState(0);
  const [quotesLastFetchedAt, setQuotesLastFetchedAt] = useState<string | null>(
    null
  );
  const [isRefreshingPrices, setIsRefreshingPrices] = useState(false);
  // Outcome of the last manual price refresh that needs explaining (a failure
  // or a server-side throttle). Cleared on the next attempt or a fresh load -
  // a successful update speaks for itself through the prices/labels.
  const [priceRefreshNotice, setPriceRefreshNotice] = useState<string | null>(null);

  const [showAssetModal, setShowAssetModal] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetAccount | null>(null);
  const [assetName, setAssetName] = useState("");
  const [assetBalance, setAssetBalance] = useState("");
  /** APY percent as typed; parsed fail-closed on save (utils/savingsInterest). */
  const [assetApy, setAssetApy] = useState("");
  const [assetCategory, setAssetCategory] = useState<AssetAccountCategory>("checking");
  // "This savings account is (part of) my emergency fund" toggle in the
  // account editor. Only meaningful for the savings category - saveAsset
  // drops it when the account is saved under any other category.
  const [assetIsEmergencyFund, setAssetIsEmergencyFund] = useState(false);
  // Editable ticker rows shown in the modal when the account is an Investment
  // (broker). Holds the broker's holdings while editing; reconciled on save.
  const [brokerTickers, setBrokerTickers] = useState<TickerDraft[]>([]);
  // Account editor feedback. Errors stay hidden until the first refused
  // Save (no red fields while the user is still typing), then track the
  // form live so each one clears as it is fixed.
  const [assetSubmitAttempted, setAssetSubmitAttempted] = useState(false);
  const [assetSaveFailed, setAssetSaveFailed] = useState(false);
  const [assetSaving, setAssetSaving] = useState(false);
  /** A storage read failed on the last load - see LoadErrorBanner. */
  const [loadError, setLoadError] = useState(false);
  const [collapsedAccountCategories, setCollapsedAccountCategories] = useState<
    Set<AssetAccountCategory>
  >(() => new Set(ASSET_ACCOUNT_CATEGORIES));
  // Which broker (Investment account) rows are expanded to show their holdings.
  // Default collapsed - the user taps a broker to reveal its tickers.
  const [expandedBrokers, setExpandedBrokers] = useState<Set<string>>(
    () => new Set()
  );
  const [showEfContribModal, setShowEfContribModal] = useState(false);
  const [efContribAmount, setEfContribAmount] = useState("");
  const [efContribInvalid, setEfContribInvalid] = useState(false);
  const [showEfSavingsNotice, setShowEfSavingsNotice] = useState(false);
  const presentAfterDismiss = usePresentAfterDismiss();
  const [showAchievements, setShowAchievements] = useState(false);
  const {
    unlocked: achievementUnlocked,
    totalCount: totalAchievements,
    runCheck: refreshAchievements,
  } = useAchievements();
  const { pushUndo } = useUndo();

  const refreshNetWorthSnapshots = useCallback(async () => {
    const nextSnapshots = await syncNetWorthSnapshot();
    setNetWorthSnapshots(nextSnapshots);
    // The sync above also just recorded today's per-account values; reload
    // the history so the rise/drop deltas include this capture.
    setAccountValueHistory(await getAccountValueHistory());
    setQuotePriceHistory(await getQuotePriceHistory());
    return nextSnapshots;
  }, []);

  /**
   * Load holdings + cached prices into screen state. Reads the opt-in flag
   * first: when the feature is off, holdings/quotes stay empty so they
   * contribute nothing to net worth and the UI shows the teaser instead.
   *
   * This NEVER hits the network - it only reads the per-device cache. Pulling
   * fresh prices is an explicit user action (the "Update prices" button) so
   * that adding several tickers in a row doesn't spend the daily fetch window
   * on a partial set. See `refreshPricesManually`.
   */
  /**
   * One-time repair for holdings created under the old flat model: they carry
   * no accountId, so they have no broker to display under - their value still
   * counts in the Investment total, but the position itself is invisible and
   * can't be edited or deleted. Attach any such orphan (including one pointing
   * at a since-deleted account) to a default "My Holdings" broker so it shows
   * up and can be edited or moved. Idempotent: a no-op once every holding has a
   * valid broker.
   */
  const migrateOrphanHoldings = useCallback(async () => {
    const settings = await getHoldingsSettings();
    if (!settings.enabled) return;

    const [accounts, holdings] = await Promise.all([
      getAssetAccounts(),
      getHoldings(),
    ]);
    // A holding is "homed" if it points at any holdings-capable account
    // (Investment, Retirement, or HSA) - not just an Investment broker.
    const holdingsAccountIds = new Set(
      accounts.filter((a) => categorySupportsHoldings(a.category)).map((a) => a.id)
    );
    const isOrphan = (h: Holding) =>
      !h.accountId || !holdingsAccountIds.has(h.accountId);
    if (!holdings.some(isOrphan)) return;

    const now = new Date().toISOString();
    let broker: AssetAccount | undefined = accounts.find(
      (a) => a.category === "investment" && a.name === DEFAULT_BROKER_NAME
    );
    if (!broker) {
      broker = {
        id: generateUUID(),
        name: DEFAULT_BROKER_NAME,
        category: "investment",
        balance: 0,
        createdAt: now,
        updatedAt: now,
      };
      // Storage-level append: partner sync may have written accounts since
      // `accounts` was read, and `saveAssetAccounts(snapshot)` would drop them.
      await addAssetAccount(broker);
    }
    const brokerId = broker.id;
    const nextHoldings = holdings.map((h) =>
      isOrphan(h) ? { ...h, accountId: brokerId, updatedAt: now } : h
    );
    await saveHoldings(nextHoldings);
  }, []);

  const loadHoldingsState = useCallback(async (): Promise<HoldingsSettings> => {
    const settings = await getHoldingsSettings();
    setHoldingsSettings(settings);
    // A refresh notice describes a past attempt; don't let it survive a reload.
    setPriceRefreshNotice(null);
    if (!settings.enabled) {
      setHoldings([]);
      setQuotes({});
      setQuotesLastFetchedAt(null);
      // Still read the stored count: holdings sync to this device regardless
      // of the opt-in, so we can surface a nudge when a partner shared some.
      const stored = await getHoldings();
      setSyncedHoldingsCount(stored.length);
      return settings;
    }
    const cache = await getQuoteCache();
    setQuotes(cache.quotes);
    setQuotesLastFetchedAt(cache.lastFetchedAt);
    const live = await getHoldings();
    setHoldings(live);
    setSyncedHoldingsCount(live.length);
    return settings;
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshAchievements();
    }, [refreshAchievements])
  );

  // Bumped when partner sync / bank sync / an import writes storage while
  // this tab is mounted; a dep of the focus loader below so it re-runs and
  // the screen shows the merged accounts/holdings instead of a stale snapshot.
  const [reloadTick, setReloadTick] = useState(0);
  useEffect(
    () => subscribeDataChanged(() => setReloadTick((tick) => tick + 1)),
    []
  );

  useEffect(() => {
    // An unreadable layout shows everything.
    getHiddenBridgeCards()
      .then(setHiddenCards)
      .catch(() => setHiddenCards([]));
  }, []);

  const handleSetCardHidden = useCallback(async (id: BridgeCardId, hidden: boolean) => {
    try {
      setHiddenCards(await setBridgeCardHidden(id, hidden));
    } catch (error) {
      // The checkbox stays as it was, which is what is stored.
      if (__DEV__) console.error("Failed to save the Bridge layout:", error);
      triggerHaptic("error");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Cancellation flag - prevents a slower load from overwriting a newer
      // one's state when the user re-focuses the tab quickly.
      let cancelled = false;
      const loadBridgeData = async () => {
        try {
          // Repair any pre-broker (orphaned) holdings before the loads below so
          // the freshly-created default broker + reassigned holdings are picked
          // up by this same pass. No-op after the first run.
          await migrateOrphanHoldings();
          const [
            storedEntries,
            storedDebts,
            storedGoals,
            storedAssets,
            milestonePlan,
            storedKeepAliveDismissals,
            efNoticeSettled,
          ] = await Promise.all([
            getBudgetEntries(),
            getDebts(),
            getSavingsGoals(),
            getAssetAccounts(),
            getDebtMilestonePlan(),
            getCardKeepAliveDismissals(),
            getEmergencyFundNoticeSettled(),
          ]);
          if (cancelled) return;

          // Apply + persist missed recurring contributions via the shared
          // shell - it owns the save-order invariant that prevents
          // double-crediting (see linkedAccountRecurringApply.ts).
          // BudgetScreen goes through the same shell.
          const processed = await applyAndPersistMissedContributions(
            storedEntries,
            storedAssets
          );
          if (cancelled) return;

          setEntries(processed.entries);
          setDebts(storedDebts);
          setKeepAliveDismissals(storedKeepAliveDismissals);
          setSavingsGoals(storedGoals);
          setAssetAccounts(processed.assetAccounts);
          setMilestonePlan(milestonePlan);
          const notice = fundSavingsNotice(
            efNoticeSettled,
            processed.entries,
            processed.assetAccounts
          );
          setShowEfSavingsNotice(notice === "show");
          // Not awaited into the load: a flag that fails to save must not
          // read as "your data didn't load". It is simply retried next time.
          if (notice === "settle") void settleEmergencyFundNotice().catch(() => undefined);
          await refreshNetWorthSnapshots();
          if (cancelled) return;
          // Holdings load last and from cache only - no network. The user
          // pulls fresh prices explicitly via the "Update prices" button.
          await loadHoldingsState();
          if (cancelled) return;
          setLoadError(false);
        } catch (error) {
          if (cancelled) return;
          if (__DEV__) console.error("Failed to load bridge:", error);
          // Deliberately no reset to empty state here: a failed read is not
          // "no data". Whatever the last good load showed stays on screen
          // (nothing, on a cold start) under a banner that says the read
          // failed and offers a retry.
          setLoadError(true);
        }
        if (!cancelled) setIsLoaded(true);
      };

      loadBridgeData();
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- reloadTick re-runs the loader after a background write (see its declaration)
    }, [loadHoldingsState, migrateOrphanHoldings, refreshNetWorthSnapshots, reloadTick])
  );

  const markedSavings = useMemo(() => sumEmergencyFundEntries(entries), [entries]);
  // Savings entries from before they could be marked: offered in the dialog.
  const undecidedSavings = useMemo(
    () => sumUndecidedSavings(entries),
    [entries]
  );

  // Savings accounts designated as the emergency fund (Bridge account
  // editor). When any exist the EF value is their combined balance and
  // manual contributions are disabled. Goal resolution itself lives in
  // utils/emergencyFund.resolveEmergencyFundGoal.
  const efSource = useMemo(() => getEmergencyFundSource(assetAccounts), [assetAccounts]);

  const spendInputs = useMemo(
    () => milestoneSpendInputs(entries, preference.currencyCode),
    [entries, preference.currencyCode]
  );
  const fundTarget = emergencyFundTarget(
    milestonePlan,
    spendInputs.monthlyEssentialsEstimate
  ).amount;

  const emergencyFundGoal = useMemo(
    () =>
      resolveEmergencyFundGoal({ savingsGoals, assetAccounts, fundTarget, markedSavings }),
    [assetAccounts, savingsGoals, fundTarget, markedSavings],
  );

  // The Build Your Ark card: same inputs as the Debts tab.
  const emergencyFundAmount = useMemo(
    () => resolveEmergencyFundAmount(savingsGoals, assetAccounts, entries),
    [savingsGoals, assetAccounts, entries]
  );
  const ark = useMemo(
    () =>
      summarizeArk(
        milestonePlan,
        computeMilestoneProgress({
          plan: milestonePlan,
          debts,
          savingsGoals,
          effectiveReserve: emergencyFundAmount,
          ...spendInputs,
          formatCurrency,
        })
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t: the helper output is translated; recompute after a language switch
    [milestonePlan, debts, savingsGoals, emergencyFundAmount, spendInputs, formatCurrency, t]
  );

  // Convert holdings (quoted in their own currency - USD for US listings, the
  // pair's quote side for crypto) into the user's display currency, so they
  // sum correctly with the already-localized stored balances.
  const holdingValueOpts = useMemo(
    () => ({ displayCurrency: preference.currencyCode, rates }),
    [preference.currencyCode, rates]
  );

  /**
   * Rise/drop per account over the selected window, keyed by account id:
   * today's live value (cash + priced holdings, same math the rows display)
   * against the recorded daily history. Null = nothing recorded before today
   * yet. Category headers sum these via combineChanges.
   */
  const accountChanges = useMemo(
    () =>
      buildAccountChanges({
        assetAccounts,
        holdings,
        quotes,
        history: accountValueHistory,
        periodKey: changePeriod,
        now: new Date(),
        holdingValueOpts,
      }),
    [assetAccounts, holdings, quotes, holdingValueOpts, accountValueHistory, changePeriod]
  );

  const hasAnyChangeData = useMemo(
    () => hasAnyAccountChange(accountChanges),
    [accountChanges]
  );

  /**
   * One rise/drop line: "▲ +$120.50 (2.1%)" in success green, "▼ -$45.00
   * (0.8%)" in danger red, a muted "±$0.00" when flat, nothing when there's
   * no baseline yet.
   */
  const renderChange = (change: CombinedChange | null) => {
    if (!change) return null;
    const rising = change.amount >= 0.005;
    const dropping = change.amount <= -0.005;
    const color = rising ? colors.success : dropping ? colors.danger : colors.textMuted;
    const arrow = rising ? "▲ +" : dropping ? "▼ -" : "±";
    const pct =
      change.percent != null && (rising || dropping)
        ? ` (${Math.abs(change.percent).toFixed(1)}%)`
        : "";
    return (
      <Text style={[styles.accountChangeText, { color }]}>
        {arrow}
        {formatCurrency(Math.abs(change.amount))}
        {pct}
      </Text>
    );
  };

  const netWorthTotals = useMemo(
    () =>
      calculateNetWorthTotals({
        entries,
        debts,
        savingsGoals,
        assetAccounts,
        holdings,
        quotes,
        displayCurrency: preference.currencyCode,
        rates,
      }),
    [
      assetAccounts,
      debts,
      entries,
      holdings,
      quotes,
      savingsGoals,
      preference.currencyCode,
      rates,
    ]
  );

  /**
   * Total market value of all priced holdings across every holdings-capable
   * category (Investment, Retirement, HSA). Used for the global tracked total.
   */
  const holdingsValue = useMemo(
    () => holdingsTotalValue(holdings, quotes, holdingValueOpts),
    [holdings, quotes, holdingValueOpts]
  );

  /**
   * Per-category data for the holdings-capable sections (Investment,
   * Retirement, HSA). Each entry carries the category's accounts (brokers /
   * providers) and its section total. Pure-holdings categories total their
   * tickers only; HSA adds each account's cash balance to its holdings value.
   */
  const holdingsCategoryData = useMemo(
    () => buildHoldingsCategoryData(assetAccounts, holdings, quotes, holdingValueOpts),
    [assetAccounts, holdings, quotes, holdingValueOpts]
  );

  /**
   * Whether a manual price refresh is allowed yet (daily window). Reading the
   * clock during render is deliberate - the gate only needs re-render-level
   * freshness, and the comparison itself lives in pure holdingsMath.
   */
  const priceRefreshDue = isQuoteRefreshDue(
    quotesLastFetchedAt,
    new Date().getTime()
  );
  /**
   * Whether anything is actually priceable. A portfolio of only manual-value
   * funds has no tickers to fetch, so the update button would be a no-op -
   * hide it rather than let it silently do nothing.
   */
  const hasFetchableSymbols = useMemo(() => collectSymbols(holdings).length > 0, [holdings]);
  /**
   * Tickers that have never had a price don't wait for the daily window: the
   * button opens for them, and the request sends only those (planQuoteRequest).
   */
  const hasUnpricedSymbols = useMemo(
    () => unpricedSymbols(collectSymbols(holdings), quotes).length > 0,
    [holdings, quotes]
  );
  const canUpdatePrices = priceRefreshDue || hasUnpricedSymbols;
  /**
   * Human label for how long until the next refresh is allowed
   * (interval-aware). The clock is read inside the memo - deliberately NOT a
   * dependency - so the countdown re-derives when the fetch timestamp moves
   * rather than on every render.
   */
  const nextRefreshLabel = useMemo(
    () => formatNextQuoteRefresh(quotesLastFetchedAt, new Date().getTime()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t: the helper output is translated; recompute after a language switch
    [quotesLastFetchedAt, t]
  );

  /** Most recent price timestamp across cached quotes, for the "as of" label. */
  const quotesAsOf = useMemo(() => {
    let latest = "";
    for (const holding of holdings) {
      const quote = quotes[normalizeSymbol(holding.symbol)];
      if (quote?.asOf && quote.asOf > latest) latest = quote.asOf;
    }
    return latest;
  }, [holdings, quotes]);

  const totalAssetBalance = useMemo(
    () => assetAccounts.reduce((sum, account) => sum + account.balance, 0),
    [assetAccounts]
  );

  // Investment accounts carry a 0 balance (value lives in their holdings), so
  // add holdings value in explicitly to get the true tracked total. A linked
  // emergency fund is already inside totalAssetBalance (it IS designated
  // accounts) - only a goal-tracked EF is added on top.
  const trackedAccountsTotal = computeTrackedAccountsTotal({
    totalAssetBalance,
    holdingsValue,
    emergencyFundLinked: efSource.linked,
    emergencyFundAmount: emergencyFundGoal?.currentAmount,
  });

  /**
   * Per-category color palette for the asset donut + category headers.
   * Pulled from the active theme so each preset's accent/teal/success/etc.
   * carry through. Keep in sync with ASSET_ACCOUNT_CATEGORIES order.
   */
  const assetCategoryColors = useMemo<Record<AssetAccountCategory, string>>(
    () => ({
      checking: colors.accent,
      savings: colors.teal,
      retirement: colors.success,
      hsa: colors.warning,
      investment: colors.danger,
      other: colors.textDim,
    }),
    [colors]
  );

  /**
   * Group asset accounts by category, drop empty groups, and tally each.
   * Iteration order follows ASSET_ACCOUNT_CATEGORIES so the UI stays stable
   * regardless of insertion order.
   */
  // Holdings categories (Investment/Retirement/HSA) render in their own
  // broker-style sections, so they're excluded from the plain balance list.
  const accountsByCategory = useMemo(
    () => buildAccountBreakdown(assetAccounts),
    [assetAccounts]
  );

  // Each holdings category shows as one slice valued by its section total
  // (tickers, plus cash for HSA).
  const accountDonutSlices = useMemo<DonutSlice[]>(
    () =>
      buildAccountDonutSlices(accountsByCategory, holdingsCategoryData, assetCategoryColors),
    [accountsByCategory, assetCategoryColors, holdingsCategoryData]
  );

  const toggleAccountCategory = useCallback((category: AssetAccountCategory) => {
    setCollapsedAccountCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }, []);

  // Trailing 6 months of income vs expense, oldest → newest, for the cash
  // flow panel. Recurring entries are counted in every month from their
  // start onward (mirrors how the Budget screen rolls them forward).
  const cashFlow = useMemo<CashFlowPoint[]>(
    () => buildTrailingCashFlow(entries, new Date()),
    [entries]
  );

  const hasCashFlow = cashFlow.some((m) => m.income > 0 || m.expense > 0);

  const openAddAssetModal = useCallback(() => {
    setEditingAsset(null);
    setAssetName("");
    setAssetBalance("");
    setAssetApy("");
    setAssetCategory("savings");
    setAssetIsEmergencyFund(false);
    setBrokerTickers([]);
    setShowAssetModal(true);
  }, []);

  /**
   * Open the modal pre-set to a new holdings-capable account (a broker for
   * Investment/Retirement, a provider for HSA). The category drives whether the
   * cash-balance field and/or ticker editor show.
   */
  const openAddHoldingsAccountModal = useCallback((category: AssetAccountCategory) => {
    setEditingAsset(null);
    setAssetName("");
    setAssetBalance("");
    setAssetApy("");
    setAssetCategory(category);
    setAssetIsEmergencyFund(false);
    setBrokerTickers([]);
    setShowAssetModal(true);
  }, []);

  const openEditAssetModal = useCallback(
    (account: AssetAccount) => {
      setEditingAsset(account);
      setAssetName(account.name);
      setAssetBalance(String(account.balance));
      setAssetApy(account.apy !== undefined ? String(account.apy) : "");
      setAssetCategory(account.category);
      setAssetIsEmergencyFund(account.isEmergencyFund === true);
      // Preload this broker's tickers for inline editing (Investment only).
      setBrokerTickers(
        holdings
          .filter((h) => h.accountId === account.id)
          .map((h) => {
            const kind = holdingKind(h);
            const isFund = kind !== "ticker";
            return {
              key: h.id,
              id: h.id,
              kind: isFund ? "fund" : "ticker",
              // A proxy fund keeps its proxy ticker in `symbol`; a manual fund
              // has none. A plain ticker uses `symbol` as usual.
              symbol: kind === "manual" ? "" : h.symbol,
              isCrypto: kind === "ticker" && isCryptoPair(h.symbol),
              savedSymbol: kind === "ticker" ? h.symbol : undefined,
              shares: kind === "ticker" ? String(h.shares) : "",
              costBasis: h.costBasis != null ? String(h.costBasis) : "",
              name: h.name ?? "",
              // Show the last entered (anchor/manual) value; re-saving re-anchors.
              value:
                kind === "proxy"
                  ? String(h.anchorValue ?? "")
                  : kind === "manual"
                    ? String(h.manualValue ?? "")
                    : "",
            } satisfies TickerDraft;
          })
      );
      setShowAssetModal(true);
    },
    [holdings]
  );

  const closeAssetModal = useCallback(() => {
    setShowAssetModal(false);
    setEditingAsset(null);
    setAssetName("");
    setAssetBalance("");
    setAssetCategory("savings");
    setAssetIsEmergencyFund(false);
    setBrokerTickers([]);
    setAssetSubmitAttempted(false);
    setAssetSaveFailed(false);
  }, []);

  const addTickerRow = useCallback(() => {
    // Adding a ticker is the off-device step (the symbol gets sent to the quote
    // proxy). Gate the first one behind the disclosure.
    if (!holdingsSettings.enabled && !holdingsSettings.disclosureAcknowledged) {
      setShowHoldingsDisclosure(true);
      return;
    }
    setBrokerTickers((prev) => [
      ...prev,
      { key: generateUUID(), kind: "ticker", isCrypto: false, symbol: "", shares: "", costBasis: "", name: "", value: "" },
    ]);
  }, [holdingsSettings.disclosureAcknowledged, holdingsSettings.enabled]);

  /**
   * Add a "fund" row for a 401k holding with no public ticker (e.g. a Spartan
   * 500 CIT). Same off-device disclosure gate as a ticker, since attaching a
   * proxy symbol sends that symbol to the quote proxy.
   */
  const addFundRow = useCallback(() => {
    if (!holdingsSettings.enabled && !holdingsSettings.disclosureAcknowledged) {
      setShowHoldingsDisclosure(true);
      return;
    }
    setBrokerTickers((prev) => [
      ...prev,
      { key: generateUUID(), kind: "fund", symbol: "", shares: "", costBasis: "", name: "", value: "" },
    ]);
  }, [holdingsSettings.disclosureAcknowledged, holdingsSettings.enabled]);

  const updateTickerRow = useCallback(
    (
      key: string,
      field: "symbol" | "shares" | "costBasis" | "name" | "value",
      value: string,
    ) => {
      setBrokerTickers((prev) =>
        prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
      );
    },
    []
  );

  /**
   * Switch a row between Stock/ETF and Crypto. Going back to Stock/ETF drops
   * the "/USD" half, since a pair always counts as crypto.
   */
  const setTickerRowCrypto = useCallback((key: string, isCrypto: boolean) => {
    setBrokerTickers((prev) =>
      prev.map((row) =>
        row.key === key
          ? { ...row, isCrypto, symbol: isCrypto ? row.symbol : row.symbol.split("/")[0] }
          : row
      )
    );
  }, []);

  const removeTickerRow = useCallback((key: string) => {
    setBrokerTickers((prev) => prev.filter((row) => row.key !== key));
  }, []);

  /**
   * Persist the account, and for an Investment (broker) account reconcile its
   * holdings against the edited ticker rows: update kept rows, create new ones,
   * and tombstone any the user removed. Never fetches prices - that stays
   * manual so adding several tickers doesn't burn the daily window.
   */
  const assetValidation = useMemo(
    () =>
      validateAccountEditor({
        name: assetName,
        balance: assetBalance,
        apy: assetApy,
        isPureHoldings: categoryIsPureHoldings(assetCategory),
        hasHoldings: categorySupportsHoldings(assetCategory),
        rows: brokerTickers,
      }),
    [assetApy, assetBalance, assetCategory, assetName, brokerTickers]
  );

  const saveAsset = useCallback(async () => {
    if (assetSaving) return;
    // Validate the WHOLE form before the first write. Save used to return
    // without a word on a bad name/balance, and a holding row that didn't
    // parse was dropped - which tombstoned the holding if it already
    // existed. Now nothing is written until every field is good, and the
    // sheet says which ones aren't (utils/accountEditorValidation).
    if (!assetValidation.valid) {
      setAssetSubmitAttempted(true);
      setAssetSaveFailed(false);
      triggerHaptic("error");
      return;
    }
    setAssetSaving(true);
    setAssetSaveFailed(false);
    try {
      const name = assetName.trim();
      const blankRowKeys = new Set(assetValidation.blankRowKeys);

      const isPureHoldings = categoryIsPureHoldings(assetCategory);
      const hasHoldings = categorySupportsHoldings(assetCategory);
      const parsedBalance = parseMoneyInput(assetBalance) ?? NaN;
      // Pure-holdings accounts (Investment/Retirement) have no cash-balance field;
      // new ones start at 0, but preserve any existing balance (e.g. a legacy 401k
      // tracked as a plain balance) rather than silently zeroing it. HSA edits its
      // cash balance directly.
      const balance = isPureHoldings
        ? editingAsset?.balance ?? 0
        : parsedBalance;

      const now = new Date().toISOString();
      const accountId = editingAsset ? editingAsset.id : generateUUID();

      // The emergency-fund designation only exists on savings accounts;
      // `undefined` (not `false`) clears it so re-categorized accounts don't
      // carry a stale flag through sync/export.
      const isEmergencyFund =
        assetCategory === "savings" && assetIsEmergencyFund ? true : undefined;
      // APY only makes sense where there's a cash balance; `undefined` clears
      // it (a blank field or a pure-holdings account), never `0`.
      const apy = isPureHoldings ? undefined : parseApyInput(assetApy);

      // Storage-level upsert (never `saveAssetAccounts(stateArray)`): a
      // partner sync landing while this tab is mounted adds accounts this
      // screen's state doesn't know about, and persisting the snapshot over
      // them hard-deleted those accounts with no tombstone.
      const nextAccounts: AssetAccount[] = editingAsset
        ? await updateAssetAccount(editingAsset.id, {
            name,
            balance,
            category: assetCategory,
            isEmergencyFund,
            apy,
          })
        : await addAssetAccount({
            id: accountId,
            name,
            balance,
            category: assetCategory,
            isEmergencyFund,
            apy,
            createdAt: now,
            updatedAt: now,
          });
      setAssetAccounts(nextAccounts);

      if (hasHoldings) {
        const parseCost = (raw: string): number | undefined => {
          const t = raw.trim();
          const n = parseMoneyInput(t) ?? NaN;
          return Number.isFinite(n) && n >= 0 ? n : undefined;
        };

        // Resolve each editor row into the holding shape for its kind. Only
        // never-filled new rows are skipped; validation above has already
        // refused the save for any other row that doesn't parse, so the null
        // returns below are unreachable belts-and-braces. A "fund" row becomes a
        // proxy-tracked holding when it carries a valid proxy ticker, else a
        // manual fixed-value holding.
        type ResolvedRow = {
          id?: string;
          kind: "ticker" | "proxy" | "manual";
          symbol: string;
          shares: number;
          costBasis?: number;
          name?: string;
          value: number;
        };

        const rows: ResolvedRow[] = brokerTickers
          .filter((row) => !blankRowKeys.has(row.key))
          .map((row): ResolvedRow | null => {
            const costBasis = parseCost(row.costBasis);
            if (row.kind === "fund") {
              const fundName = row.name.trim();
              const value = parseMoneyInput(row.value) ?? NaN;
              if (!fundName || !Number.isFinite(value) || value < 0) return null;
              const proxy = normalizeSymbol(row.symbol);
              const hasProxy = proxy !== "" && isValidSymbol(proxy);
              return {
                id: row.id,
                kind: hasProxy ? "proxy" : "manual",
                symbol: hasProxy ? proxy : "",
                shares: 0,
                costBasis,
                name: fundName,
                value,
              };
            }
            const symbol = resolveRowSymbol(row);
            const shares = parseMoneyInput(row.shares) ?? NaN;
            if (symbol === null || !Number.isFinite(shares) || shares <= 0) {
              return null;
            }
            return { id: row.id, kind: "ticker", symbol, shares, costBasis, value: 0 };
          })
          .filter((r): r is ResolvedRow => r !== null);

        // Build the mutable holding fields for a resolved row. For a proxy row we
        // capture the proxy's current price as the anchor, but only re-anchor
        // when the value or proxy actually changed - an incidental save must not
        // reset accrued drift.
        type HoldingFields = {
          symbol: string;
          shares: number;
          name?: string;
          costBasis?: number;
          manualValue?: number;
          anchorValue?: number;
          anchorPrice?: number;
        };
        const fieldsFor = (r: ResolvedRow, existing?: Holding): HoldingFields => {
          if (r.kind === "manual") {
            return {
              symbol: "",
              shares: 0,
              name: r.name,
              costBasis: r.costBasis,
              manualValue: r.value,
              anchorValue: undefined,
              anchorPrice: undefined,
            };
          }
          if (r.kind === "proxy") {
            const unchanged =
              existing != null &&
              holdingKind(existing) === "proxy" &&
              normalizeSymbol(existing.symbol) === r.symbol &&
              existing.anchorValue === r.value;
            let anchorPrice = existing && unchanged ? existing.anchorPrice : undefined;
            if (!unchanged) {
              const px = quotes[r.symbol]?.price;
              anchorPrice =
                typeof px === "number" && Number.isFinite(px) && px > 0 ? px : undefined;
            }
            return {
              symbol: r.symbol,
              shares: 0,
              name: r.name,
              costBasis: r.costBasis,
              manualValue: undefined,
              anchorValue: r.value,
              anchorPrice,
            };
          }
          return {
            symbol: r.symbol,
            shares: r.shares,
            name: undefined,
            costBasis: r.costBasis,
            manualValue: undefined,
            anchorValue: undefined,
            anchorPrice: undefined,
          };
        };

        const keptIds = new Set(
          rows.map((r) => r.id).filter((id): id is string => !!id)
        );

        // Tombstone holdings removed from this broker (soft-delete so the
        // deletion propagates on the next sync).
        for (const h of holdings) {
          if (h.accountId === accountId && !keptIds.has(h.id)) {
            await deleteHoldingRecord(h.id);
          }
        }

        // Update kept rows; drop removed from the live array (tombstones above
        // are merged back by saveHoldings); leave other brokers untouched.
        const updated = holdings
          .map((h) => {
            if (h.accountId !== accountId) return h;
            const row = rows.find((r) => r.id === h.id);
            return row ? { ...h, ...fieldsFor(row, h), updatedAt: now } : h;
          })
          .filter((h) => !(h.accountId === accountId && !keptIds.has(h.id)));

        const created: Holding[] = rows
          .filter((r) => !r.id)
          .map((r): Holding => ({
            id: generateUUID(),
            accountId,
            createdAt: now,
            updatedAt: now,
            ...fieldsFor(r),
          }));

        const nextLive = [...updated, ...created];
        setHoldings(nextLive);
        await saveHoldings(nextLive);
      }

      await refreshNetWorthSnapshots();
      closeAssetModal();
      await loadHoldingsState();
      void refreshAchievements();
    } catch (error) {
      // A storage write rejected. Keep the sheet open with everything the
      // user typed and say so - closing (or doing nothing) would look like
      // a successful save.
      if (__DEV__) console.error("Failed to save account:", error);
      setAssetSaveFailed(true);
      triggerHaptic("error");
    } finally {
      setAssetSaving(false);
    }
  }, [
    assetSaving,
    assetValidation,
    assetApy,
    assetBalance,
    assetCategory,
    assetIsEmergencyFund,
    assetName,
    brokerTickers,
    closeAssetModal,
    editingAsset,
    holdings,
    loadHoldingsState,
    quotes,
    refreshAchievements,
    refreshNetWorthSnapshots,
  ]);

  /**
   * Inverse of deleteAsset: un-tombstones the account and exactly the holdings
   * that delete removed, then reloads everything derived from them. Shared by
   * the Undo snackbar and by the rollback after a half-finished delete.
   */
  const restoreDeletedAsset = useCallback(
    async (accountId: string, holdingIds: string[]) => {
      const restoredAccounts = await restoreAssetAccount(accountId);
      for (const id of holdingIds) await restoreHolding(id);
      setAssetAccounts(restoredAccounts);
      if (holdingIds.length > 0) await loadHoldingsState();
      await refreshNetWorthSnapshots();
    },
    [loadHoldingsState, refreshNetWorthSnapshots]
  );

  const deleteAsset = useCallback(
    async (account: AssetAccount) => {
      const removedHoldingIds: string[] = [];
      let accountRemoved = false;
      try {
        // Soft-delete so the partner's next sync removes this account locally.
        const nextAccounts = await deleteAssetAccount(account.id);
        accountRemoved = true;
        // Deleting a holdings account also tombstones its holdings - they have
        // no home without it. Track each one so Undo restores exactly these.
        if (categorySupportsHoldings(account.category)) {
          for (const h of holdings) {
            if (h.accountId !== account.id) continue;
            await deleteHoldingRecord(h.id);
            removedHoldingIds.push(h.id);
          }
        }
        setAssetAccounts(nextAccounts);
        if (categorySupportsHoldings(account.category)) await loadHoldingsState();
        await refreshNetWorthSnapshots();
      } catch (error) {
        if (__DEV__) console.error("Failed to delete account:", error);
        // A storage error can land between the account and its holdings.
        // Put back whatever was removed (best effort) so the account isn't
        // left half-deleted, then say so - the editor stays open for a retry.
        if (accountRemoved) {
          try {
            await restoreDeletedAsset(account.id, removedHoldingIds);
          } catch (rollbackError) {
            if (__DEV__) console.error("Failed to roll back account delete:", rollbackError);
          }
        }
        showConfirm(
          t("bridge.screen.assetModal.deleteFailed.title"),
          t("bridge.screen.assetModal.deleteFailed.message")
        );
        return;
      }

      closeAssetModal();
      triggerHaptic("warning");
      void refreshAchievements();
      pushUndo({
        message: t("bridge.screen.assetModal.undoDeleted", { name: account.name }),
        onUndo: async () => {
          try {
            await restoreDeletedAsset(account.id, removedHoldingIds);
            void refreshAchievements();
          } catch (error) {
            if (__DEV__) console.error("Failed to restore account:", error);
            showConfirm(
              t("bridge.screen.assetModal.restoreFailed.title"),
              t("bridge.screen.assetModal.restoreFailed.message")
            );
          }
        },
      });
    },
    [
      closeAssetModal,
      holdings,
      loadHoldingsState,
      pushUndo,
      refreshAchievements,
      refreshNetWorthSnapshots,
      restoreDeletedAsset,
      t,
    ]
  );

  /**
   * Deleting an account cascades to its holdings and propagates to a paired
   * partner - so it deliberately goes through a destructive confirm that
   * spells out both before anything is removed. The Undo snackbar afterwards
   * is a short safety net, not a replacement for this confirm.
   */
  const confirmDeleteAsset = useCallback(
    (account: AssetAccount) => {
      const holdingCount = categorySupportsHoldings(account.category)
        ? holdings.filter((h) => h.accountId === account.id).length
        : 0;
      const parts = [
        t("bridge.screen.assetModal.deleteConfirm.message", { name: account.name }),
        holdingCount > 0
          ? t("bridge.screen.assetModal.deleteConfirm.holdingsNote", { count: holdingCount })
          : null,
        t("bridge.screen.assetModal.deleteConfirm.syncNote"),
      ].filter(Boolean);
      showConfirm(t("bridge.screen.assetModal.deleteConfirm.title"), parts.join("\n\n"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () => {
            void deleteAsset(account);
          },
        },
      ]);
    },
    [deleteAsset, holdings, t]
  );

  const toggleBrokerExpand = useCallback((accountId: string) => {
    setExpandedBrokers((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }, []);

  /**
   * The only path that reaches out to the quote proxy. The UI still greys the
   * button until the daily window opens or a ticker has no price yet, but an explicit tap forces the
   * attempt (`force: true`) so a stale UI/storage disagreement can never eat
   * the tap - the Worker's per-device throttle remains the cost gate. Every
   * non-success outcome is surfaced via `priceRefreshNotice`; a silent
   * failure here once looked identical to a dead button.
   */
  const refreshPricesManually = useCallback(async () => {
    if (isRefreshingPrices || !holdingsSettings.enabled) return;
    setIsRefreshingPrices(true);
    setPriceRefreshNotice(null);
    try {
      const result = await refreshQuotes({ force: true });
      setQuotes(result.cache.quotes);
      setQuotesLastFetchedAt(result.cache.lastFetchedAt);
      setHoldings(await getHoldings());
      if (result.outcome === "unavailable") {
        setPriceRefreshNotice(t("bridge.screen.prices.notices.unavailable"));
      } else if (result.outcome === "rate-limited") {
        setPriceRefreshNotice(t("bridge.screen.prices.notices.rateLimited"));
      } else if (result.outcome === "top-up-refused") {
        setPriceRefreshNotice(t("bridge.screen.prices.notices.newLater"));
      } else if (result.unpriced && result.unpriced.length > 0) {
        setPriceRefreshNotice(
          t("bridge.screen.prices.notices.unpriced", { symbols: result.unpriced.join(", ") })
        );
      } else if (result.outcome === "partial") {
        // The price service fetches a limited batch per minute; the rest are
        // warming up server-side. The button stays enabled for the follow-up.
        const count = result.pending?.length ?? 0;
        setPriceRefreshNotice(
          count > 0
            ? t("bridge.screen.prices.notices.partial", { count })
            : t("bridge.screen.prices.notices.partialUnknown")
        );
      }
    } catch {
      setPriceRefreshNotice(t("bridge.screen.prices.notices.unavailable"));
    } finally {
      setIsRefreshingPrices(false);
    }
  }, [holdingsSettings.enabled, isRefreshingPrices, t]);

  const enableHoldings = useCallback(async () => {
    const settings = await setHoldingsEnabled(true);
    setHoldingsSettings(settings);
    setShowHoldingsDisclosure(false);
    // If a holdings account modal is open, drop in a blank ticker row so the
    // user can keep going right where they left off.
    if (showAssetModal && categorySupportsHoldings(assetCategory)) {
      setBrokerTickers((prev) => [
        ...prev,
        { key: generateUUID(), kind: "ticker", isCrypto: false, symbol: "", shares: "", costBasis: "", name: "", value: "" },
      ]);
    }
    await loadHoldingsState();
  }, [assetCategory, loadHoldingsState, showAssetModal]);

  /**
   * Entry point for the "partner shared holdings" nudge: enable straight away
   * if the off-device disclosure was already accepted, otherwise show it first.
   */
  const promptEnableHoldings = useCallback(() => {
    if (holdingsSettings.disclosureAcknowledged) {
      void enableHoldings();
    } else {
      setShowHoldingsDisclosure(true);
    }
  }, [enableHoldings, holdingsSettings.disclosureAcknowledged]);

  /**
   * Purchase-plan mutations (contribute/delete) land in savings-goal
   * storage inside PurchasePlanList; mirror the fresh array into state and
   * refresh the same derived surfaces the EF contribution touches.
   */
  const handlePlanGoalsChanged = useCallback(
    (goals: SavingsGoal[]) => {
      setSavingsGoals(goals);
      void refreshNetWorthSnapshots();
      void refreshAchievements();
    },
    [refreshAchievements, refreshNetWorthSnapshots]
  );

  const handleEfContribution = useCallback(async () => {
    // Linked mode: the fund's value comes from the designated accounts, so a
    // manual goal contribution would be invisible (and double-counted later
    // if the accounts are ever un-designated). The dialog hides the amount
    // field in that mode; this guard keeps the invariant even if it regresses.
    if (efSource.linked) return;
    const amount = parseMoneyInput(efContribAmount, { allowNegative: true });
    if (!amount) {
      setEfContribInvalid(true);
      return;
    }
    const change = planEmergencyFundChange(savingsGoals, markedSavings, amount, fundTarget);
    if (!change) return;
    if (change.goals) {
      setSavingsGoals(change.goals);
      await saveSavingsGoals(change.goals);
    }
    if (change.entryAmount !== 0) {
      const now = new Date();
      const updatedEntries = await addBudgetEntry({
        id: generateUUID(),
        type: "expense",
        category: "Savings",
        amount: change.entryAmount,
        forEmergencyFund: true,
        description: t("bridge.screen.efModal.entryWithdrawn"),
        date: buildEntryDateISO(localYearMonth(now), now.getDate()),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      });
      setEntries(updatedEntries);
    }
    await refreshNetWorthSnapshots();
    setShowEfContribModal(false);
    setEfContribAmount("");
    void refreshAchievements();
  }, [efContribAmount, efSource.linked, fundTarget, refreshAchievements, refreshNetWorthSnapshots, savingsGoals, markedSavings, t]);

  /** The notice is one-time: gone for good once dismissed or acted on. */
  const handleSettleEfNotice = useCallback(async () => {
    setShowEfSavingsNotice(false);
    try {
      await settleEmergencyFundNotice();
    } catch (error) {
      // Not saved: it comes back on the next load, which is harmless.
      if (__DEV__) console.error("Failed to settle the savings notice:", error);
    }
  }, []);

  /** Count Savings entries from before the switch existed, once confirmed. */
  const handleCountPastSavings = useCallback(() => {
    showConfirm(
      t("bridge.screen.efModal.countPastTitle"),
      t("bridge.screen.efModal.countPastMessage", { amount: formatCurrency(undecidedSavings) }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("bridge.screen.efModal.countPastConfirm"),
          onPress: () => {
            void (async () => {
              try {
                setEntries(await countUndecidedSavingsTowardEmergencyFund());
              } catch (error) {
                // Nothing was marked: the offer stays up for another try.
                if (__DEV__) console.error("Failed to count past savings:", error);
                return;
              }
              void handleSettleEfNotice();
              void refreshAchievements();
            })();
          },
        },
      ]
    );
  }, [formatCurrency, handleSettleEfNotice, refreshAchievements, t, undecidedSavings]);

  /** The target lives on a Build Your Ark step (Keel, then Deck): open it there. */
  const handleEditEfTarget = useCallback(() => {
    setShowEfContribModal(false);
    presentAfterDismiss(() => navigation.navigate("DebtTracker", { openFundTarget: true }));
  }, [navigation, presentAfterDismiss]);

  /** "Later" on the keep-alive banner: mute that card for this month. */
  const handleKeepAliveDismiss = useCallback(async (debt: Debt) => {
    // Banner callbacks are fire-and-forget; a storage failure here must not
    // become an unhandled rejection. The banner simply stays up.
    try {
      await dismissCardKeepAliveForMonth(debt.id);
      setKeepAliveDismissals(await getCardKeepAliveDismissals());
    } catch (error) {
      if (__DEV__) console.error("Failed to mute keep-alive banner:", error);
    }
  }, []);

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
          {t("bridge.screen.header.title")}
        </Text>
        <Text style={[styles.screenSubtitle, wide && desktopHeader.text]}>
          {t("bridge.screen.header.subtitle")}
        </Text>
        <TouchableOpacity
          style={styles.customizeLink}
          onPress={() => setShowCustomize(true)}
          hitSlop={{ top: 8, bottom: 12, left: 16, right: 16 }}
          accessibilityRole="button"
        >
          <Text style={[styles.accountsAddBtn, { color: colors.accent }]}>
            {t("bridge.screen.customize.open")}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Card keep-alive warning also surfaces here (the initial tab) so an
          approaching inactivity deadline can't hide behind an unvisited
          Debts tab. Tapping it lands on DebtTracker, where the card lives. */}
      <CardKeepAliveBanner
        debts={debts}
        dismissals={keepAliveDismissals}
        onOpen={() => navigation.navigate("DebtTracker", { openKeepAlive: true })}
        onDismiss={handleKeepAliveDismiss}
        style={{ marginBottom: tokens.gap }}
      />

      {/* A bank connection that needs a fresh login or keeps failing would
          otherwise only show on Profile. Generic copy, no names/amounts. */}
      <ConnectionsAttentionBanner
        onOpen={() => navigation.navigate("Profile", { openSection: "connections" })}
        style={{ marginBottom: tokens.gap }}
      />

      {/* One-time, after the update that stopped counting unmarked Savings. */}
      {showEfSavingsNotice && undecidedSavings > 0 && !efSource.linked ? (
        <EmergencyFundSavingsBanner
          amount={formatCurrency(undecidedSavings)}
          onCount={handleCountPastSavings}
          onDismiss={() => void handleSettleEfNotice()}
          style={{ marginBottom: tokens.gap }}
        />
      ) : null}

      {/* The budget's pulse on the home tab: month-to-date spend, days since
          the last entry, the last three entries, and Add. Hands off to the
          Budget tab's own modals via its route params. */}
      {/* Desktop: the charts take the main column, this month and the
          account lists the side one. One column, in this order, on phones. */}
      <DesktopSplit>
      {hiddenCards && !hiddenCards.includes("thisMonth") ? (
        <DesktopSide>
          <TrackingStripCard
            entries={entries}
            onAdd={() => navigation.navigate("Budget", { quickAdd: {} })}
            onOpenEntry={(entryId) => navigation.navigate("Budget", { searchEntryId: entryId })}
            onOpenBudget={() => navigation.navigate("Budget")}
            style={{ marginBottom: tokens.gap }}
          />
        </DesktopSide>
      ) : null}

      {ark && milestonePlan ? (
        <DesktopSide>
          <ArkProgressCard
            ark={ark}
            untouched={isArkUntouched(milestonePlan, emergencyFundAmount, preference.currencyCode)}
            onOpen={() => navigation.navigate("DebtTracker", { openArk: true })}
            style={{ marginBottom: tokens.gap }}
          />
        </DesktopSide>
      ) : null}

      <View ref={anchorBridgeHistory} collapsable={false}>
        <NetWorthHistoryCard
          snapshots={netWorthSnapshots}
          netWorth={netWorthTotals.netWorth}
          totalAssets={netWorthTotals.totalAssets}
          totalDebt={netWorthTotals.totalDebt}
          holdings={holdings}
          priceHistory={quotePriceHistory}
          holdingValueOpts={holdingValueOpts}
          formatCurrency={formatCurrency}
          formatCompactCurrency={formatCompactCurrency}
          colors={colors}
        />
      </View>

      <NetWorthProjectionCard
        entries={entries}
        debts={debts}
        snapshots={netWorthSnapshots}
        totalAssets={netWorthTotals.totalAssets}
        netWorth={netWorthTotals.netWorth}
        formatCurrency={formatCurrency}
        formatCompactCurrency={formatCompactCurrency}
      />

      {hasCashFlow ? (
        <CashFlowChart
          data={cashFlow}
          colors={colors}
          formatCompactCurrency={formatCompactCurrency}
        />
      ) : null}

      <DesktopSide>
      <View ref={anchorBridgeAccounts} collapsable={false} style={styles.accountsCard}>
        <View style={styles.topHairline} />
        <View style={styles.accountsHeaderRow}>
          <Text style={styles.accountsTitle}>{t("bridge.screen.accounts.title")}</Text>
          <TouchableOpacity onPress={openAddAssetModal}>
            <Text style={[styles.accountsAddBtn, { color: colors.accent }]}>{t("bridge.screen.accounts.add")}</Text>
          </TouchableOpacity>
        </View>

        {assetAccounts.length === 0 && !emergencyFundGoal ? (
          <Text style={styles.accountsEmpty}>{t("bridge.screen.accounts.empty")}</Text>
        ) : (
          <>
            {accountDonutSlices.length > 0 ? (
              <View style={styles.accountsSummaryRow}>
                <DonutChart data={accountDonutSlices} size={120} strokeWidth={20} />
                <View style={styles.accountsSummaryText}>
                  <Text style={[styles.accountsSummaryLabel, { color: colors.textDim }]}>
                    {t("bridge.screen.accounts.total")}
                  </Text>
                  <Text style={[styles.accountsSummaryValue, { color: colors.success }]}>
                    {formatCurrency(trackedAccountsTotal)}
                  </Text>
                  <Text style={[styles.accountsSummaryMeta, { color: colors.textMuted }]}>
                    {t("bridge.screen.accounts.across", { count: assetAccounts.length })}
                    {/* A linked EF is already inside the account balances -
                        only a goal-tracked EF is an extra line item. */}
                    {emergencyFundGoal && !efSource.linked ? t("bridge.screen.accounts.plusEmergencyFund") : ""}
                  </Text>
                </View>
              </View>
            ) : null}

            {assetAccounts.length > 0 ? (
              <View style={styles.changePeriodRow}>
                <Text style={[styles.changePeriodLabel, { color: colors.textMuted }]}>
                  {t("bridge.screen.accounts.changeLabel")}
                </Text>
                <View style={styles.changePeriodChips}>
                  {ACCOUNT_CHANGE_PERIODS.map((option) => {
                    const isSelected = changePeriod === option.key;
                    return (
                      <TouchableOpacity
                        key={option.key}
                        style={[
                          styles.changePeriodChip,
                          {
                            borderColor: isSelected ? colors.accent : colors.cardBorder,
                            backgroundColor: isSelected ? `${colors.accent}20` : colors.bg,
                          },
                        ]}
                        onPress={() => setChangePeriod(option.key)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={t("bridge.screen.accounts.changeChipA11y", {
                          period: t(`bridge.screen.accounts.periods.${option.key}`),
                        })}
                      >
                        <Text
                          style={[
                            styles.changePeriodChipText,
                            { color: isSelected ? colors.accent : colors.textDim },
                          ]}
                        >
                          {t(`bridge.screen.accounts.periods.${option.key}`)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}
            {assetAccounts.length > 0 && !hasAnyChangeData ? (
              <Text style={[styles.changeTrackingHint, { color: colors.textMuted }]}>
                {t("bridge.screen.accounts.trackingHint")}
              </Text>
            ) : null}

            {emergencyFundGoal ? (
              <TouchableOpacity
                style={styles.accountRow}
                onPress={() => {
                  setEfContribAmount("");
                  setEfContribInvalid(false);
                  setShowEfContribModal(true);
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.accountIcon, { backgroundColor: colors.tealDim }]}>
                  <Text style={styles.accountIconGlyph}>🛡️</Text>
                </View>
                <View style={styles.accountRowLeft}>
                  <Text style={styles.accountName} numberOfLines={1}>{t("bridge.screen.accounts.emergencyFund")}</Text>
                  <Text style={styles.accountCategory}>
                    {efSource.linked
                      ? `${t("bridge.screen.accounts.efFromAccounts", { count: efSource.accounts.length })}${
                          emergencyFundGoal.targetAmount > 0
                            ? ` • ${formatCurrency(emergencyFundGoal.currentAmount)} / ${formatCurrency(emergencyFundGoal.targetAmount)}`
                            : ""
                        }`
                      : emergencyFundGoal.targetAmount > 0
                        ? `${formatCurrency(emergencyFundGoal.currentAmount)} / ${formatCurrency(emergencyFundGoal.targetAmount)}`
                        : t("bridge.screen.accounts.savingsGoal")}
                  </Text>
                </View>
                <Text style={[styles.accountBalance, { color: colors.teal }]}>
                  {formatCurrency(emergencyFundGoal.currentAmount)}
                </Text>
              </TouchableOpacity>
            ) : null}

            {accountsByCategory.map((group) => {
              const isCollapsed = collapsedAccountCategories.has(group.category);
              const categoryColor = assetCategoryColors[group.category];
              return (
                <View key={group.category}>
                  <TouchableOpacity
                    style={styles.accountCategoryHeader}
                    onPress={() => toggleAccountCategory(group.category)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.categoryDot, { backgroundColor: categoryColor }]} />
                    <Text style={[styles.accountCategoryChevron, { color: colors.textDim }]}>
                      {isCollapsed ? "▶" : "▼"}
                    </Text>
                    <Text style={[styles.accountCategoryHeaderText, { color: colors.text }]}>
                      {iconForCategory(group.category)} {t(`bridge.screen.accounts.categories.${group.category}`)}
                    </Text>
                    <View style={styles.accountRowRight}>
                      <Text style={[styles.accountCategoryHeaderTotal, { color: colors.success }]}>
                        {formatCurrency(group.total)}
                      </Text>
                      {renderChange(
                        combineChanges(
                          group.accounts.map((a) => accountChanges.get(a.id) ?? null)
                        )
                      )}
                    </View>
                  </TouchableOpacity>

                  {!isCollapsed
                    ? group.accounts.map((account) => (
                        <TouchableOpacity
                          key={account.id}
                          style={[styles.accountRow, styles.accountRowNested]}
                          onPress={() => openEditAssetModal(account)}
                          activeOpacity={0.7}
                        >
                          <View style={styles.accountRowLeft}>
                            <Text style={styles.accountName} numberOfLines={1}>
                              {account.isEmergencyFund ? "🛡️ " : ""}
                              {account.name}
                            </Text>
                            {account.apy !== undefined && account.apy > 0 ? (
                              <Text style={styles.accountCategory} numberOfLines={2}>
                                {describeApy(account.balance, account.apy, formatCurrency)}
                                {account.category === "savings"
                                  ? (() => {
                                      const gap = describeApyGap(
                                        account.balance,
                                        account.apy,
                                        formatCurrency
                                      );
                                      return gap ? `\n${gap}` : "";
                                    })()
                                  : ""}
                              </Text>
                            ) : null}
                          </View>
                          <View style={styles.accountRowRight}>
                            <Text style={[styles.accountBalance, { color: colors.success }]}>
                              {formatCurrency(account.balance)}
                            </Text>
                            {renderChange(accountChanges.get(account.id) ?? null)}
                          </View>
                        </TouchableOpacity>
                      ))
                    : null}
                </View>
              );
            })}

            {!holdingsSettings.enabled && syncedHoldingsCount > 0 ? (
              <TouchableOpacity
                style={styles.holdingsNudge}
                onPress={promptEnableHoldings}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={t("bridge.screen.holdingsNudge.a11y")}
              >
                <Text style={[styles.holdingsNudgeTitle, { color: colors.text }]}>
                  {t("bridge.screen.holdingsNudge.title")}
                </Text>
                <Text style={[styles.holdingsNudgeText, { color: colors.textDim }]}>
                  {t("bridge.screen.holdingsNudge.body", { count: syncedHoldingsCount })}
                </Text>
                <Text style={[styles.holdingsNudgeCta, { color: colors.accent }]}>
                  {t("bridge.screen.holdingsNudge.cta")}
                </Text>
              </TouchableOpacity>
            ) : null}

            {holdingsCategoryData.map((section) => {
              if (section.accounts.length === 0) return null;
              const isCollapsed = collapsedAccountCategories.has(section.category);
              const sectionColor = assetCategoryColors[section.category];
              const addLabel =
                section.category === "hsa"
                  ? t("bridge.screen.accounts.addHsaAccount")
                  : t("bridge.screen.accounts.addBroker");
              return (
                <View key={section.category}>
                  <TouchableOpacity
                    style={styles.accountCategoryHeader}
                    onPress={() => toggleAccountCategory(section.category)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.categoryDot, { backgroundColor: sectionColor }]} />
                    <Text style={[styles.accountCategoryChevron, { color: colors.textDim }]}>
                      {isCollapsed ? "▶" : "▼"}
                    </Text>
                    <Text style={[styles.accountCategoryHeaderText, { color: colors.text }]}>
                      {iconForCategory(section.category)} {t(`bridge.screen.accounts.categories.${section.category}`)}
                    </Text>
                    <View style={styles.accountRowRight}>
                      <Text style={[styles.accountCategoryHeaderTotal, { color: colors.success }]}>
                        {formatCurrency(section.total)}
                      </Text>
                      {renderChange(
                        combineChanges(
                          section.accounts.map((a) => accountChanges.get(a.id) ?? null)
                        )
                      )}
                    </View>
                  </TouchableOpacity>

                  {!isCollapsed ? (
                    <>
                      {section.accounts.map((broker) => {
                        const brokerH = holdings.filter((h) => h.accountId === broker.id);
                        const positionsValue = accountHoldingsValue(broker.id, holdings, quotes, holdingValueOpts);
                        const brokerTotal = positionsValue + broker.balance;
                        const isOpen = expandedBrokers.has(broker.id);
                        // HSA always shows a Cash line; pure-holdings accounts show
                        // one only if they carry a legacy balance, so the total is
                        // never an unexplained number.
                        const showCashRow = section.hasCash || broker.balance > 0;
                        return (
                          <View key={broker.id}>
                            <View style={[styles.accountRow, styles.accountRowNested]}>
                              <TouchableOpacity
                                style={styles.brokerRowMain}
                                onPress={() => toggleBrokerExpand(broker.id)}
                                activeOpacity={0.7}
                              >
                                <Text style={[styles.accountCategoryChevron, { color: colors.textMuted }]}>
                                  {isOpen ? "▼" : "▶"}
                                </Text>
                                <Text style={styles.accountName} numberOfLines={1}>{broker.name}</Text>
                              </TouchableOpacity>
                              <View style={styles.accountRowRight}>
                                <Text style={[styles.accountBalance, { color: colors.success }]}>
                                  {formatCurrency(brokerTotal)}
                                </Text>
                                {renderChange(accountChanges.get(broker.id) ?? null)}
                              </View>
                              <TouchableOpacity
                                onPress={() => openEditAssetModal(broker)}
                                accessibilityRole="button"
                                accessibilityLabel={t("bridge.screen.accounts.editA11y", { name: broker.name })}
                              >
                                <Text style={[styles.brokerEditBtn, { color: colors.accent }]}>{t("bridge.screen.accounts.edit")}</Text>
                              </TouchableOpacity>
                            </View>

                            {isOpen ? (
                              <>
                                {/* HSA shows its uninvested cash; pure-holdings
                                    accounts show a Cash line only for legacy balances. */}
                                {showCashRow ? (
                                  <View style={[styles.accountRow, styles.brokerHoldingRow]}>
                                    <View style={styles.accountRowLeft}>
                                      <Text style={styles.accountName} numberOfLines={1}>{t("bridge.screen.accounts.cash")}</Text>
                                    </View>
                                    <Text style={[styles.accountBalance, { color: colors.success }]}>
                                      {formatCurrency(broker.balance)}
                                    </Text>
                                  </View>
                                ) : null}
                                {brokerH.length === 0
                                  ? showCashRow
                                    ? null
                                    : (
                                      <Text style={[styles.accountCategory, styles.brokerHoldingRow]}>
                                        {t("bridge.screen.accounts.noHoldings")}
                                      </Text>
                                    )
                                  : brokerH.map((h) => {
                                      const symbol = normalizeSymbol(h.symbol);
                                      const kind = holdingKind(h);
                                      const value = holdingMarketValue(h, quotes, holdingValueOpts);
                                      const gainLoss = holdingGainLoss(h, quotes, holdingValueOpts);
                                      // Ticker rows need a live quote to show a value; manual/proxy
                                      // funds always have one (entered or anchored).
                                      const hasValue = kind === "ticker" ? !!quotes[symbol] : true;
                                      const label =
                                        kind === "ticker" ? symbol : h.name || symbol || t("bridge.screen.accounts.fund");
                                      const subtitle =
                                        kind === "ticker"
                                          ? isCryptoPair(symbol)
                                            ? t("bridge.screen.accounts.units", { count: h.shares })
                                            : t("bridge.screen.accounts.shares", { count: h.shares })
                                          : kind === "proxy"
                                            ? t("bridge.screen.accounts.tracks", { symbol })
                                            : t("bridge.screen.accounts.manualValue");
                                      return (
                                        <TouchableOpacity
                                          key={h.id}
                                          style={[styles.accountRow, styles.brokerHoldingRow]}
                                          onPress={() => openEditAssetModal(broker)}
                                          activeOpacity={0.7}
                                        >
                                          <View style={styles.accountRowLeft}>
                                            <Text style={styles.accountName} numberOfLines={1}>{label}</Text>
                                            <Text style={styles.accountCategory} numberOfLines={1}>
                                              {subtitle}
                                              {gainLoss != null
                                                ? ` · ${gainLoss >= 0 ? "+" : "-"}${formatCurrency(Math.abs(gainLoss))}`
                                                : ""}
                                            </Text>
                                          </View>
                                          <Text style={[styles.accountBalance, { color: hasValue ? colors.success : colors.textMuted }]}>
                                            {hasValue ? formatCurrency(value) : "--"}
                                          </Text>
                                        </TouchableOpacity>
                                      );
                                    })}
                              </>
                            ) : null}
                          </View>
                        );
                      })}

                      <TouchableOpacity
                        style={[styles.accountRow, styles.accountRowNested]}
                        onPress={() => openAddHoldingsAccountModal(section.category)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.accountsAddBtn, { color: colors.accent }]}>{addLabel}</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </View>
              );
            })}

            {/* One global price-refresh row covering every holdings category. */}
            {holdingsSettings.enabled && holdings.length > 0 && hasFetchableSymbols ? (
              <>
                <View style={styles.priceUpdateRow}>
                  <Text style={[styles.holdingsAsOf, { color: colors.textMuted }]}>
                    {quotesAsOf
                      ? t("bridge.screen.prices.asOf", {
                          date: new Date(quotesAsOf).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
                        })
                      : t("bridge.screen.prices.notFetched")}
                  </Text>
                  <TouchableOpacity
                    onPress={refreshPricesManually}
                    disabled={!canUpdatePrices || isRefreshingPrices}
                    accessibilityRole="button"
                    accessibilityLabel={
                      priceRefreshDue || !hasUnpricedSymbols
                        ? t("bridge.screen.prices.updateA11y")
                        : t("bridge.screen.prices.updateNew")
                    }
                  >
                    <Text
                      style={[
                        styles.accountsAddBtn,
                        { color: canUpdatePrices && !isRefreshingPrices ? colors.accent : colors.textMuted },
                      ]}
                    >
                      {isRefreshingPrices
                        ? t("bridge.screen.prices.updating")
                        : priceRefreshDue
                          ? t("bridge.screen.prices.update")
                          : hasUnpricedSymbols
                            ? t("bridge.screen.prices.updateNew")
                            : nextRefreshLabel}
                    </Text>
                  </TouchableOpacity>
                </View>
                {priceRefreshNotice ? (
                  <Text style={[styles.holdingsAsOf, styles.priceRefreshNotice, { color: colors.warning }]}>
                    {priceRefreshNotice}
                  </Text>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </View>
      </DesktopSide>

      {/* ── Purchase Plans (sinking funds) ──
          Always rendered so plans have a constant tracking home on the
          initial tab; the Charts tool is the planning wizard, this card is
          where progress lives day to day. */}
      <DesktopSide>
      <View style={styles.accountsCard}>
        <View style={styles.topHairline} />
        <View style={styles.accountsHeaderRow}>
          <Text style={styles.accountsTitle}>{t("bridge.screen.plans.title")}</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("Utilities")}
            accessibilityRole="button"
            accessibilityLabel={t("bridge.screen.plans.planA11y")}
          >
            <Text style={[styles.accountsAddBtn, { color: colors.accent }]}>{t("bridge.screen.plans.add")}</Text>
          </TouchableOpacity>
        </View>
        {filterPurchasePlans(savingsGoals).length > 0 ? (
          <Text style={styles.accountsEmpty}>{t("bridge.screen.plans.hint")}</Text>
        ) : null}
        <PurchasePlanList
          savingsGoals={savingsGoals}
          onGoalsChanged={handlePlanGoalsChanged}
          cashFlow={planCashFlow}
          debts={debts}
          emptyText={t("bridge.screen.plans.empty")}
          collapsibleDetails
        />
      </View>
      </DesktopSide>

      <DesktopSide>
      <TouchableOpacity
        style={styles.shipsLogCard}
        onPress={() => setShowAchievements(true)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={t("bridge.screen.shipsLog.a11y")}
      >
        <View style={styles.shipsLogPreview}>
          {ACHIEVEMENT_DEFS.slice(0, 4).map((def) => (
            <View key={def.id} style={styles.shipsLogMedal}>
              <Medal
                tier={def.tier}
                glyph={def.glyph}
                locked={achievementUnlocked[def.id] === undefined}
                size={44}
              />
            </View>
          ))}
        </View>
        <View style={styles.shipsLogTextBlock}>
          <Text style={styles.shipsLogTitle}>{t("bridge.screen.shipsLog.title")}</Text>
          <Text style={styles.shipsLogSubtitle}>
            {t("bridge.screen.shipsLog.earned", {
              count: Object.keys(achievementUnlocked).length,
              total: totalAchievements,
            })}
          </Text>
        </View>
        <Text style={[styles.shipsLogChevron, { color: colors.accent }]}>›</Text>
      </TouchableOpacity>
      </DesktopSide>
      </DesktopSplit>
    </View>
  );

  /** Error line under an account field / holding row, once Save was refused. */
  const assetFieldError = (field: AccountFieldIssue) =>
    assetSubmitAttempted && assetValidation.fieldIssues.includes(field) ? (
      <Text style={styles.modalErrorText}>{t(ACCOUNT_FIELD_ERROR_KEYS[field])}</Text>
    ) : null;
  const assetRowError = (rowKey: string) => {
    const issues = assetSubmitAttempted ? assetValidation.rowIssues[rowKey] : undefined;
    return issues ? (
      <Text style={styles.modalErrorText}>
        {issues.map((issue) => t(ACCOUNT_ROW_ERROR_KEYS[issue])).join(" ")}
      </Text>
    ) : null;
  };

  return (
    <View
      style={[
        styles.screen,
        showAmbientBackground && styles.screenTransparent,
      ]}
    >
      {loadError ? (
        <LoadErrorBanner
          topInset={insets.top}
          onRetry={() => setReloadTick((tick) => tick + 1)}
        />
      ) : null}
      {isLoaded ? (
        <FlatList
          ref={listRef}
          data={[]}
          renderItem={() => null}
          ListHeaderComponent={listHeader}
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: pagePadding },
            { paddingBottom: TAB_BAR_BASE_HEIGHT + insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        />
      ) : null}

      <Modal
        visible={showAssetModal}
        transparent
        animationType="fade"
        onRequestClose={closeAssetModal}
      >
        <KeyboardAwareModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingAsset ? t("bridge.screen.assetModal.editTitle") : t("bridge.screen.assetModal.addTitle")}
            </Text>
            <Text style={styles.modalSub}>
              {assetCategory === "hsa"
                ? t("bridge.screen.assetModal.subHsa")
                : categoryIsPureHoldings(assetCategory)
                  ? t("bridge.screen.assetModal.subHoldings")
                  : t("bridge.screen.assetModal.subBalance")}
            </Text>

            <TextInput
              style={styles.modalInput}
              placeholder={
                categoryIsPureHoldings(assetCategory)
                  ? t("bridge.screen.assetModal.namePlaceholderBroker")
                  : assetCategory === "hsa"
                    ? t("bridge.screen.assetModal.namePlaceholderHsa")
                    : t("bridge.screen.assetModal.namePlaceholder")
              }
              placeholderTextColor={colors.textMuted}
              value={assetName}
              onChangeText={setAssetName}
            />
            {assetFieldError("name")}

            {!categoryIsPureHoldings(assetCategory) ? (
              <>
                <TextInput
                  style={styles.modalInput}
                  placeholder={
                    assetCategory === "hsa"
                      ? t("bridge.screen.assetModal.balancePlaceholderHsa")
                      : t("bridge.screen.assetModal.balancePlaceholder")
                  }
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={assetBalance}
                  onChangeText={setAssetBalance}
                />
                {assetFieldError("balance")}
                <TextInput
                  style={styles.modalInput}
                  placeholder={t("bridge.screen.assetModal.apyPlaceholder")}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={assetApy}
                  onChangeText={setAssetApy}
                  accessibilityLabel={t("bridge.screen.assetModal.apyA11y")}
                />
                {assetFieldError("apy")}
              </>
            ) : null}

            <View style={styles.assetCategoryRow}>
              {ASSET_ACCOUNT_CATEGORIES.map((category) => {
                const isSelected = assetCategory === category;
                return (
                  <TouchableOpacity
                    key={category}
                    style={[
                      styles.assetCategoryChip,
                      {
                        borderColor: isSelected ? colors.accent : colors.cardBorder,
                        backgroundColor: isSelected ? `${colors.accent}20` : colors.bg,
                      },
                    ]}
                    onPress={() => setAssetCategory(category)}
                  >
                    <Text
                      style={[
                        styles.assetCategoryChipText,
                        { color: isSelected ? colors.accent : colors.textDim },
                      ]}
                    >
                      {t(`bridge.screen.accounts.categories.${category}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {assetCategory === "savings" ? (
              <TouchableOpacity
                style={styles.efToggleRow}
                onPress={() => setAssetIsEmergencyFund((prev) => !prev)}
                activeOpacity={0.7}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: assetIsEmergencyFund }}
                accessibilityLabel={t("bridge.screen.assetModal.efToggleA11y")}
              >
                <View
                  style={[
                    styles.efToggle,
                    assetIsEmergencyFund && {
                      backgroundColor: colors.accent,
                      borderColor: colors.accent,
                    },
                  ]}
                >
                  {assetIsEmergencyFund ? (
                    <Text style={styles.efToggleCheck}>✓</Text>
                  ) : null}
                </View>
                <View style={styles.efToggleTextWrap}>
                  <Text style={styles.efToggleLabel}>{t("bridge.screen.assetModal.efToggleLabel")}</Text>
                  <Text style={styles.efToggleHint}>{t("bridge.screen.assetModal.efToggleHint")}</Text>
                </View>
              </TouchableOpacity>
            ) : null}

            {categorySupportsHoldings(assetCategory) ? (
              <View style={styles.tickerEditor}>
                <Text style={styles.modalHint}>{t("bridge.screen.assetModal.tickerHint")}</Text>
                <ScrollView
                  style={styles.tickerList}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {brokerTickers.map((row) => {
                    if (row.kind === "fund") {
                      const proxy = normalizeSymbol(row.symbol);
                      const tracksIndex = proxy !== "" && isValidSymbol(proxy);
                      return (
                        <View key={row.key} style={styles.tickerFundRow}>
                          <View style={styles.tickerFundTopRow}>
                            <TextInput
                              style={[styles.modalInput, styles.tickerFundNameInput]}
                              placeholder={t("bridge.screen.assetModal.fundNamePlaceholder")}
                              placeholderTextColor={colors.textMuted}
                              autoCapitalize="words"
                              value={row.name}
                              onChangeText={(t) => updateTickerRow(row.key, "name", t)}
                            />
                            <TouchableOpacity
                              onPress={() => removeTickerRow(row.key)}
                              accessibilityRole="button"
                              accessibilityLabel={t("bridge.screen.assetModal.removeFund")}
                            >
                              <Text style={[styles.tickerRemove, { color: colors.danger }]}>✕</Text>
                            </TouchableOpacity>
                          </View>
                          <View style={styles.tickerFundBottomRow}>
                            <TextInput
                              style={[styles.modalInput, styles.tickerFundProxyInput]}
                              placeholder={t("bridge.screen.assetModal.proxyPlaceholder")}
                              placeholderTextColor={colors.textMuted}
                              autoCapitalize="characters"
                              autoCorrect={false}
                              value={row.symbol}
                              onChangeText={(t) => updateTickerRow(row.key, "symbol", t)}
                            />
                            <TextInput
                              style={[styles.modalInput, styles.tickerFundValueInput]}
                              placeholder={t("bridge.screen.assetModal.valuePlaceholder")}
                              placeholderTextColor={colors.textMuted}
                              keyboardType="decimal-pad"
                              value={row.value}
                              onChangeText={(t) => updateTickerRow(row.key, "value", t)}
                            />
                          </View>
                          <Text style={styles.tickerFundHint}>
                            {tracksIndex
                              ? t("bridge.screen.assetModal.fundHintProxy", { symbol: proxy })
                              : t("bridge.screen.assetModal.fundHintManual")}
                          </Text>
                          {assetRowError(row.key)}
                        </View>
                      );
                    }
                    const crypto = isCryptoRow(row);
                    const pair = crypto ? resolveRowSymbol(row) : null;
                    return (
                      <View key={row.key}>
                        <View style={styles.assetCategoryRow} accessibilityRole="radiogroup">
                          {[false, true].map((option) => {
                            const isSelected = crypto === option;
                            return (
                              <TouchableOpacity
                                key={option ? "crypto" : "stock"}
                                style={[
                                  styles.assetCategoryChip,
                                  {
                                    borderColor: isSelected ? colors.accent : colors.cardBorder,
                                    backgroundColor: isSelected ? `${colors.accent}20` : colors.bg,
                                  },
                                ]}
                                onPress={() => setTickerRowCrypto(row.key, option)}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: isSelected }}
                              >
                                <Text
                                  style={[
                                    styles.assetCategoryChipText,
                                    { color: isSelected ? colors.accent : colors.textDim },
                                  ]}
                                >
                                  {option
                                    ? t("bridge.screen.assetModal.typeCrypto")
                                    : t("bridge.screen.assetModal.typeStock")}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        <View style={styles.tickerRow}>
                          <TextInput
                            style={[styles.modalInput, styles.tickerSymbolInput]}
                            placeholder={
                              crypto
                                ? t("bridge.screen.assetModal.cryptoPlaceholder")
                                : t("bridge.screen.assetModal.tickerPlaceholder")
                            }
                            placeholderTextColor={colors.textMuted}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            value={row.symbol}
                            onChangeText={(t) => updateTickerRow(row.key, "symbol", t)}
                          />
                          <TextInput
                            style={[styles.modalInput, styles.tickerNumInput]}
                            placeholder={
                              crypto
                                ? t("bridge.screen.assetModal.unitsPlaceholder")
                                : t("bridge.screen.assetModal.sharesPlaceholder")
                            }
                            placeholderTextColor={colors.textMuted}
                            keyboardType="decimal-pad"
                            value={row.shares}
                            onChangeText={(t) => updateTickerRow(row.key, "shares", t)}
                          />
                          <TextInput
                            style={[styles.modalInput, styles.tickerNumInput]}
                            placeholder={t("bridge.screen.assetModal.costPlaceholder")}
                            placeholderTextColor={colors.textMuted}
                            keyboardType="decimal-pad"
                            value={row.costBasis}
                            onChangeText={(t) => updateTickerRow(row.key, "costBasis", t)}
                          />
                          <TouchableOpacity
                            onPress={() => removeTickerRow(row.key)}
                            accessibilityRole="button"
                            accessibilityLabel={t("bridge.screen.assetModal.removeTicker")}
                          >
                            <Text style={[styles.tickerRemove, { color: colors.danger }]}>✕</Text>
                          </TouchableOpacity>
                        </View>
                        {pair ? (
                          <Text style={styles.tickerFundHint}>
                            {t("bridge.screen.assetModal.cryptoHint", { symbol: pair })}
                          </Text>
                        ) : null}
                        {assetRowError(row.key)}
                      </View>
                    );
                  })}
                </ScrollView>
                <View style={styles.tickerAddRow}>
                  <TouchableOpacity onPress={addTickerRow} style={styles.tickerAddBtn}>
                    <Text style={[styles.accountsAddBtn, { color: colors.accent }]}>{t("bridge.screen.assetModal.addTicker")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={addFundRow} style={styles.tickerAddBtn}>
                    <Text style={[styles.accountsAddBtn, { color: colors.accent }]}>{t("bridge.screen.assetModal.addFund")}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {assetSaveFailed ? (
              <Text style={styles.modalErrorText} accessibilityRole="alert">
                {t("bridge.screen.assetModal.errors.saveFailed")}
              </Text>
            ) : assetSubmitAttempted && !assetValidation.valid ? (
              <Text style={styles.modalErrorText} accessibilityRole="alert">
                {t("bridge.screen.assetModal.errors.summary")}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={closeAssetModal}>
                <Text style={styles.modalCancelText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, assetSaving && styles.modalSaveBtnBusy]}
                onPress={() => void saveAsset()}
                disabled={assetSaving}
              >
                <Text style={styles.modalSaveText}>{t("common.save")}</Text>
              </TouchableOpacity>
            </View>
            {/* Delete deliberately sits apart from Cancel/Save as a quiet text
                link, so it can't be hit by a mis-aimed tap on either. */}
            {editingAsset ? (
              <TouchableOpacity
                style={styles.modalDeleteLink}
                onPress={() => confirmDeleteAsset(editingAsset)}
                accessibilityRole="button"
              >
                <Text style={styles.modalDeleteLinkText}>
                  {t("bridge.screen.assetModal.deleteLink")}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </KeyboardAwareModalOverlay>
        <ConfirmHost />
      </Modal>

      <Modal
        visible={showEfContribModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowEfContribModal(false)}
      >
        <KeyboardAwareModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("bridge.screen.efModal.title")}</Text>
            <Text style={styles.modalSub}>
              {t("bridge.screen.efModal.currentBalance", {
                amount: formatCurrency(emergencyFundGoal?.currentAmount ?? 0),
              })}
              {emergencyFundGoal?.targetAmount
                ? ` / ${formatCurrency(emergencyFundGoal.targetAmount)}`
                : ""}
            </Text>

            {/* Linked mode: the value comes from the designated savings
                accounts (edit those instead), so there is nothing to enter -
                only where it comes from and the link to the target. */}
            {efSource.linked ? (
              <Text style={styles.modalHint}>
                {t("debts.screen.milestones.trackedLinked", {
                  count: efSource.accounts.length,
                  amount: formatCurrency(efSource.linkedAmount),
                })}
              </Text>
            ) : (
              <>
                <TextInput
                  style={styles.modalInput}
                  placeholder={t("bridge.screen.efModal.amountPlaceholder")}
                  placeholderTextColor={colors.textMuted}
                  // iOS "numeric" has no minus key, and withdrawals need one.
                  keyboardType="numbers-and-punctuation"
                  value={efContribAmount}
                  onChangeText={(text) => {
                    setEfContribAmount(text);
                    setEfContribInvalid(false);
                  }}
                />

                {efContribInvalid ? (
                  <Text style={styles.modalErrorText} accessibilityRole="alert">
                    {t("bridge.screen.efModal.invalidAmount")}
                  </Text>
                ) : null}

                <Text style={styles.modalHint}>{t("bridge.screen.efModal.hint")}</Text>

                {undecidedSavings > 0 ? (
                  <TouchableOpacity
                    style={styles.efEditTarget}
                    onPress={handleCountPastSavings}
                    accessibilityRole="button"
                  >
                    <Text style={styles.efEditTargetText}>
                      {t("bridge.screen.efModal.countPast", {
                        amount: formatCurrency(undecidedSavings),
                      })}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}

            <TouchableOpacity
              style={styles.efEditTarget}
              onPress={handleEditEfTarget}
              accessibilityRole="button"
            >
              <Text style={styles.efEditTargetText}>{t("bridge.screen.efModal.editTarget")}</Text>
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowEfContribModal(false)}
              >
                <Text style={styles.modalCancelText}>
                  {efSource.linked ? t("common.close") : t("common.cancel")}
                </Text>
              </TouchableOpacity>
              {efSource.linked ? null : (
                <TouchableOpacity style={styles.modalSaveBtn} onPress={handleEfContribution}>
                  <Text style={styles.modalSaveText}>{t("common.save")}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAwareModalOverlay>
        <ConfirmHost />
      </Modal>

      <Modal
        visible={showHoldingsDisclosure}
        transparent
        animationType="fade"
        onRequestClose={() => setShowHoldingsDisclosure(false)}
      >
        <KeyboardAwareModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{holdingsDisclosureTitle()}</Text>
            <Text style={styles.modalSub}>{holdingsDisclosureIntro()}</Text>

            {holdingsDisclosurePoints().map((point) => (
              <Text key={point} style={styles.disclosureItem}>
                • {point}
              </Text>
            ))}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowHoldingsDisclosure(false)}
              >
                <Text style={styles.modalCancelText}>{t("bridge.screen.disclosure.notNow")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveBtn} onPress={enableHoldings}>
                <Text style={styles.modalSaveText}>{t("bridge.screen.disclosure.enable")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAwareModalOverlay>
        <ConfirmHost />
      </Modal>

      <BridgeCustomizeModal
        visible={showCustomize}
        hiddenCards={hiddenCards ?? []}
        onSetHidden={(id, hidden) => void handleSetCardHidden(id, hidden)}
        onClose={() => setShowCustomize(false)}
      />

      <AchievementsScreen
        visible={showAchievements}
        onClose={() => {
          setShowAchievements(false);
          void refreshAchievements();
        }}
      />
      {coachmark}
    </View>
  );
};

const makeStyles = (colors: ThemeColors, tokens: DensityTokens) => {
  const scale = (n: number) => Math.round(n * tokens.fontScale);
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    screenTransparent: {
      backgroundColor: "transparent",
    },
    listContent: {
      paddingHorizontal: tokens.pad,
    },
    // With the LoadErrorBanner above the list, the banner has already cleared
    // the status bar, so the fixed top padding would stack on it as a blank
    // band. A negative margin (not a smaller paddingTop) pulls the whole
    // section up, so the absolutely positioned header icons move with it.
    titleSectionBelowBanner: { marginTop: -(56 - tokens.gap) },
    titleSection: {
      paddingTop: 56,
      paddingBottom: tokens.gap,
      alignItems: "center",
    },
    appLabel: {
      fontSize: scale(10),
      fontWeight: "600",
      color: colors.textDim,
      letterSpacing: 3,
      marginBottom: 3,
      textTransform: "uppercase",
      textAlign: "center",
    },
    screenTitle: {
      fontSize: scale(28),
      fontWeight: "800",
      color: colors.text,
      marginBottom: 4,
      letterSpacing: -0.5,
      textAlign: "center",
    },
    screenSubtitle: {
      fontSize: scale(13),
      color: colors.textMuted,
      textAlign: "center",
    },
    customizeLink: {
      marginTop: 8,
    },
    topHairline: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 1,
      backgroundColor: colors.accent,
      opacity: 0.18,
    },
    accountIcon: {
      width: 34,
      height: 34,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
    },
    accountIconGlyph: {
      fontSize: scale(15),
    },
    accountsCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      marginBottom: tokens.gap,
      overflow: "hidden",
    },
    accountsHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: tokens.gapSm + 4,
    },
    accountsTitle: {
      fontSize: scale(18),
      fontWeight: "700",
      color: colors.text,
    },
    accountsAddBtn: {
      fontSize: scale(14),
      fontWeight: "700",
    },
    accountsEmpty: {
      fontSize: scale(13),
      color: colors.textDim,
      textAlign: "center",
      paddingVertical: tokens.padSm - 4,
    },
    accountRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: tokens.padSm,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    accountRowLeft: {
      flex: 1,
    },
    accountName: {
      fontSize: scale(14),
      fontWeight: "600",
      color: colors.text,
    },
    accountCategory: {
      fontSize: scale(11),
      color: colors.textDim,
      marginTop: 1,
    },
    accountBalance: {
      fontSize: scale(14),
      fontWeight: "700",
      fontVariant: ["tabular-nums"] as any,
    },
    accountTotalRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: tokens.padSm - 2,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    accountTotalLabel: {
      fontSize: scale(13),
      fontWeight: "700",
      color: colors.textDim,
    },
    accountTotalValue: {
      fontSize: scale(15),
      fontWeight: "700",
      fontVariant: ["tabular-nums"] as any,
    },
    accountsSummaryRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      paddingVertical: tokens.padSm,
      marginBottom: tokens.gapSm,
    },
    accountsSummaryText: {
      flex: 1,
    },
    accountsSummaryLabel: {
      fontSize: scale(12),
      fontWeight: "600",
      letterSpacing: 0.5,
      textTransform: "uppercase",
    },
    accountsSummaryValue: {
      fontSize: scale(24),
      fontWeight: "800",
      marginTop: 2,
      fontVariant: ["tabular-nums"] as any,
    },
    accountsSummaryMeta: {
      fontSize: scale(11),
      marginTop: 4,
    },
    accountCategoryHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: tokens.padSm,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    // Right-aligned value + rise/drop stack used by category headers,
    // account rows, and broker rows.
    accountRowRight: {
      alignItems: "flex-end",
    },
    accountChangeText: {
      fontSize: scale(10),
      fontWeight: "600",
      fontVariant: ["tabular-nums"] as any,
      marginTop: 1,
    },
    changePeriodRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      marginBottom: tokens.gapSm,
    },
    changePeriodLabel: {
      fontSize: scale(11),
      fontWeight: "600",
    },
    changePeriodChips: {
      flexDirection: "row",
      gap: 8,
    },
    changePeriodChip: {
      borderWidth: 1,
      borderRadius: tokens.radiusPill,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    changePeriodChipText: {
      fontSize: scale(11),
      fontWeight: "700",
    },
    changeTrackingHint: {
      fontSize: scale(11),
      marginBottom: tokens.gapSm,
    },
    categoryDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    accountCategoryChevron: {
      fontSize: scale(11),
      width: 12,
    },
    accountCategoryHeaderText: {
      flex: 1,
      fontSize: scale(14),
      fontWeight: "700",
    },
    accountCategoryHeaderTotal: {
      fontSize: scale(14),
      fontWeight: "700",
      fontVariant: ["tabular-nums"] as any,
    },
    accountRowNested: {
      paddingLeft: 28,
      borderTopColor: "transparent",
    },
    // Broker (Investment account) row: chevron + name take the lead, total +
    // Edit sit on the right.
    brokerRowMain: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    brokerEditBtn: {
      fontSize: scale(13),
      fontWeight: "700",
      marginLeft: 12,
    },
    // Holdings nested one level under their broker row.
    brokerHoldingRow: {
      paddingLeft: 44,
      borderTopColor: "transparent",
    },
    priceUpdateRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: 28,
      paddingTop: tokens.gapSm,
    },
    priceRefreshNotice: {
      paddingLeft: 28,
      paddingTop: 2,
    },
    holdingsNudge: {
      borderWidth: 1,
      borderColor: `${colors.accent}40`,
      backgroundColor: `${colors.accent}10`,
      borderRadius: 12,
      padding: 14,
      marginTop: tokens.gapSm,
      gap: 4,
    },
    holdingsNudgeTitle: {
      fontSize: scale(14),
      fontWeight: "700",
    },
    holdingsNudgeText: {
      fontSize: scale(12),
      lineHeight: scale(17),
    },
    holdingsNudgeCta: {
      fontSize: scale(13),
      fontWeight: "700",
      marginTop: 2,
    },
    // Inline ticker editor inside the broker modal.
    tickerEditor: {
      marginTop: tokens.gapSm,
    },
    tickerList: {
      maxHeight: 220,
    },
    tickerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    tickerSymbolInput: {
      flex: 1.4,
      marginBottom: tokens.gapSm,
    },
    tickerNumInput: {
      flex: 1,
      marginBottom: tokens.gapSm,
    },
    tickerRemove: {
      fontSize: scale(16),
      fontWeight: "700",
      paddingHorizontal: 4,
    },
    tickerAddBtn: {
      paddingVertical: tokens.padSm,
    },
    tickerAddRow: {
      flexDirection: "row",
      gap: tokens.gap,
    },
    tickerFundRow: {
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
      paddingTop: tokens.gapSm,
      marginBottom: tokens.gapSm,
    },
    tickerFundTopRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    tickerFundBottomRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    tickerFundNameInput: {
      flex: 1,
      marginBottom: tokens.gapSm,
    },
    tickerFundProxyInput: {
      flex: 1.4,
      marginBottom: tokens.gapSm,
    },
    tickerFundValueInput: {
      flex: 1,
      marginBottom: tokens.gapSm,
    },
    tickerFundHint: {
      fontSize: scale(11),
      color: colors.textMuted,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: "center",
      paddingHorizontal: tokens.padLg,
    },
    modalCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
    },
    modalTitle: {
      fontSize: scale(18),
      fontWeight: "700",
      color: colors.text,
      marginBottom: 4,
    },
    modalSub: {
      fontSize: scale(14),
      color: colors.textDim,
      marginBottom: 12,
    },
    modalInput: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radiusSm + 2,
      paddingHorizontal: tokens.padSm + 2,
      paddingVertical: tokens.padSm,
      color: colors.text,
      fontSize: scale(15),
      marginBottom: 8,
    },
    modalHint: {
      fontSize: scale(12),
      color: colors.textMuted,
    },
    efEditTarget: {
      alignSelf: "flex-start",
      paddingVertical: 10,
    },
    efEditTargetText: {
      fontSize: scale(13),
      fontWeight: "600",
      color: colors.accent,
    },
    modalErrorText: {
      fontSize: scale(12),
      color: colors.danger,
      marginBottom: 8,
    },
    modalSaveBtnBusy: {
      opacity: 0.5,
    },
    modalActions: {
      flexDirection: "row",
      gap: tokens.gapSm + 4,
      marginTop: tokens.gap,
    },
    modalCancelBtn: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radiusSm + 2,
      paddingVertical: tokens.padSm,
      alignItems: "center",
    },
    modalCancelText: {
      color: colors.textDim,
      fontSize: scale(14),
      fontWeight: "600",
    },
    modalSaveBtn: {
      flex: 1,
      backgroundColor: colors.accent,
      borderRadius: tokens.radiusSm + 2,
      paddingVertical: tokens.padSm,
      alignItems: "center",
    },
    modalDeleteLink: {
      alignSelf: "center",
      marginTop: tokens.gap,
      paddingVertical: tokens.padSm,
      paddingHorizontal: tokens.pad,
    },
    modalDeleteLinkText: {
      color: colors.danger,
      fontSize: scale(13),
      fontWeight: "600",
    },
    modalSaveText: {
      color: colors.accentButtonText,
      fontSize: scale(14),
      fontWeight: "700",
    },
    assetCategoryRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: tokens.gapSm + 2,
      marginBottom: 8,
    },
    assetCategoryChip: {
      borderWidth: 1,
      borderRadius: tokens.radiusSm,
      paddingHorizontal: tokens.padSm - 2,
      paddingVertical: tokens.padSm - 5,
    },
    assetCategoryChipText: {
      fontSize: scale(12),
      fontWeight: "600",
    },
    efToggleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: tokens.gapSm + 2,
      marginBottom: 8,
    },
    efToggle: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
    },
    efToggleCheck: {
      color: colors.accentButtonText,
      fontSize: scale(13),
      fontWeight: "700",
    },
    efToggleTextWrap: {
      flex: 1,
    },
    efToggleLabel: {
      fontSize: scale(13),
      fontWeight: "600",
      color: colors.text,
    },
    efToggleHint: {
      fontSize: scale(11),
      color: colors.textMuted,
      lineHeight: scale(15),
    },
    holdingsAsOf: {
      fontSize: scale(11),
      marginBottom: 4,
    },
    disclosureItem: {
      fontSize: scale(13),
      color: colors.textDim,
      marginBottom: 8,
      lineHeight: scale(18),
    },
    shipsLogCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: tokens.radius,
      padding: tokens.pad,
      marginBottom: tokens.gap,
      gap: tokens.gapSm + 4,
    },
    shipsLogPreview: {
      flexDirection: "row",
    },
    shipsLogMedal: {
      marginRight: -10,
    },
    shipsLogTextBlock: {
      flex: 1,
      marginLeft: 14,
    },
    shipsLogTitle: {
      fontSize: scale(16),
      fontWeight: "700",
      color: colors.text,
    },
    shipsLogSubtitle: {
      fontSize: scale(12),
      color: colors.textDim,
      marginTop: 2,
    },
    shipsLogChevron: {
      fontSize: scale(28),
      fontWeight: "300",
      paddingHorizontal: 4,
    },
  });
};

export default BridgeScreen;
