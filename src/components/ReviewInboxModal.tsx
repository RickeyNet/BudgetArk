/**
 * BudgetArk - Review Inbox
 * File: src/components/ReviewInboxModal.tsx
 *
 * Where imported bank transactions wait for the user's decision. Grouped by
 * posted date, with heuristic sections ("Likely transfers", "Possibly already
 * in your budget") that offer a Skip-all shortcut. Each row expands into a
 * name field (rename the noisy bank text), a category picker, a business
 * picker (expenses and deposits, when businesses exist), an "Applies to bill" picker
 * that lists the month's recurring bills AND the Debt tracker's debts (a
 * card payment logged against its debt records a Payment there instead of
 * an expense - utils/inboxDebtPayments), and an "always do this" rule
 * checkbox - on Approve it creates an auto-approve rule (future imports
 * become entries without stopping here, and matching items still in the
 * inbox are approved on the spot); on Skip it creates an ignore rule so
 * the merchant (credit-card payments, debt payments) never imports again.
 * A bulk bar
 * approves everything that already has a rule-suggested category. The Rules
 * header button opens MerchantRulesModal, where saved rules can be changed
 * or deleted later. A "Recently skipped" row swaps the list for the rows
 * that left the inbox without becoming entries (Skip, an Always Skip rule,
 * a partner's decision, a sync match, a stale pending charge) with why and
 * a Restore button - so a sync that shrinks the inbox is never a mystery
 * (user report: "I clicked sync and lost items"). A "Recently approved"
 * row does the same for approvals (utils/inboxApprovedHistory): the bank
 * entries approved lately, each expanding into a short editor (name,
 * category, people, business) that updates the budget entry in place - so
 * a wrong pick is fixed here instead of in the Budget tab (user request).
 *
 * Approvals run through reviewInboxService (entry -> ledger -> inbox write
 * order); the host screen refreshes its entry list via `onChanged`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost, { showConfirm } from "./ConfirmHost";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import type {
  BudgetEntry,
  MerchantRule,
  SavingsGoal,
  Business,
  CategoryName,
  CustomCategory,
  Debt,
  ExternalAccountLink,
  PendingTransaction,
  Person,
  SkippedTransaction,
} from "../types";
import { describeError } from "../utils/errorMessage";
import TagPillPicker, { MultiTagPillPicker } from "./TagPillPicker";
import { businessTenants, depositAwaitsTenantPick } from "../utils/tenants";
import { entryPersonIds, formatPersonNames } from "../utils/entryPeople";
import { LENT_TO_MAX_LENGTH, lentToSuggestions } from "../utils/loans";
import { useTheme } from "../theme/ThemeProvider";
import { categoryLabel } from "../i18n/categoryLabel";
import type { ThemeColors } from "../theme/themes";
import { useCurrency } from "../currency/CurrencyProvider";
import { useConnections } from "../connections/ConnectionsProvider";
import CategoryPillPicker from "./CategoryPillPicker";
import MerchantRulesModal from "./MerchantRulesModal";
import SheetKeyboardAvoider from "./SheetKeyboardAvoider";
import {
  applyPendingPaymentToDebt,
  applyPendingTransferToPlan,
  applyRulesToInbox,
  approvePendingGroup,
  approvePendingTransaction,
  dismissAndIgnoreMerchant,
  dismissPendingTransactions,
  restoreSkippedTransaction,
} from "../services/connections/reviewInboxService";
import { SKIPPED_TTL_DAYS } from "../storage/reviewInboxStorage";
import { suggestRuleFromHistory } from "../services/connections/ruleNudges";
import { describeUnusualCharge, flagUnusualCharges } from "../utils/unusualCharges";
import { getLinks } from "../storage/externalAccountLinksStorage";
import {
  getCardBenefitsState,
  updateCardBenefitsState,
} from "../storage/cardBenefitsStorage";
import {
  EMPTY_CARD_BENEFITS_STATE,
  markInboxCredit,
  setCardAnniversaryMonth,
  toDateKey,
  unmarkInboxCredit,
  type CardBenefitsState,
} from "../utils/cardBenefits";
import { identityKeyFor } from "../services/connections/ingest";
import {
  displayMerchantName,
  matchMerchantRule,
} from "../services/connections/merchant";
import {
  classifyCardLine,
  creditTargets,
  inboxStatementCreditKey,
  recordedCreditLine,
  suggestedCategoryForCardLine,
  type CardLine,
} from "../utils/cardInboxLines";
import {
  STATEMENT_CONNECTION_ID,
  statementAccountLabelFrom,
} from "../utils/bankCsvImport";
import { getMerchantRules } from "../storage/merchantRulesStorage";
import { getSavingsGoals } from "../storage/savingsGoalStorage";
import { getDebts } from "../storage/debtStorage";
import { getAssetAccounts } from "../storage/assetAccountStorage";
import { getEmergencyFundSource } from "../utils/emergencyFund";
import {
  debtIdFromOption,
  debtOptionId,
  rankDebtCandidates,
} from "../utils/inboxDebtPayments";
import { remainingForPlan } from "../utils/purchasePlanner";
import { triggerHaptic } from "../utils/haptics";
import { generateUUID } from "../utils/uuid";
import { sanitizeTextInput } from "../utils/sanitize";
import { addBudgetEntry, updateBudgetEntry } from "../storage/budgetStorage";
import {
  APPROVED_HISTORY_DAYS,
  approvedEntryDraft,
  approvedEntryPatch,
  recentApprovedEntries,
  type ApprovedEntryEdit,
} from "../utils/inboxApprovedHistory";
import { buildEntryDateISO, lastDayOfYearMonth } from "../utils/entryDate";
import {
  detectRecurringBill,
  type RecurringBillSuggestion,
} from "../utils/recurringBillDetection";
import { useTipJar } from "../tipjar/TipJarProvider";
import { useValueChanged } from "../hooks/useValueChanged";
import type { TipNudgeCopy } from "../utils/tipJarNudge";
import TipJarNudgeCard from "./TipJarNudgeCard";
import {
  entryMonthKey,
  isBillCandidate,
  isLinkedSaving,
  rankBillCandidates,
} from "../utils/billFulfillment";
import {
  buildInboxSections,
  buildInboxSectionsByMerchant,
  groupDefaultCategory,
  type InboxSection,
} from "../utils/reviewInboxSections";
import { anchoredScrollOffset } from "../utils/inboxScrollAnchor";

interface ReviewInboxModalProps {
  visible: boolean;
  onClose: () => void;
  customCategories: CustomCategory[];
  /** Live businesses, for tagging expenses and deposits. Empty = picker hidden. */
  businesses: Business[];
  /** Live people, for assigning who spent it. Empty = picker hidden. */
  people: Person[];
  /**
   * Live budget entries, so an expense can be approved as the actual charge
   * for one of the month's recurring bills (utils/billFulfillment).
   */
  entries: BudgetEntry[];
  /** Called after approvals/dismissals so the Budget screen reloads entries. */
  onChanged: () => void | Promise<void>;
}

const DEFAULT_CATEGORY: CategoryName = "Other";

/**
 * measureInWindow never calls back for a view that is already gone; cap the
 * wait so an approve/skip can never hang on the measurement.
 */
const MEASURE_TIMEOUT_MS = 100;

/** Window y of a mounted view, or null when it can't be measured in time. */
const windowTopAsync = (view: View | null | undefined): Promise<number | null> =>
  new Promise((resolve) => {
    if (!view) {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);
    try {
      view.measureInWindow((_x, y) => {
        clearTimeout(timer);
        resolve(Number.isFinite(y) ? y : null);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });

/** "Sep 3" for the already-logged notice; falls back to the raw date text. */
const formatPaymentDay = (iso: string, locale: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString(locale, { month: "short", day: "numeric" });
};


const ReviewInboxModal: React.FC<ReviewInboxModalProps> = ({
  visible,
  onClose,
  customCategories,
  businesses,
  people,
  entries,
  onChanged,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { formatCurrency } = useCurrency();
  const {
    connections,
    pendingTransactions,
    skippedTransactions,
    isSyncing,
    refresh,
    syncNow,
  } = useConnections();

  // Keeping the user's place when a card leaves the list. Approve/Skip
  // remove the card (and its tall expanded editor), so the content shrinks
  // under the current scroll offset and the list used to jump - see
  // utils/inboxScrollAnchor. Before the action we measure where the card's
  // top sits in the viewport; once the shrunken list has rendered we scroll
  // so the next card takes that exact place.
  const listRef = useRef<SectionList<PendingTransaction, InboxSection>>(null);
  const cardRefs = useRef(new Map<string, View>());
  const scrollOffsetRef = useRef(0);
  /** Offset to apply after the next pendingTransactions render; null = none. */
  const pendingScrollOffsetRef = useRef<number | null>(null);

  const captureScrollAnchor = useCallback(async (itemId: string) => {
    const scrollHost = listRef.current?.getScrollResponder()?.getNativeScrollRef?.();
    const [cardTop, listTop] = await Promise.all([
      windowTopAsync(cardRefs.current.get(itemId)),
      windowTopAsync(scrollHost as View | null | undefined),
    ]);
    pendingScrollOffsetRef.current =
      cardTop == null || listTop == null
        ? null
        : anchoredScrollOffset(scrollOffsetRef.current, cardTop - listTop);
  }, []);

  useEffect(() => {
    const offset = pendingScrollOffsetRef.current;
    if (offset == null) return;
    pendingScrollOffsetRef.current = null;
    // scrollTo on the underlying ScrollView is offset-based, so it doesn't
    // depend on VirtualizedList's cell frames, which are stale right after
    // a removal.
    listRef.current?.getScrollResponder()?.scrollTo({ y: offset, animated: false });
  }, [pendingTransactions]);

  const [links, setLinks] = useState<ExternalAccountLink[]>([]);
  // Card insights state, to name fee / benefit-credit / interest rows.
  const [cardState, setCardState] = useState<CardBenefitsState>(
    EMPTY_CARD_BENEFITS_STATE
  );
  // The deposit row whose "which benefit is this?" chips are showing.
  const [creditPickFor, setCreditPickFor] = useState<string | null>(null);
  // The card picked in that step, when the row's account names none.
  const [creditPickCardId, setCreditPickCardId] = useState<string | null>(null);
  /** Live merchant rules, so the "make it a rule" nudge knows what's covered. */
  const [rules, setRules] = useState<MerchantRule[]>([]);
  /** Purchase plans (never the emergency fund) an outflow can be added to. */
  const [plans, setPlans] = useState<SavingsGoal[]>([]);
  /** Debt tracker debts an outflow can be logged as a payment on. */
  const [debts, setDebts] = useState<Debt[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftCategory, setDraftCategory] = useState<CategoryName>(DEFAULT_CATEGORY);
  const [draftName, setDraftName] = useState("");
  const [draftBusinessId, setDraftBusinessId] = useState<string | undefined>(
    undefined,
  );
  // Deposits only: which tenant of the picked business this rent is from.
  const [draftTenantId, setDraftTenantId] = useState<string | undefined>(
    undefined,
  );
  // Multi-select, like the entry form: a grocery run is the whole family's.
  const [draftPersonIds, setDraftPersonIds] = useState<string[]>([]);
  // Either a recurring bill's entry id or a debt pill ("debt:<id>", see
  // utils/inboxDebtPayments) - the two share one "Applies to bill" picker.
  const [draftRecurringId, setDraftRecurringId] = useState<string | undefined>(
    undefined,
  );
  /** "Lent to someone?" - free text, "" = not a loan (see BudgetEntry.lentTo). */
  const [draftLentTo, setDraftLentTo] = useState("");
  /** Deposit is money back on a purchase, not income (BudgetEntry.refund). */
  const [draftRefund, setDraftRefund] = useState(false);
  /** Savings: count it toward the emergency fund (BudgetEntry.forEmergencyFund). */
  const [draftFund, setDraftFund] = useState(false);
  /** The fund is tracked from accounts, so marking an entry would do nothing. */
  const [fundLinked, setFundLinked] = useState(false);
  const [rememberRule, setRememberRule] = useState(false);
  // "Applies to bill", "Add to a purchase plan" and "Lent to someone" fold
  // away by default so the editor stays short; the picked bill/debt or name
  // is still summarised on the collapsed header, so nothing a rule prefilled
  // is hidden silently.
  const [showBillSection, setShowBillSection] = useState(false);
  const [showPlanSection, setShowPlanSection] = useState(false);
  const [showLentSection, setShowLentSection] = useState(false);
  // "By vendor" grouping: fold every transaction from one merchant into a
  // single section so a big multi-month import is triaged vendor by vendor.
  const [groupByMerchant, setGroupByMerchant] = useState(false);
  // The merchant group whose inline "Categorize all" controls are open, and
  // the category / remember-rule the user picked for it.
  const [categorizeGroupKey, setCategorizeGroupKey] = useState<string | null>(null);
  const [groupCategory, setGroupCategory] = useState<CategoryName>(DEFAULT_CATEGORY);
  const [groupRemember, setGroupRemember] = useState(false);
  const lentToChips = useMemo(
    () => lentToSuggestions(entries).filter((name) => name !== draftLentTo),
    [entries, draftLentTo],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  /**
   * "Recently skipped" / "Recently approved" view in place of the list
   * (same sheet, no second Modal). null = the inbox itself.
   */
  const [historyView, setHistoryView] = useState<"skipped" | "approved" | null>(null);
  const showSkipped = historyView === "skipped";
  // Read once per mount: the window is 30 days wide, so a stamp that is
  // hours old only ever lets a few extra rows through.
  const [historyNow] = useState(() => new Date());
  const approvedEntries = useMemo(
    () => recentApprovedEntries(entries, historyNow),
    [entries, historyNow],
  );
  /** Approved entry whose inline editor is open, and its unsaved values. */
  const [editId, setEditId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ApprovedEntryEdit | null>(null);
  /** Approved entry id being saved. */
  const [savingEditId, setSavingEditId] = useState<string | null>(null);
  /** Skipped row id being restored. */
  const [restoringId, setRestoringId] = useState<string | null>(null);
  /** Last failed load/approve/skip, shown under the header until the next action. */
  const [actionError, setActionError] = useState<string | null>(null);
  /**
   * Neutral note under the header (e.g. a bank row matched to a payment
   * already on the debt, so nothing was logged twice). Cleared like
   * actionError, on the next action.
   */
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  /**
   * The occasional Tip Jar note after a charge is filed against a bill.
   * Rendered inline (this sheet stays open across approvals) and dropped
   * when the sheet closes - render-time reset, not an effect.
   */
  const [inboxNudge, setInboxNudge] = useState<TipNudgeCopy | null>(null);
  /** Pending id whose "make it a recurring bill" is being created. */
  const [creatingBillId, setCreatingBillId] = useState<string | null>(null);
  const { noteWin, openTipJar } = useTipJar();
  if (useValueChanged(visible) && !visible && inboxNudge) setInboxNudge(null);

  useEffect(() => {
    if (!visible) return;
    void refresh()
      .then(() => setActionError(null))
      .catch((error: unknown) =>
        setActionError(describeError(error, t("budget.inbox.errors.load"))),
      );
    // Account names are cosmetic here - a failed read just shows ids.
    void getLinks()
      .then(setLinks)
      .catch(() => setLinks([]));
    // Card-line labels are a convenience: a failed read just leaves rows
    // unlabelled.
    void getCardBenefitsState()
      .then(setCardState)
      .catch(() => setCardState(EMPTY_CARD_BENEFITS_STATE));
    // Both nudges degrade to "not shown" when their read fails.
    void getMerchantRules()
      .then(setRules)
      .catch(() => setRules([]));
    void getSavingsGoals()
      .then((goals) =>
        setPlans(goals.filter((goal) => goal.category !== "emergency_fund")),
      )
      .catch(() => setPlans([]));
    // A failed read keeps the emergency-fund switch available.
    void getAssetAccounts()
      .then((accounts) => setFundLinked(getEmergencyFundSource(accounts).linked))
      .catch(() => setFundLinked(false));
    // Debts are offered in the bill picker; a failed read just hides them.
    void getDebts()
      .then(setDebts)
      .catch(() => setDebts([]));
  }, [visible, refresh, t]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const link of links) {
      map.set(link.externalAccountId, link.externalName);
    }
    return map;
  }, [links]);

  const debtNameById = useMemo(
    () => new Map(debts.map((debt) => [debt.id, debt.name])),
    [debts],
  );

  const businessNameById = useMemo(
    () => new Map(businesses.map((b) => [b.id, b.name])),
    [businesses],
  );

  const personNameById = useMemo(
    () => new Map(people.map((p) => [p.id, p.name])),
    [people],
  );

  // Bills by their own label; an earner's recurring income by the earner's
  // name ("Maria"), falling back to its description when nobody is assigned.
  const billNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of entries) {
      if (!isBillCandidate(entry) && !isLinkedSaving(entry)) continue;
      const earner =
        entry.type === "income" && entry.personId
          ? personNameById.get(entry.personId)
          : undefined;
      map.set(
        entry.id,
        earner ?? (entry.description?.trim() || categoryLabel(t, entry.category)),
      );
    }
    return map;
  }, [entries, personNameById, t]);

  // Dated day sections, then the two heuristic "Skip all" sections. An
  // item flagged both duplicate- and transfer-likely appears only under
  // "Likely transfers" - see utils/reviewInboxSections.
  const sections = useMemo<InboxSection[]>(
    () =>
      groupByMerchant
        ? buildInboxSectionsByMerchant(pendingTransactions)
        : buildInboxSections(pendingTransactions),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t: the helper output is translated; recompute after a language switch
    [groupByMerchant, pendingTransactions, t]
  );

  // Warning lines for charges far above the merchant's usual, or large
  // first-ever ones (utils/unusualCharges). Flags only - never auto-skipped.
  const unusualById = useMemo(
    () => flagUnusualCharges(pendingTransactions, entries),
    [entries, pendingTransactions],
  );

  /** Inbox rows that are a card fee, benefit credit or interest charge. */
  /**
   * The id a benefit credit for this row is stored under: the bank
   * sync's own identity key, so a label here and the sync can never
   * count one transaction twice, or a statement-record id for a row
   * that came from a statement file.
   */
  const creditKeyFor = useCallback(
    (item: PendingTransaction): string | null => {
      if (item.connectionId === STATEMENT_CONNECTION_ID) {
        return inboxStatementCreditKey(item.providerTxId);
      }
      const provider = connections.find(
        (connection) => connection.id === item.connectionId
      )?.provider;
      return provider
        ? identityKeyFor(provider, item.externalAccountId, item.providerTxId)
        : null;
    },
    [connections]
  );

  const cardLineById = useMemo(() => {
    const map = new Map<string, CardLine>();
    for (const item of pendingTransactions) {
      const creditKey = item.amount > 0 ? creditKeyFor(item) : null;
      // A credit the user labelled by hand keeps its label even when the
      // row's account is not the card's own linked account.
      const line =
        (creditKey ? recordedCreditLine(cardState, creditKey) : null) ??
        classifyCardLine(item, { links, state: cardState });
      if (line) map.set(item.id, line);
    }
    return map;
  }, [pendingTransactions, links, cardState, creditKeyFor]);

  const monthLabel = useCallback(
    (month: number): string =>
      new Date(2026, month - 1, 1).toLocaleDateString(i18n.language, {
        month: "long",
      }),
    [i18n.language]
  );

  const suggestedReadyCount = useMemo(
    () =>
      pendingTransactions.filter(
        (item) =>
          item.suggestedCategory &&
          !item.transferLikely &&
          !item.duplicateLikely &&
          // Same filter as handleBulkApprove: rent waits for its tenant.
          !depositAwaitsTenantPick(item, businesses),
      ).length,
    [businesses, pendingTransactions],
  );

  const toggleExpand = useCallback((item: PendingTransaction) => {
    setCreditPickFor(null);
    setCreditPickCardId(null);
    setExpandedId((prev) => {
      if (prev === item.id) return null;
      const cardLine = cardLineById.get(item.id);
      // A merchant rule's category wins; otherwise a card fee or interest
      // row pre-fills the user's own category for it when they have one.
      setDraftCategory(
        item.suggestedCategory ??
          (cardLine
            ? suggestedCategoryForCardLine(
                cardLine.kind,
                customCategories.map((category) => category.name)
              )
            : undefined) ??
          DEFAULT_CATEGORY
      );
      setDraftName(item.suggestedName ?? displayMerchantName(item.description));
      // Either direction: a client's payment is the business's income.
      setDraftBusinessId(item.suggestedBusinessId);
      // The tenant an "Always" rule remembers for this payer, when the rule
      // is what suggested the business (checked again on approval).
      const tenantRule =
        item.suggestedType === "income" && item.merchant
          ? matchMerchantRule(item.merchant, rules)
          : undefined;
      setDraftTenantId(
        tenantRule?.businessId && tenantRule.businessId === item.suggestedBusinessId
          ? tenantRule.tenantId
          : undefined,
      );
      setDraftPersonIds(
        item.suggestedType === "expense"
          ? entryPersonIds({
              personId: item.suggestedPersonId,
              personIds: item.suggestedPersonIds,
            })
          : [],
      );
      // A rule's debt wins over its bill - the two share one picker. A
      // deposit's suggestion is the earner's recurring income.
      setDraftRecurringId(
        item.suggestedType !== "expense"
          ? item.suggestedRecurringId
          : item.suggestedDebtId
            ? debtOptionId(item.suggestedDebtId)
            : item.suggestedRecurringId,
      );
      setDraftLentTo("");
      // A deposit from a merchant the user has a spending rule for is
      // almost certainly money back, so the refund switch starts on.
      // A card's benefit credit is money back too, never income.
      setDraftRefund(
        cardLine?.kind === "benefitCredit" ||
          (item.suggestedType === "income" &&
            !!item.merchant &&
            matchMerchantRule(item.merchant, rules)?.type === "expense"),
      );
      // A Savings rule that remembers the mark starts the switch on.
      const fundRule = item.merchant ? matchMerchantRule(item.merchant, rules) : undefined;
      setDraftFund(
        (fundRule?.type === "expense" && fundRule.forEmergencyFund === true) ||
          entries.some(
            (entry) => entry.id === item.suggestedRecurringId && entry.forEmergencyFund === true,
          ),
      );
      setRememberRule(false);
      setShowBillSection(false);
      setShowPlanSection(false);
      setShowLentSection(false);
      return item.id;
    });
  }, [rules, cardLineById, customCategories, entries]);

  // A transaction filed against a business's recurring income (a retainer)
  // or bill belongs to that business: prefill the tag so the estimate it
  // replaces and the actual report under the same business. Only fills an empty
  // pick - the user's own choice, or "Personal" tapped afterwards, stands.
  const handlePickApplyTo = useCallback(
    (id: string | undefined) => {
      setDraftRecurringId(id);
      const picked = id ? entries.find((entry) => entry.id === id) : undefined;
      if (picked?.businessId) {
        const pickedBusinessId = picked.businessId;
        setDraftBusinessId((prev) => prev ?? pickedBusinessId);
      }
      if (picked?.forEmergencyFund) setDraftFund(true);
      // It went into the saving's account, so it is that kind of money.
      if (picked && isLinkedSaving(picked)) setDraftCategory(picked.category);
      // Recurring rent tagged to a tenant: the deposit is their payment.
      if (picked?.tenantId) {
        const pickedTenantId = picked.tenantId;
        setDraftTenantId((prev) => prev ?? pickedTenantId);
      }
    },
    [entries],
  );

  const handleApprove = useCallback(
    async (
      item: PendingTransaction,
      category: CategoryName,
      remember: boolean,
      name: string,
      businessId: string | undefined,
      personIds: string[],
      recurringId: string | undefined,
      lentTo: string,
      refund = false,
      tenantId?: string,
      /** undefined = the switch wasn't shown, so nobody decided. */
      forEmergencyFund?: boolean,
    ) => {
      setBusyId(item.id);
      setActionError(null);
      await captureScrollAnchor(item.id);
      try {
        await approvePendingTransaction({
          pendingId: item.id,
          category,
          description: name,
          // null = explicitly personal/unassigned/not a bill; never fall
          // back to the suggestion the user just cleared.
          businessId: businessId ?? null,
          personIds: personIds.length > 0 ? personIds : null,
          fulfillsRecurringId: recurringId ?? null,
          lentTo: lentTo.trim() || null,
          tenantId: tenantId ?? null,
          refund,
          forEmergencyFund,
          rememberRule: remember,
        });
        // "Always" just created an auto-approve rule - sweep the rest of
        // the inbox so matching items are approved now, not next sync.
        if (remember && item.merchant && !refund) {
          await applyRulesToInbox();
          void getMerchantRules()
            .then(setRules)
            .catch(() => undefined);
        }
        await refresh();
        await onChanged();
        triggerHaptic("success");
        setExpandedId(null);
        // Filing a real charge against its bill is a win; only the
        // occasional one (utils/tipJarNudge cadence) returns copy to show.
        // A paycheck filed against its earner is bookkeeping, not a win.
        if (recurringId && item.amount < 0) {
          const nudge = await noteWin({
            kind: "bill-paid",
            label: billNameById.get(recurringId),
          });
          if (nudge) setInboxNudge(nudge);
        }
      } catch (error) {
        pendingScrollOffsetRef.current = null;
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.approve")));
      } finally {
        setBusyId(null);
      }
    },
    [billNameById, captureScrollAnchor, noteWin, onChanged, refresh, t],
  );

  const handleSkip = useCallback(
    async (item: PendingTransaction, remember: boolean) => {
      setBusyId(item.id);
      setActionError(null);
      await captureScrollAnchor(item.id);
      try {
        // "Always" + Skip = ignore this merchant on every future sync (and
        // clear its other inbox items right now).
        if (remember && item.merchant) {
          await dismissAndIgnoreMerchant(item.id);
        } else {
          await dismissPendingTransactions([item.id]);
        }
        await refresh();
        triggerHaptic("selection");
        setExpandedId(null);
      } catch (error) {
        pendingScrollOffsetRef.current = null;
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.skip")));
      } finally {
        setBusyId(null);
      }
    },
    [captureScrollAnchor, refresh, t],
  );

  const handleTransferToPlan = useCallback(
    async (item: PendingTransaction, goal: SavingsGoal) => {
      setBusyId(item.id);
      setActionError(null);
      await captureScrollAnchor(item.id);
      try {
        const goals = await applyPendingTransferToPlan(item.id, goal.id);
        if (goals) {
          setPlans(goals.filter((candidate) => candidate.category !== "emergency_fund"));
        }
        await refresh();
        await onChanged();
        triggerHaptic("success");
        setExpandedId(null);
      } catch (error) {
        pendingScrollOffsetRef.current = null;
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.addToPlan")));
      } finally {
        setBusyId(null);
      }
    },
    [captureScrollAnchor, onChanged, refresh, t],
  );

  /**
   * "Applies to bill" → a debt: log the outflow as a payment on that debt
   * (Debt tab balance + history) and retire the row without an expense
   * entry - see applyPendingPaymentToDebt for why no entry.
   */
  const handleLogDebtPayment = useCallback(
    async (item: PendingTransaction, debtId: string, remember: boolean) => {
      setBusyId(item.id);
      setActionError(null);
      setActionNotice(null);
      await captureScrollAnchor(item.id);
      try {
        const result = await applyPendingPaymentToDebt(item.id, debtId, {
          rememberRule: remember,
        });
        if (result) setDebts(result.debts);
        // "Always" just created a debt rule - sweep the rest of the inbox
        // so this merchant's other rows are logged now, not next sync.
        if (remember && item.merchant) {
          await applyRulesToInbox();
          void getMerchantRules()
            .then(setRules)
            .catch(() => undefined);
        }
        await refresh();
        await onChanged();
        triggerHaptic("success");
        setExpandedId(null);
        if (result?.alreadyLogged) {
          // Matched to the due-prompt's or a hand-logged payment: nothing
          // was added, say so - and it isn't a fresh win.
          setActionNotice(
            t("budget.inbox.notices.alreadyLogged", {
              amount: formatCurrency(result.alreadyLogged.amount),
              date: formatPaymentDay(result.alreadyLogged.date, i18n.language),
            }),
          );
        } else if (result?.replacedEstimate) {
          // The bank's real amount replaced the due prompt's minimum - say
          // so, since the debt's balance moved by the difference.
          setActionNotice(
            t("budget.inbox.notices.replacedEstimate", {
              estimate: formatCurrency(result.replacedEstimate.amount),
              amount: formatCurrency(Math.abs(item.amount)),
              date: formatPaymentDay(result.replacedEstimate.date, i18n.language),
            }),
          );
        } else if (result) {
          // Same win the Debt tab counts for a logged payment.
          const nudge = await noteWin(
            result.paidOff
              ? { kind: "debt-payoff", label: result.paidOff.name }
              : { kind: "debt-payment" },
          );
          if (nudge) setInboxNudge(nudge);
        }
      } catch (error) {
        pendingScrollOffsetRef.current = null;
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.logDebtPayment")));
      } finally {
        setBusyId(null);
      }
    },
    [captureScrollAnchor, formatCurrency, i18n.language, noteWin, onChanged, refresh, t],
  );

  const handleSkipSection = useCallback(
    async (items: PendingTransaction[]) => {
      setBulkBusy(true);
      setActionError(null);
      try {
        await dismissPendingTransactions(items.map((item) => item.id));
        await refresh();
        triggerHaptic("selection");
      } catch (error) {
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.skipMany")));
      } finally {
        setBulkBusy(false);
      }
    },
    [refresh, t],
  );

  const handleRestore = useCallback(
    async (record: SkippedTransaction) => {
      setRestoringId(record.item.id);
      setActionError(null);
      try {
        await restoreSkippedTransaction(record.item.id);
        await refresh();
        triggerHaptic("selection");
      } catch (error) {
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.restore")));
      } finally {
        setRestoringId(null);
      }
    },
    [refresh, t],
  );

  const toggleEditApproved = useCallback((entry: BudgetEntry) => {
    setEditId((prev) => {
      if (prev === entry.id) {
        setEditDraft(null);
        return null;
      }
      setEditDraft(approvedEntryDraft(entry));
      return entry.id;
    });
  }, []);

  /**
   * Save a "Recently approved" edit: a plain field update on the budget
   * entry (only the fields that changed - see approvedEntryPatch). The
   * host reloads its entries via onChanged, which is what refreshes the row.
   */
  const handleSaveApproved = useCallback(
    async (entry: BudgetEntry) => {
      if (!editDraft) return;
      const patch = approvedEntryPatch(entry, editDraft);
      if (!patch) {
        setEditId(null);
        setEditDraft(null);
        return;
      }
      setSavingEditId(entry.id);
      setActionError(null);
      try {
        await updateBudgetEntry(entry.id, patch);
        await onChanged();
        triggerHaptic("success");
        setEditId(null);
        setEditDraft(null);
      } catch (error) {
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.change")));
      } finally {
        setSavingEditId(null);
      }
    },
    [editDraft, onChanged, t],
  );

  /**
   * A manual Sync from this sheet: say what the pass did to the inbox
   * besides adding rows - rows it skipped (now under Recently skipped) and
   * rows its rules auto-approved - instead of letting the list shrink
   * silently. The host screen reloads its entries afterwards because the
   * sweep can have written real entries. A failed pass says so too: both a
   * thrown sync and a connection that came back with an errorMessage land
   * in the error line rather than leaving the list looking merely unchanged.
   */
  const handleSync = useCallback(async () => {
    setActionError(null);
    setActionNotice(null);
    try {
      const results = await syncNow();
      const skipped = results.reduce((sum, r) => sum + r.skippedCount, 0);
      const autoApproved = results.reduce((sum, r) => sum + r.autoApprovedCount, 0);
      const parts: string[] = [];
      if (skipped > 0) parts.push(t("budget.inbox.notices.syncSkipped", { count: skipped }));
      if (autoApproved > 0) {
        parts.push(t("budget.inbox.notices.syncAutoApproved", { count: autoApproved }));
      }
      setActionNotice(parts.length > 0 ? parts.join(" ") : null);
      const failed = results.find((r) => r.errorMessage);
      if (failed?.errorMessage) {
        triggerHaptic("error");
        setActionError(failed.errorMessage);
      }
    } catch (error) {
      triggerHaptic("error");
      setActionError(describeError(error, t("budget.inbox.errors.sync")));
    } finally {
      // The host reload must not mask (or replace) the sync's own outcome.
      try {
        await onChanged();
      } catch (error) {
        if (__DEV__) console.warn("Inbox host reload failed:", error);
      }
    }
  }, [onChanged, syncNow, t]);

  /**
   * "Make it a recurring bill" (utils/recurringBillDetection): create the
   * bill from the draft name/category with the average charge as its
   * estimate, starting this month on the usual posting day, then preselect
   * it as the bill this charge fulfils and tick "Always do this" so the
   * merchant rule files future charges against it automatically. The host
   * reloads entries via onChanged, which is what makes the new bill appear
   * in the "Applies to bill" picker.
   */
  const handleCreateBill = useCallback(
    async (item: PendingTransaction, suggestion: RecurringBillSuggestion) => {
      if (creatingBillId) return;
      setCreatingBillId(item.id);
      setActionError(null);
      try {
        const now = new Date().toISOString();
        const monthKey = entryMonthKey(item.postedAt);
        const day = Math.min(suggestion.dayOfMonth, lastDayOfYearMonth(monthKey));
        const bill: BudgetEntry = {
          id: generateUUID(),
          type: "expense",
          category: draftCategory,
          amount: suggestion.averageAmount,
          description: sanitizeTextInput(draftName.trim() || suggestion.label) || undefined,
          date: buildEntryDateISO(monthKey, day),
          recurring: true,
          recurrenceInterval: 1,
          // Remembered so the detector never re-offers this merchant.
          merchant: suggestion.merchant,
          createdAt: now,
          updatedAt: now,
        };
        await addBudgetEntry(bill);
        await onChanged();
        setDraftRecurringId(bill.id);
        setRememberRule(true);
        triggerHaptic("success");
      } catch (error) {
        triggerHaptic("error");
        setActionError(describeError(error, t("budget.inbox.errors.createBill")));
      } finally {
        setCreatingBillId(null);
      }
    },
    [creatingBillId, draftCategory, draftName, onChanged, t],
  );

  // Switch grouping; closing any open item/group editor so nothing points at
  // a section that no longer exists in the new layout.
  const toggleGrouping = useCallback((byMerchant: boolean) => {
    setGroupByMerchant(byMerchant);
    setExpandedId(null);
    setCategorizeGroupKey(null);
  }, []);

  // Open (or close) a merchant group's inline "Categorize all" controls,
  // seeding the category from what most of the group was already suggested.
  const toggleCategorizeGroup = useCallback((section: InboxSection) => {
    setCategorizeGroupKey((prev) => {
      if (prev === section.groupKey) return null;
      setGroupCategory(groupDefaultCategory(section.data) ?? DEFAULT_CATEGORY);
      setGroupRemember(false);
      return section.groupKey ?? null;
    });
  }, []);

  const handleApproveGroup = useCallback(
    async (section: InboxSection) => {
      if (!section.groupKey || section.data.length === 0) return;
      // Rent into a business with tenants is held by the service: the user
      // says who paid, one row at a time.
      const held = section.data.some((item) =>
        depositAwaitsTenantPick(item, businesses),
      );
      setBulkBusy(true);
      setActionError(null);
      setActionNotice(null);
      try {
        const approved = await approvePendingGroup(
          section.data.map((item) => item.id),
          groupCategory,
          { rememberRule: groupRemember },
        );
        // A remembered rule can cover items outside this group (other months
        // already in the inbox); sweep so they are handled now too.
        if (groupRemember) {
          await applyRulesToInbox();
          void getMerchantRules()
            .then(setRules)
            .catch(() => undefined);
        }
        setCategorizeGroupKey(null);
        await refresh();
        await onChanged();
        if (held && approved < section.data.length) {
          setActionNotice(t("budget.inbox.bulk.tenantHeld"));
        }
        triggerHaptic("success");
      } catch (error) {
        triggerHaptic("error");
        setActionError(
          describeError(error, t("budget.inbox.errors.categorizeVendor")),
        );
        await refresh().catch(() => undefined);
      } finally {
        setBulkBusy(false);
      }
    },
    [businesses, groupCategory, groupRemember, onChanged, refresh, t],
  );

  const handleBulkApprove = useCallback(async () => {
    const ready = pendingTransactions.filter(
      (item) =>
        item.suggestedCategory &&
        !item.transferLikely &&
        !item.duplicateLikely &&
        // Rent into a business with tenants: the user says who paid.
        !depositAwaitsTenantPick(item, businesses),
    );
    if (ready.length === 0) return;
    setBulkBusy(true);
    setActionError(null);
    try {
      for (const item of ready) {
        await approvePendingTransaction({
          pendingId: item.id,
          category: item.suggestedCategory as CategoryName,
        });
      }
      await refresh();
      await onChanged();
      triggerHaptic("success");
    } catch (error) {
      // Approvals already written stay written (each is its own atomic
      // save); refresh so the list reflects exactly what landed.
      triggerHaptic("error");
      setActionError(
        describeError(error, t("budget.inbox.errors.bulkApprove")),
      );
      await refresh().catch(() => undefined);
    } finally {
      setBulkBusy(false);
    }
  }, [businesses, onChanged, pendingTransactions, refresh, t]);

  /**
   * One tap on "Approve N" writes N budget entries and one on "Skip all"
   * clears a whole section, so both ask first with the count spelled out.
   * A native alert (not another Modal) so nothing stacks over this sheet.
   */
  const confirmBulkApprove = useCallback(() => {
    if (suggestedReadyCount === 0) return;
    showConfirm(
      t("budget.inbox.bulk.confirmApproveTitle", { count: suggestedReadyCount }),
      t("budget.inbox.bulk.confirmApproveMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("budget.inbox.bulk.confirmApprove"), onPress: () => void handleBulkApprove() },
      ],
    );
  }, [handleBulkApprove, suggestedReadyCount, t]);

  const confirmSkipSection = useCallback(
    (items: PendingTransaction[]) => {
      if (items.length === 0) return;
      showConfirm(
        t("budget.inbox.bulk.confirmSkipTitle", { count: items.length }),
        t("budget.inbox.bulk.confirmSkipMessage"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("budget.inbox.bulk.skipAll"),
            style: "destructive",
            onPress: () => void handleSkipSection(items),
          },
        ],
      );
    },
    [handleSkipSection, t],
  );

  /** "Count toward emergency fund", for a pending row and an approved one. */
  const renderFundToggle = (checked: boolean, onToggle: () => void) => (
    <TouchableOpacity
      style={styles.rememberRow}
      onPress={onToggle}
      activeOpacity={0.7}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
    >
      <View style={[styles.checkbox, checked && styles.checkboxActive]}>
        {checked ? <Text style={styles.checkboxCheck}>✓</Text> : null}
      </View>
      <Text style={styles.rememberLabel}>{t("budget.entry.emergencyFund.label")}</Text>
    </TouchableOpacity>
  );

  const renderItem = ({ item }: { item: PendingTransaction }) => {
    const expanded = expandedId === item.id;
    const cardLine = cardLineById.get(item.id);
    const cardLineCard = cardLine?.cardId
      ? cardState.cards.find((card) => card.id === cardLine.cardId)
      : undefined;
    // Cards this deposit could be a benefit credit for: the row's own
    // linked card first, then every other tracked card, because a credit
    // can arrive from a statement file or an unlinked account.
    const accountKey = `${item.connectionId}:${item.externalAccountId}`;
    const rowCreditTargets =
      expanded && item.amount > 0
        ? creditTargets(cardState, { accountKey, debtNames: debtNameById })
        : [];
    const ownsFirstTarget = cardState.cards.some(
      (card) =>
        card.id === rowCreditTargets[0]?.cardId && card.accountKey === accountKey
    );
    // One obvious card skips the "which card?" step.
    const pickedTarget =
      rowCreditTargets.find((target) => target.cardId === creditPickCardId) ??
      (rowCreditTargets.length === 1 || ownsFirstTarget
        ? rowCreditTargets[0]
        : undefined);
    const creditKey = creditKeyFor(item);
    const applyCardEdit = (
      update: (state: CardBenefitsState) => CardBenefitsState
    ) => {
      void updateCardBenefitsState(update)
        .then(setCardState)
        .catch(() => {
          // Best-effort: the row stays as it was.
        });
    };
    const busy = busyId === item.id;
    const isExpense = item.amount < 0;
    // Refund switch (deposits only). While on, the row is not a paycheck
    // and saves no rule, so those two controls are hidden and ignored.
    const isRefund = expanded && !isExpense && draftRefund;
    const remembering = rememberRule && !isRefund;
    // Rent from a tenant: a deposit into a business that has tenants.
    const draftTenantOptions =
      expanded && !isExpense && !isRefund
        ? businessTenants(businesses.find((b) => b.id === draftBusinessId))
        : [];
    const showTenantPicker = draftTenantOptions.length > 0;
    // Statement-file rows have no ExternalAccountLink to name them; their
    // label is carried in the account id (utils/bankCsvImport).
    const accountName =
      accountNameById.get(item.externalAccountId) ??
      statementAccountLabelFrom(item.externalAccountId);
    // The picked pill, when it is a debt rather than a bill.
    const draftDebtId = expanded ? debtIdFromOption(draftRecurringId) : undefined;
    // Bills this charge could stand in for - or, for a deposit, the earners
    // whose paycheck it could be - in the month it posted, best guess first
    // (same category, closest estimate / paycheck share).
    const billCandidates = expanded
      ? rankBillCandidates(entries, entryMonthKey(item.postedAt), {
          type: item.suggestedType,
          category: draftCategory,
          amount: Math.abs(item.amount),
          keepId: draftRecurringId,
          includeLinked: true,
        })
      : [];
    // Debts the outflow could be a payment on (utils/inboxDebtPayments) -
    // the Budget's "Debt Payments" rows come from the Debt tracker, not
    // from entries, so they are offered here alongside the bills. Debts
    // lead when the category says it's a debt payment; bills otherwise.
    const debtCandidates =
      expanded && item.suggestedType === "expense"
        ? rankDebtCandidates(debts, {
            amount: Math.abs(item.amount),
            keepId: draftDebtId,
          })
        : [];
    const billOptions = billCandidates.map((bill) => ({
      id: bill.id,
      name: t(isExpense ? "budget.inbox.form.billOption" : "budget.inbox.form.incomeOption", {
        name: billNameById.get(bill.id) ?? categoryLabel(t, bill.category),
        amount: formatCurrency(bill.amount),
      }),
    }));
    // The fold header / none pill / glyph read "bill" for an outflow and
    // "whose paycheck" for a deposit.
    const applyToLabel = t(
      isExpense ? "budget.inbox.form.appliesToBill" : "budget.inbox.form.appliesToIncome",
    );
    const applyToNone = t(
      isExpense ? "budget.inbox.form.notABill" : "budget.inbox.form.notAPaycheck",
    );
    const applyToGlyph = isExpense ? "🧾" : "👤";
    const debtOptions = debtCandidates.map((debt) => ({
      id: debtOptionId(debt.id),
      name: t("budget.inbox.form.debtOption", {
        name: debt.name,
        amount: formatCurrency(debt.minPayment),
      }),
    }));
    const applyToOptions =
      draftCategory === "Debt Payments"
        ? [...debtOptions, ...billOptions]
        : [...billOptions, ...debtOptions];
    // Shown on the folded "Applies to bill" header so a rule-prefilled pick
    // (which changes what Approve does) is visible without opening it.
    const pickedApplyTo = draftRecurringId
      ? applyToOptions.find((option) => option.id === draftRecurringId)
      : undefined;
    // A merchant that has charged once a month for three months with no
    // bill on file: offer to create one (hidden once a bill is picked).
    const billSuggestion =
      expanded && item.suggestedType === "expense" && !draftRecurringId
        ? detectRecurringBill(item, entries)
        : null;
    // Same merchant filed by hand into the same category a few times with
    // no rule: offer the rule (hidden once "always" is already ticked, and
    // when a debt is picked - the nudge's rule would file entries, not
    // payments; the "always" checkbox below covers the debt case).
    const ruleNudge =
      expanded && !rememberRule && !draftDebtId
        ? suggestRuleFromHistory(item, entries, rules)
        : null;
    const planChoices = expanded && isExpense ? plans : [];
    // Savings can be for anything, so the user says when it is emergency money.
    const showFundToggle =
      expanded &&
      item.suggestedType === "expense" &&
      draftCategory === "Savings" &&
      !draftDebtId &&
      !fundLinked &&
      !entries.some((entry) => entry.id === draftRecurringId && isLinkedSaving(entry));
    return (
      <View
        style={styles.itemCard}
        ref={(node) => {
          if (node) cardRefs.current.set(item.id, node);
          else cardRefs.current.delete(item.id);
        }}
      >
        <TouchableOpacity
          style={styles.itemHeader}
          onPress={() => toggleExpand(item)}
          activeOpacity={0.7}
        >
          <View style={styles.itemTextWrap}>
            <Text style={styles.itemMerchant} numberOfLines={1}>
              {item.suggestedName ||
                displayMerchantName(item.description) ||
                item.merchant ||
                t("budget.inbox.row.noDescription")}
            </Text>
            <Text style={styles.itemMeta} numberOfLines={1}>
              {[
                accountName,
                item.pending ? t("budget.inbox.row.pending") : null,
                item.suggestedCategory
                  ? t("budget.inbox.row.suggested", {
                      category: categoryLabel(t, item.suggestedCategory),
                    })
                  : null,
                item.suggestedBusinessId
                  ? `💼 ${
                      businessNameById.get(item.suggestedBusinessId) ??
                      t("budget.inbox.row.deletedBusiness")
                    }`
                  : null,
                item.suggestedPersonId
                  ? `👤 ${formatPersonNames(
                      entryPersonIds({
                        personId: item.suggestedPersonId,
                        personIds: item.suggestedPersonIds,
                      }),
                      personNameById,
                      t("budget.inbox.row.deletedPerson"),
                    )}`
                  : null,
                item.suggestedDebtId
                  ? `💳 ${debtNameById.get(item.suggestedDebtId) ?? t("budget.inbox.row.deletedDebt")}`
                  : item.suggestedRecurringId &&
                      billNameById.has(item.suggestedRecurringId)
                    ? `🧾 ${billNameById.get(item.suggestedRecurringId)}`
                    : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {unusualById.has(item.id) ? (
              <Text style={styles.unusualTag} numberOfLines={1}>
                ⚠️ {describeUnusualCharge(unusualById.get(item.id)!, formatCurrency)}
              </Text>
            ) : null}
            {cardLine ? (
              <Text
                style={styles.cardLineTag}
                numberOfLines={expanded ? undefined : 1}
              >
                💳{" "}
                {cardLine.kind === "annualFee"
                  ? t("debts.benefits.inbox.annualFee", {
                      card: cardLine.cardName ?? "",
                    })
                  : cardLine.kind === "benefitCredit"
                    ? t("debts.benefits.inbox.benefitCredit", {
                        benefit: cardLine.benefitName ?? "",
                      })
                    : t("debts.benefits.inbox.interest")}
                {expanded
                  ? `. ${
                      cardLine.kind === "annualFee"
                        ? cardLine.month
                          ? t("debts.benefits.inbox.annualFeeNote", {
                              month: monthLabel(cardLine.month),
                            })
                          : ""
                        : cardLine.kind === "benefitCredit"
                          ? t("debts.benefits.inbox.benefitCreditNote")
                          : t("debts.benefits.inbox.interestNote")
                    }`
                  : ""}
              </Text>
            ) : null}
            {expanded &&
            cardLine?.kind === "benefitCredit" &&
            cardLineCard &&
            creditKey ? (
              <TouchableOpacity
                onPress={() => {
                  const nowISO = new Date().toISOString();
                  applyCardEdit((state) =>
                    unmarkInboxCredit(state, {
                      cardId: cardLineCard.id,
                      txKey: creditKey,
                      description: item.description,
                      nowISO,
                    })
                  );
                  setDraftRefund(false);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.cardLineAction}>
                  {t("debts.benefits.inbox.notCredit")}
                </Text>
              </TouchableOpacity>
            ) : null}
            {expanded &&
            !cardLine &&
            item.amount > 0 &&
            rowCreditTargets.length > 0 &&
            creditKey ? (
              creditPickFor !== item.id ? (
                <TouchableOpacity
                  style={styles.cardLineButton}
                  onPress={() => {
                    setCreditPickCardId(null);
                    setCreditPickFor(item.id);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.cardLineButtonText}>
                    💳 {t("debts.benefits.inbox.markCredit")}
                  </Text>
                </TouchableOpacity>
              ) : !pickedTarget ? (
                <View style={styles.cardLinePick}>
                  <Text style={styles.cardLinePickTitle}>
                    {t("debts.benefits.inbox.pickCard")}
                  </Text>
                  <View style={styles.cardLineChips}>
                    {rowCreditTargets.map((target) => (
                      <TouchableOpacity
                        key={target.cardId}
                        style={styles.cardLineChip}
                        onPress={() => setCreditPickCardId(target.cardId)}
                        accessibilityRole="button"
                      >
                        <Text style={styles.cardLineChipText}>{target.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TouchableOpacity
                    onPress={() => setCreditPickFor(null)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.cardLineAction}>{t("common.cancel")}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.cardLinePick}>
                  <Text style={styles.cardLinePickTitle}>
                    {t("debts.benefits.inbox.pickBenefit", {
                      card: pickedTarget.name,
                    })}
                  </Text>
                  <View style={styles.cardLineChips}>
                    {pickedTarget.benefits.map((benefit) => (
                      <TouchableOpacity
                        key={benefit.id}
                        style={styles.cardLineChip}
                        onPress={() => {
                          const posted = new Date(item.postedAt);
                          const nowISO = new Date().toISOString();
                          applyCardEdit((state) =>
                            markInboxCredit(state, {
                              cardId: pickedTarget.cardId,
                              benefitId: benefit.id,
                              txKey: creditKey,
                              amount: item.amount,
                              date: toDateKey(
                                Number.isNaN(posted.getTime()) ? new Date() : posted
                              ),
                              description: item.description,
                              nowISO,
                            })
                          );
                          setCreditPickFor(null);
                          setCreditPickCardId(null);
                          setDraftRefund(true);
                        }}
                        accessibilityRole="button"
                      >
                        <Text style={styles.cardLineChipText}>{benefit.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      // Back to the card step when there was one to make.
                      if (creditPickCardId) setCreditPickCardId(null);
                      else setCreditPickFor(null);
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.cardLineAction}>
                      {creditPickCardId
                        ? t("debts.benefits.inbox.otherCard")
                        : t("common.cancel")}
                    </Text>
                  </TouchableOpacity>
                </View>
              )
            ) : null}
            {expanded &&
            cardLine?.kind === "annualFee" &&
            cardLine.month &&
            cardLineCard &&
            cardLineCard.anniversaryMonth !== cardLine.month ? (
              <TouchableOpacity
                onPress={() => {
                  const month = cardLine.month;
                  if (!month) return;
                  const nowISO = new Date().toISOString();
                  void updateCardBenefitsState((state) =>
                    setCardAnniversaryMonth(state, cardLineCard.id, month, nowISO)
                  )
                    .then(setCardState)
                    .catch(() => {
                      // Best-effort: the row stays as it was.
                    });
                }}
                accessibilityRole="button"
              >
                <Text style={styles.cardLineAction}>
                  {t("debts.benefits.inbox.setRenewal", {
                    month: monthLabel(cardLine.month),
                  })}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text
            style={[
              styles.itemAmount,
              { color: isExpense ? colors.warning : colors.success },
            ]}
          >
            {isExpense ? "-" : "+"}
            {formatCurrency(Math.abs(item.amount))}
          </Text>
        </TouchableOpacity>

        {expanded ? (
          <View style={styles.expandedArea}>
            <Text style={styles.label}>{t("budget.inbox.form.nameLabel")}</Text>
            <TextInput
              style={styles.nameInput}
              value={draftName}
              onChangeText={setDraftName}
              placeholder={displayMerchantName(item.description) || t("budget.inbox.form.namePlaceholder")}
              placeholderTextColor={colors.textMuted}
              maxLength={220}
              returnKeyType="done"
            />
            <Text style={styles.label}>{t("budget.inbox.form.categoryLabel")}</Text>
            <CategoryPillPicker
              value={draftCategory}
              onChange={setDraftCategory}
              customCategories={customCategories}
              allowCreate
            />
            {showFundToggle
              ? renderFundToggle(draftFund, () => setDraftFund((prev) => !prev))
              : null}
            {billSuggestion ? (
              <View style={styles.billSuggestCard}>
                <Text style={styles.billSuggestTitle}>{t("budget.inbox.billSuggest.title")}</Text>
                <Text style={styles.billSuggestText}>
                  {t("budget.inbox.billSuggest.body", {
                    label: billSuggestion.label,
                    count: billSuggestion.months.length,
                    amount: formatCurrency(billSuggestion.averageAmount),
                  })}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.billSuggestButton,
                    creatingBillId !== null && styles.buttonDisabled,
                  ]}
                  onPress={() => void handleCreateBill(item, billSuggestion)}
                  disabled={creatingBillId !== null || busy}
                >
                  <Text style={styles.billSuggestButtonText}>
                    {creatingBillId === item.id
                      ? t("budget.inbox.billSuggest.creating")
                      : t("budget.inbox.billSuggest.create", {
                          amount: formatCurrency(billSuggestion.averageAmount),
                        })}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {ruleNudge ? (
              <View style={styles.billSuggestCard}>
                <Text style={styles.billSuggestTitle}>{t("budget.inbox.ruleNudge.title")}</Text>
                <Text style={styles.billSuggestText}>
                  {t("budget.inbox.ruleNudge.body", {
                    merchant: ruleNudge.merchant,
                    category: categoryLabel(t, ruleNudge.category),
                    count: ruleNudge.count,
                  })}
                </Text>
                <TouchableOpacity
                  style={[styles.billSuggestButton, busy && styles.buttonDisabled]}
                  onPress={() =>
                    void handleApprove(
                      item,
                      ruleNudge.category,
                      true,
                      draftName,
                      draftBusinessId,
                      draftPersonIds,
                      draftRecurringId,
                      draftLentTo,
                      false,
                      undefined,
                      showFundToggle && ruleNudge.category === "Savings" ? draftFund : undefined,
                    )
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                >
                  <Text style={styles.billSuggestButtonText}>
                    {busy
                      ? t("budget.inbox.ruleNudge.saving")
                      : t("budget.inbox.ruleNudge.alwaysApproveAs", {
                          category: categoryLabel(t, ruleNudge.category),
                        })}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {!isExpense ? (
              <>
                <TouchableOpacity
                  style={styles.rememberRow}
                  onPress={() => setDraftRefund((prev) => !prev)}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: draftRefund }}
                  accessibilityLabel={t("budget.inbox.form.refundLabel")}
                >
                  <View style={[styles.checkbox, draftRefund && styles.checkboxActive]}>
                    {draftRefund ? <Text style={styles.checkboxCheck}>✓</Text> : null}
                  </View>
                  <Text style={styles.rememberLabel}>
                    {t("budget.inbox.form.refundLabel")}
                  </Text>
                </TouchableOpacity>
                {draftRefund ? (
                  <Text style={styles.planHint}>{t("budget.inbox.form.refundHint")}</Text>
                ) : null}
              </>
            ) : null}
            {item.suggestedType === "expense" &&
            (people.length > 0 || draftPersonIds.length > 0) ? (
              <>
                <Text style={styles.label}>{t("budget.inbox.form.peopleLabel")}</Text>
                <MultiTagPillPicker
                    options={people}
                    values={draftPersonIds}
                    onChange={setDraftPersonIds}
                    noneLabel={t("budget.inbox.form.unassigned")}
                    glyph="👤"
                    deletedLabel={t("budget.inbox.row.deletedPerson")}
                  />
              </>
            ) : null}
            {businesses.length > 0 || draftBusinessId ? (
              <>
                <Text style={styles.label}>{t("budget.inbox.form.businessLabel")}</Text>
                <TagPillPicker
                    options={businesses}
                    value={draftBusinessId}
                    onChange={setDraftBusinessId}
                    noneLabel={t("budget.inbox.form.personal")}
                    glyph="💼"
                    deletedLabel={t("budget.inbox.row.deletedBusiness")}
                  />
              </>
            ) : null}
            {showTenantPicker ? (
              <>
                <Text style={styles.label}>{t("budget.inbox.form.tenantLabel")}</Text>
                <TagPillPicker
                    options={draftTenantOptions}
                    value={draftTenantId}
                    onChange={setDraftTenantId}
                    noneLabel={t("budget.inbox.form.tenantNone")}
                    glyph="🔑"
                  />
              </>
            ) : null}
            {applyToOptions.length > 0 && !isRefund ? (
              <>
                <TouchableOpacity
                  style={styles.foldHeader}
                  onPress={() => setShowBillSection((prev) => !prev)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showBillSection }}
                  accessibilityLabel={applyToLabel}
                >
                  <Text style={styles.foldLabel} numberOfLines={1}>
                    {applyToLabel}
                    {!showBillSection && pickedApplyTo
                      ? ` · ${applyToGlyph} ${pickedApplyTo.name}`
                      : ""}
                  </Text>
                  <Text style={styles.foldChevron}>{showBillSection ? "▾" : "›"}</Text>
                </TouchableOpacity>
                {showBillSection ? (
                  <>
                    <TagPillPicker
                      options={applyToOptions}
                      value={draftRecurringId}
                      onChange={handlePickApplyTo}
                      noneLabel={applyToNone}
                      glyph={applyToGlyph}
                    />
                    {draftDebtId ? (
                      <Text style={styles.planHint}>{t("budget.inbox.form.debtHint")}</Text>
                    ) : null}
                    {!isExpense ? (
                      <Text style={styles.planHint}>{t("budget.inbox.form.incomeHint")}</Text>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}
            {planChoices.length > 0 ? (
              <>
                <TouchableOpacity
                  style={styles.foldHeader}
                  onPress={() => setShowPlanSection((prev) => !prev)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showPlanSection }}
                  accessibilityLabel={t("budget.inbox.form.planLabel")}
                >
                  <Text style={styles.foldLabel}>{t("budget.inbox.form.planLabel")}</Text>
                  <Text style={styles.foldChevron}>{showPlanSection ? "▾" : "›"}</Text>
                </TouchableOpacity>
                {showPlanSection ? (
                  <>
                    <Text style={styles.planHint}>{t("budget.inbox.form.planHint")}</Text>
                    <View style={styles.planChipRow}>
                      {planChoices.map((goal) => {
                        const remaining = remainingForPlan(goal);
                        return (
                          <TouchableOpacity
                            key={goal.id}
                            style={[styles.planChip, busy && styles.buttonDisabled]}
                            onPress={() => void handleTransferToPlan(item, goal)}
                            disabled={busy}
                            accessibilityRole="button"
                            accessibilityLabel={t("budget.inbox.form.planChipA11y", {
                              amount: formatCurrency(Math.abs(item.amount)),
                              plan: goal.name,
                            })}
                          >
                            <Text style={styles.planChipText} numberOfLines={1}>
                              {goal.name}
                              {remaining > 0
                                ? t("budget.inbox.form.planToGo", { amount: formatCurrency(remaining) })
                                : t("budget.inbox.form.planFunded")}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                ) : null}
              </>
            ) : null}
            {item.suggestedType === "expense" ? (
              <>
                <TouchableOpacity
                  style={styles.foldHeader}
                  onPress={() => setShowLentSection((prev) => !prev)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showLentSection }}
                  accessibilityLabel={t("budget.inbox.form.lentToLabel")}
                >
                  <Text style={styles.foldLabel} numberOfLines={1}>
                    {t("budget.inbox.form.lentToLabel")}
                    {!showLentSection && draftLentTo.trim() ? ` · 🤝 ${draftLentTo.trim()}` : ""}
                  </Text>
                  <Text style={styles.foldChevron}>{showLentSection ? "▾" : "›"}</Text>
                </TouchableOpacity>
                {showLentSection ? (
                  <>
                    <Text style={styles.planHint}>{t("budget.inbox.form.lentToHint")}</Text>
                    <TextInput
                      style={styles.nameInput}
                      value={draftLentTo}
                      onChangeText={setDraftLentTo}
                      placeholder={t("budget.inbox.form.lentToPlaceholder")}
                      placeholderTextColor={colors.textMuted}
                      maxLength={LENT_TO_MAX_LENGTH}
                      autoCapitalize="words"
                      returnKeyType="done"
                    />
                    {lentToChips.length > 0 ? (
                      <View style={styles.planChipRow}>
                        {lentToChips.map((name) => (
                          <TouchableOpacity
                            key={name}
                            style={styles.planChip}
                            onPress={() => setDraftLentTo(name)}
                            accessibilityRole="button"
                            accessibilityLabel={t("budget.inbox.form.lentToChip", { name })}
                          >
                            <Text style={styles.planChipText} numberOfLines={1}>
                              🤝 {name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}
            {item.merchant && !isRefund ? (
              <TouchableOpacity
                style={styles.rememberRow}
                onPress={() => setRememberRule((prev) => !prev)}
                activeOpacity={0.7}
              >
                <View
                  style={[styles.checkbox, rememberRule && styles.checkboxActive]}
                >
                  {rememberRule ? <Text style={styles.checkboxCheck}>✓</Text> : null}
                </View>
                <Text style={styles.rememberLabel}>
                  {t("budget.inbox.form.rememberRule", { merchant: item.merchant })}
                </Text>
              </TouchableOpacity>
            ) : null}
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.skipButton, busy && styles.buttonDisabled]}
                onPress={() => void handleSkip(item, remembering)}
                disabled={busy}
              >
                <Text style={styles.skipButtonText}>
                  {remembering && item.merchant
                    ? t("budget.inbox.actions.alwaysSkip")
                    : t("budget.inbox.actions.skip")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.approveButton, busy && styles.buttonDisabled]}
                onPress={() =>
                  void (draftDebtId
                    ? handleLogDebtPayment(item, draftDebtId, rememberRule)
                    : handleApprove(
                        item,
                        draftCategory,
                        remembering,
                        draftName,
                        draftBusinessId,
                        draftPersonIds,
                        isRefund ? undefined : draftRecurringId,
                        draftLentTo,
                        isRefund,
                        showTenantPicker ? draftTenantId : undefined,
                        showFundToggle ? draftFund : undefined,
                      ))
                }
                disabled={busy}
              >
                <Text style={styles.approveButtonText}>
                  {busy
                    ? t("budget.inbox.actions.saving")
                    : draftDebtId
                      ? rememberRule && item.merchant
                        ? t("budget.inbox.actions.alwaysLogPayment")
                        : t("budget.inbox.actions.logPayment")
                      : remembering && item.merchant
                        ? t("budget.inbox.actions.alwaysApprove")
                        : t("budget.inbox.actions.approve")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <SheetKeyboardAvoider style={styles.overlay}>
        <View style={styles.modalSheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t("budget.inbox.title")}</Text>
              <Text style={styles.subtitle}>
                {pendingTransactions.length > 0
                  ? t("budget.inbox.subtitle.waiting", { count: pendingTransactions.length })
                  : t("budget.inbox.subtitle.empty")}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.syncButton}
              onPress={() => setShowRules(true)}
            >
              <Text style={styles.syncButtonText}>{t("budget.inbox.header.rules")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.syncButton, isSyncing && styles.buttonDisabled]}
              onPress={() => void handleSync()}
              disabled={isSyncing || connections.length === 0}
            >
              {isSyncing ? (
                <ActivityIndicator size="small" color={colors.textDim} />
              ) : (
                <Text style={styles.syncButtonText}>{t("budget.inbox.header.sync")}</Text>
              )}
            </TouchableOpacity>
          </View>

          {actionError ? (
            <Text style={styles.errorText}>{actionError}</Text>
          ) : null}
          {actionNotice ? (
            <Text style={styles.noticeText}>{actionNotice}</Text>
          ) : null}

          {inboxNudge ? (
            <TipJarNudgeCard
              copy={inboxNudge}
              onTip={() => {
                // Close this sheet first; the provider presents the Tip Jar
                // after the dismiss settles (iOS never stacks two Modals).
                setInboxNudge(null);
                onClose();
                openTipJar();
              }}
              onDismiss={() => setInboxNudge(null)}
              style={styles.nudgeCard}
            />
          ) : null}

          {!historyView && pendingTransactions.length > 1 ? (
            <View style={styles.groupToggleRow}>
              <Text style={styles.groupToggleLabel}>{t("budget.inbox.groupBy.label")}</Text>
              <View style={styles.groupToggle}>
                <TouchableOpacity
                  style={[styles.groupToggleBtn, !groupByMerchant && styles.groupToggleBtnActive]}
                  onPress={() => toggleGrouping(false)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !groupByMerchant }}
                >
                  <Text
                    style={[
                      styles.groupToggleText,
                      !groupByMerchant && styles.groupToggleTextActive,
                    ]}
                  >
                    {t("budget.inbox.groupBy.date")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.groupToggleBtn, groupByMerchant && styles.groupToggleBtnActive]}
                  onPress={() => toggleGrouping(true)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: groupByMerchant }}
                >
                  <Text
                    style={[
                      styles.groupToggleText,
                      groupByMerchant && styles.groupToggleTextActive,
                    ]}
                  >
                    {t("budget.inbox.groupBy.vendor")}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {!historyView && suggestedReadyCount > 0 ? (
            <TouchableOpacity
              style={[styles.bulkBar, bulkBusy && styles.buttonDisabled]}
              onPress={confirmBulkApprove}
              disabled={bulkBusy}
            >
              <Text style={styles.bulkBarText}>
                {bulkBusy
                  ? t("budget.inbox.bulk.approving")
                  : t("budget.inbox.bulk.approveSuggested", { count: suggestedReadyCount })}
              </Text>
            </TouchableOpacity>
          ) : null}

          {historyView ? (
            <TouchableOpacity
              style={styles.skippedToggle}
              onPress={() => setHistoryView(null)}
              accessibilityRole="button"
            >
              <Text style={styles.skippedToggleText}>{t("budget.inbox.skipped.back")}</Text>
              <Text style={styles.skippedToggleChevron}>‹</Text>
            </TouchableOpacity>
          ) : (
            <>
              {approvedEntries.length > 0 ? (
                <TouchableOpacity
                  style={styles.skippedToggle}
                  onPress={() => setHistoryView("approved")}
                  accessibilityRole="button"
                >
                  <Text style={styles.skippedToggleText}>
                    {t("budget.inbox.approved.toggle", { count: approvedEntries.length })}
                  </Text>
                  <Text style={styles.skippedToggleChevron}>›</Text>
                </TouchableOpacity>
              ) : null}
              {skippedTransactions.length > 0 ? (
                <TouchableOpacity
                  style={styles.skippedToggle}
                  onPress={() => setHistoryView("skipped")}
                  accessibilityRole="button"
                >
                  <Text style={styles.skippedToggleText}>
                    {t("budget.inbox.skipped.toggle", { count: skippedTransactions.length })}
                  </Text>
                  <Text style={styles.skippedToggleChevron}>›</Text>
                </TouchableOpacity>
              ) : null}
            </>
          )}

          {historyView === "approved" ? (
            <FlatList
              data={approvedEntries}
              keyExtractor={(entry) => entry.id}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              extraData={[editId, editDraft, savingEditId, fundLinked]}
              ListHeaderComponent={
                <View>
                  <Text style={styles.sectionHeader}>{t("budget.inbox.approved.title")}</Text>
                  <Text style={styles.skippedSubtitle}>
                    {t("budget.inbox.approved.subtitle", { days: APPROVED_HISTORY_DAYS })}
                  </Text>
                </View>
              }
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text style={styles.emptyText}>{t("budget.inbox.approved.empty")}</Text>
                </View>
              }
              renderItem={({ item: entry }) => {
                const editing = editId === entry.id && editDraft !== null;
                const saving = savingEditId === entry.id;
                const isExpense = entry.type === "expense";
                const assigned = isExpense ? entryPersonIds(entry) : [];
                const unchanged =
                  editing && editDraft ? approvedEntryPatch(entry, editDraft) === null : true;
                // Rent from a tenant: a deposit (not a refund) into a
                // business that has tenants - the same rule as approving.
                const editTenantOptions =
                  editing && editDraft && entry.type === "income" && !entry.refund
                    ? businessTenants(businesses.find((b) => b.id === editDraft.businessId))
                    : [];
                return (
                  <View style={styles.itemCard}>
                    <TouchableOpacity
                      style={styles.itemHeader}
                      onPress={() => toggleEditApproved(entry)}
                      disabled={savingEditId !== null}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: editing }}
                    >
                      <View style={styles.itemTextWrap}>
                        <Text style={styles.itemMerchant} numberOfLines={1}>
                          {entry.description ||
                            entry.merchant ||
                            t("budget.inbox.row.noDescription")}
                        </Text>
                        <Text style={styles.itemMeta} numberOfLines={1}>
                          {[
                            formatPaymentDay(entry.date, i18n.language),
                            categoryLabel(t, entry.category),
                            entry.businessId
                              ? `💼 ${
                                  businessNameById.get(entry.businessId) ??
                                  t("budget.inbox.row.deletedBusiness")
                                }`
                              : null,
                            assigned.length > 0
                              ? `👤 ${formatPersonNames(
                                  assigned,
                                  personNameById,
                                  t("budget.inbox.row.deletedPerson"),
                                )}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                        <Text style={styles.itemMeta} numberOfLines={1}>
                          {t("budget.inbox.approved.when", {
                            date: formatPaymentDay(entry.createdAt, i18n.language),
                          })}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.itemAmount,
                          { color: isExpense ? colors.warning : colors.success },
                        ]}
                      >
                        {isExpense ? "-" : "+"}
                        {formatCurrency(entry.amount)}
                      </Text>
                    </TouchableOpacity>
                    {editing && editDraft ? (
                      <View style={styles.expandedArea}>
                        <Text style={styles.label}>{t("budget.inbox.form.nameLabel")}</Text>
                        <TextInput
                          style={styles.nameInput}
                          value={editDraft.name}
                          onChangeText={(name) =>
                            setEditDraft((prev) => (prev ? { ...prev, name } : prev))
                          }
                          placeholder={entry.merchant || t("budget.inbox.form.namePlaceholder")}
                          placeholderTextColor={colors.textMuted}
                          maxLength={220}
                          returnKeyType="done"
                        />
                        <Text style={styles.label}>{t("budget.inbox.form.categoryLabel")}</Text>
                        <CategoryPillPicker
                          value={editDraft.category}
                          onChange={(category) =>
                            setEditDraft((prev) => (prev ? { ...prev, category } : prev))
                          }
                          customCategories={customCategories}
                          pinCurrentValue
                          allowCreate
                        />
                        {isExpense &&
                        editDraft.category === "Savings" &&
                        !entry.linkedAccountId &&
                        !fundLinked
                          ? renderFundToggle(editDraft.forEmergencyFund === true, () =>
                              setEditDraft((prev) =>
                                prev ? { ...prev, forEmergencyFund: !prev.forEmergencyFund } : prev,
                              ),
                            )
                          : null}
                        {isExpense && (people.length > 0 || editDraft.personIds.length > 0) ? (
                          <>
                            <Text style={styles.label}>{t("budget.inbox.form.peopleLabel")}</Text>
                            <MultiTagPillPicker
                              options={people}
                              values={[...editDraft.personIds]}
                              onChange={(personIds) =>
                                setEditDraft((prev) => (prev ? { ...prev, personIds } : prev))
                              }
                              noneLabel={t("budget.inbox.form.unassigned")}
                              glyph="👤"
                              deletedLabel={t("budget.inbox.row.deletedPerson")}
                            />
                          </>
                        ) : null}
                        {businesses.length > 0 || editDraft.businessId ? (
                          <>
                            <Text style={styles.label}>{t("budget.inbox.form.businessLabel")}</Text>
                            <TagPillPicker
                              options={businesses}
                              value={editDraft.businessId}
                              onChange={(businessId) =>
                                // A tenant belongs to one business.
                                setEditDraft((prev) =>
                                  prev ? { ...prev, businessId, tenantId: undefined } : prev,
                                )
                              }
                              noneLabel={t("budget.inbox.form.personal")}
                              glyph="💼"
                              deletedLabel={t("budget.inbox.row.deletedBusiness")}
                            />
                          </>
                        ) : null}
                        {editTenantOptions.length > 0 ? (
                          <>
                            <Text style={styles.label}>{t("budget.inbox.form.tenantLabel")}</Text>
                            <TagPillPicker
                              options={editTenantOptions}
                              value={editDraft.tenantId}
                              onChange={(tenantId) =>
                                setEditDraft((prev) => (prev ? { ...prev, tenantId } : prev))
                              }
                              noneLabel={t("budget.inbox.form.tenantNone")}
                              glyph="🔑"
                            />
                          </>
                        ) : null}
                        <TouchableOpacity
                          style={[
                            styles.restoreButton,
                            styles.saveEditButton,
                            (saving || unchanged) && styles.buttonDisabled,
                          ]}
                          onPress={() => void handleSaveApproved(entry)}
                          disabled={saving || unchanged}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: saving || unchanged }}
                        >
                          <Text style={styles.approveButtonText}>
                            {saving
                              ? t("budget.inbox.approved.saving")
                              : t("budget.inbox.approved.save")}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                );
              }}
            />
          ) : showSkipped ? (
            <FlatList
              data={skippedTransactions}
              keyExtractor={(record) => record.item.id}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              extraData={restoringId}
              ListHeaderComponent={
                <View>
                  <Text style={styles.sectionHeader}>{t("budget.inbox.skipped.title")}</Text>
                  <Text style={styles.skippedSubtitle}>
                    {t("budget.inbox.skipped.subtitle", { days: SKIPPED_TTL_DAYS })}
                  </Text>
                </View>
              }
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text style={styles.emptyText}>{t("budget.inbox.skipped.empty")}</Text>
                </View>
              }
              renderItem={({ item: record }) => {
                const row = record.item;
                const restoring = restoringId === row.id;
                const accountName =
                  accountNameById.get(row.externalAccountId) ??
                  statementAccountLabelFrom(row.externalAccountId);
                return (
                  <View style={styles.itemCard}>
                    <View style={styles.itemHeader}>
                      <View style={styles.itemTextWrap}>
                        <Text style={styles.itemMerchant} numberOfLines={1}>
                          {row.suggestedName ||
                            displayMerchantName(row.description) ||
                            t("budget.inbox.row.noDescription")}
                        </Text>
                        <Text style={styles.itemMeta}>
                          {formatPaymentDay(row.postedAt, i18n.language)}
                          {accountName ? ` · ${accountName}` : ""}
                          {row.pending ? ` · ${t("budget.inbox.row.pending")}` : ""}
                        </Text>
                        <Text style={styles.itemMeta}>
                          {t(`budget.inbox.skipped.reason.${record.reason}`)}
                          {" · "}
                          {t("budget.inbox.skipped.when", {
                            date: formatPaymentDay(record.skippedAt, i18n.language),
                          })}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.itemAmount,
                          { color: row.amount < 0 ? colors.warning : colors.success },
                        ]}
                      >
                        {formatCurrency(Math.abs(row.amount))}
                      </Text>
                    </View>
                    <View style={styles.restoreRow}>
                      <TouchableOpacity
                        style={[styles.restoreButton, restoring && styles.buttonDisabled]}
                        onPress={() => void handleRestore(record)}
                        disabled={restoring || restoringId !== null}
                        accessibilityRole="button"
                      >
                        <Text style={styles.restoreButtonText}>
                          {restoring
                            ? t("budget.inbox.skipped.restoring")
                            : t("budget.inbox.skipped.restore")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              }}
            />
          ) : pendingTransactions.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyGlyph}>📥</Text>
              <Text style={styles.emptyText}>{t("budget.inbox.empty")}</Text>
            </View>
          ) : (
            <SectionList
              ref={listRef}
              sections={sections}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              onScroll={(event) => {
                scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              renderSectionHeader={({ section }) => {
                const categorizing =
                  section.bulkCategorizable &&
                  section.groupKey != null &&
                  categorizeGroupKey === section.groupKey;
                // Rent deposits wait for their tenant (approvePendingGroup
                // holds them), so the button counts only what it will file.
                const groupHeldCount = categorizing
                  ? section.data.filter((item) =>
                      depositAwaitsTenantPick(item, businesses),
                    ).length
                  : 0;
                const groupReadyCount = section.data.length - groupHeldCount;
                return (
                  <View>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionHeader}>{section.title}</Text>
                      {section.bulkSkippable ? (
                        <TouchableOpacity
                          onPress={() => confirmSkipSection(section.data)}
                          disabled={bulkBusy}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text
                            style={[
                              styles.sectionSkipAll,
                              bulkBusy && styles.buttonDisabled,
                            ]}
                          >
                            {t("budget.inbox.bulk.skipAll")}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      {section.bulkCategorizable ? (
                        <TouchableOpacity
                          onPress={() => toggleCategorizeGroup(section)}
                          disabled={bulkBusy}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text
                            style={[
                              styles.sectionSkipAll,
                              bulkBusy && styles.buttonDisabled,
                            ]}
                          >
                            {categorizing
                              ? t("budget.inbox.bulk.close")
                              : t("budget.inbox.bulk.categorizeAll")}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    {categorizing ? (
                      <View style={styles.groupCategorizer}>
                        <CategoryPillPicker
                          value={groupCategory}
                          onChange={setGroupCategory}
                          pinCurrentValue
                        />
                        <TouchableOpacity
                          style={styles.rememberRow}
                          onPress={() => setGroupRemember((v) => !v)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: groupRemember }}
                        >
                          <View
                            style={[
                              styles.checkbox,
                              groupRemember && styles.checkboxActive,
                            ]}
                          >
                            {groupRemember ? (
                              <Text style={styles.checkboxCheck}>✓</Text>
                            ) : null}
                          </View>
                          <Text style={styles.rememberLabel}>
                            {t("budget.inbox.bulk.alwaysFileVendor")}
                          </Text>
                        </TouchableOpacity>
                        {groupHeldCount > 0 ? (
                          <Text style={styles.rememberLabel}>
                            {t("budget.inbox.bulk.tenantHeld")}
                          </Text>
                        ) : null}
                        <TouchableOpacity
                          style={[
                            styles.groupApproveBtn,
                            (bulkBusy || groupReadyCount === 0) && styles.buttonDisabled,
                          ]}
                          onPress={() => void handleApproveGroup(section)}
                          disabled={bulkBusy || groupReadyCount === 0}
                        >
                          <Text style={styles.groupApproveText}>
                            {bulkBusy
                              ? t("budget.inbox.bulk.working")
                              : t("budget.inbox.bulk.approveGroupAs", {
                                  count: groupReadyCount,
                                  category: categoryLabel(t, groupCategory),
                                })}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                );
              }}
              contentContainerStyle={styles.listContent}
              stickySectionHeadersEnabled={false}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              extraData={[
                expandedId,
                draftCategory,
                draftName,
                draftBusinessId,
                draftTenantId,
                draftPersonIds,
                draftLentTo,
                draftFund,
                fundLinked,
                rememberRule,
                busyId,
                bulkBusy,
                groupByMerchant,
                categorizeGroupKey,
                groupCategory,
                groupRemember,
              ]}
            />
          )}

          <View
            style={[
              styles.buttonRow,
              Platform.OS === "android" && insets.bottom > 0
                ? { paddingBottom: insets.bottom + 12 }
                : null,
            ]}
          >
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeButtonText}>{t("common.close")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetKeyboardAvoider>

      <MerchantRulesModal
        visible={showRules}
        onClose={() => setShowRules(false)}
        customCategories={customCategories}
        businesses={businesses}
        people={people}
        entries={entries}
      />
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.overlayStrong,
      justifyContent: "flex-end",
    },
    modalSheet: {
      flex: 1,
      marginTop: Platform.OS === "ios" ? 44 : 32,
      backgroundColor: colors.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderBottomWidth: 0,
      overflow: "hidden",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      padding: 24,
      paddingBottom: 12,
      gap: 12,
    },
    title: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
    },
    subtitle: {
      fontSize: 13,
      color: colors.textDim,
      marginTop: 2,
    },
    errorText: {
      fontSize: 13,
      color: colors.danger,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },
    noticeText: {
      fontSize: 13,
      color: colors.textDim,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },
    nudgeCard: {
      marginHorizontal: 24,
      marginBottom: 8,
    },
    billSuggestCard: {
      marginTop: 10,
      backgroundColor: `${colors.accent}12`,
      borderWidth: 1,
      borderColor: `${colors.accent}35`,
      borderRadius: 12,
      padding: 12,
      gap: 6,
    },
    billSuggestTitle: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "700",
    },
    billSuggestText: {
      color: colors.textDim,
      fontSize: 12,
      lineHeight: 17,
    },
    billSuggestButton: {
      marginTop: 4,
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: "center",
    },
    billSuggestButtonText: {
      color: colors.accentButtonText,
      fontSize: 13,
      fontWeight: "700",
    },
    syncButton: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
      minWidth: 64,
      alignItems: "center",
    },
    syncButtonText: {
      color: colors.textDim,
      fontSize: 13,
      fontWeight: "600",
    },
    bulkBar: {
      marginHorizontal: 24,
      marginBottom: 8,
      backgroundColor: `${colors.accent}20`,
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: "center",
    },
    bulkBarText: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: "700",
    },
    listContent: {
      paddingHorizontal: 24,
      paddingBottom: 32,
      gap: 8,
    },
    skippedToggle: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginHorizontal: 24,
      marginBottom: 8,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
    },
    skippedToggleText: {
      color: colors.textDim,
      fontSize: 13,
      fontWeight: "600",
    },
    skippedToggleChevron: {
      color: colors.textDim,
      fontSize: 18,
      lineHeight: 18,
    },
    skippedSubtitle: {
      color: colors.textDim,
      fontSize: 12,
      lineHeight: 17,
      marginBottom: 10,
    },
    restoreRow: {
      paddingHorizontal: 14,
      paddingBottom: 12,
    },
    restoreButton: {
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.accent,
      alignItems: "center",
    },
    restoreButtonText: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: "700",
    },
    saveEditButton: {
      backgroundColor: colors.accent,
      marginTop: 4,
    },
    sectionHeaderRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 12,
    },
    sectionHeader: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
      textTransform: "uppercase",
      marginTop: 14,
      marginBottom: 6,
    },
    sectionSkipAll: {
      color: colors.accent,
      fontSize: 12,
      fontWeight: "700",
    },
    groupToggleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginTop: 4,
      marginBottom: 4,
    },
    groupToggleLabel: {
      fontSize: 12,
      color: colors.textDim,
      fontWeight: "600",
    },
    groupToggle: {
      flexDirection: "row",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      overflow: "hidden",
    },
    groupToggleBtn: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      backgroundColor: colors.bg,
    },
    groupToggleBtnActive: {
      backgroundColor: colors.accent,
    },
    groupToggleText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textDim,
    },
    groupToggleTextActive: {
      color: colors.accentButtonText,
    },
    groupCategorizer: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      backgroundColor: colors.bg,
      padding: 12,
      marginBottom: 8,
      gap: 10,
    },
    groupApproveBtn: {
      backgroundColor: colors.accent,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: "center",
    },
    groupApproveText: {
      color: colors.accentButtonText,
      fontSize: 15,
      fontWeight: "700",
    },
    itemCard: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      marginBottom: 8,
      overflow: "hidden",
    },
    itemHeader: {
      flexDirection: "row",
      alignItems: "center",
      padding: 14,
      gap: 10,
    },
    itemTextWrap: {
      flex: 1,
    },
    itemMerchant: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "600",
    },
    itemMeta: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 2,
    },
    itemAmount: {
      fontSize: 14,
      fontWeight: "700",
    },
    expandedArea: {
      padding: 14,
      paddingTop: 4,
      gap: 10,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    label: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
      marginTop: 8,
    },
    // Outlined like an input so the fold reads as a drop-down, not a label.
    foldHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      backgroundColor: colors.card,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginTop: 4,
    },
    foldLabel: {
      flex: 1,
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    foldChevron: {
      fontSize: 16,
      color: colors.textMuted,
      fontWeight: "600",
    },
    nameInput: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      backgroundColor: colors.card,
      color: colors.text,
      fontSize: 14,
      paddingHorizontal: 12,
      paddingVertical: Platform.OS === "ios" ? 10 : 8,
    },
    rememberRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    planHint: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 17,
    },
    cardLineTag: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.accent,
      fontWeight: "600",
      marginTop: 2,
    },
    cardLinePick: { gap: 6, paddingVertical: 6 },
    cardLinePickTitle: { fontSize: 12, fontWeight: "600", color: colors.textDim },
    cardLineChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    cardLineChip: {
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: 999,
      paddingVertical: 5,
      paddingHorizontal: 11,
    },
    cardLineChipText: { fontSize: 12, fontWeight: "600", color: colors.accent },
    cardLineButton: {
      alignSelf: "flex-start",
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: 999,
      paddingVertical: 7,
      paddingHorizontal: 13,
      marginTop: 6,
    },
    cardLineButtonText: { fontSize: 13, fontWeight: "700", color: colors.accent },
    cardLineAction: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.accent,
      paddingVertical: 6,
    },
    unusualTag: {
      fontSize: 12,
      color: colors.warning,
      fontWeight: "600",
      marginTop: 2,
    },
    planChipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    planChip: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      backgroundColor: colors.card,
      paddingHorizontal: 12,
      paddingVertical: 7,
      maxWidth: "100%",
    },
    planChipText: {
      fontSize: 13,
      color: colors.text,
      fontWeight: "600",
    },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 5,
      borderWidth: 2,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    checkboxCheck: {
      color: colors.accentButtonText,
      fontSize: 12,
      fontWeight: "700",
      lineHeight: 14,
    },
    rememberLabel: {
      color: colors.textDim,
      fontSize: 12,
      flex: 1,
    },
    actionRow: {
      flexDirection: "row",
      gap: 10,
      marginTop: 2,
    },
    skipButton: {
      flex: 1,
      paddingVertical: 11,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
    },
    skipButtonText: {
      color: colors.textDim,
      fontSize: 13,
      fontWeight: "600",
    },
    approveButton: {
      flex: 2,
      paddingVertical: 11,
      borderRadius: 10,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    approveButtonText: {
      color: colors.accentButtonText,
      fontSize: 13,
      fontWeight: "700",
    },
    buttonDisabled: {
      opacity: 0.5,
    },
    emptyWrap: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      padding: 32,
    },
    emptyGlyph: {
      fontSize: 40,
    },
    emptyText: {
      color: colors.textDim,
      fontSize: 14,
      textAlign: "center",
      lineHeight: 20,
    },
    buttonRow: {
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: Platform.OS === "ios" ? 32 : 20,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    closeButton: {
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
    },
    closeButtonText: {
      color: colors.textDim,
      fontSize: 15,
      fontWeight: "600",
    },
  });

export default React.memo(ReviewInboxModal);
