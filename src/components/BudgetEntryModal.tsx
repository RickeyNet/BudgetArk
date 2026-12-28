/**
 * BudgetArk - Budget Entry Modal (add + edit)
 * File: src/components/BudgetEntryModal.tsx
 *
 * The one form for creating and editing budget entries. Replaces the former
 * AddBudgetEntryModal/EditBudgetEntryModal pair, which duplicated every
 * field section (~67% of each file) and had already drifted in small ways.
 * Follows the AddDebtModal precedent: one component, a mode switch, one
 * field mapping (entryFormState) that both the initializers and the reset
 * path share so they can't drift when a field is added.
 *
 * Mode differences that are deliberate, not leftovers:
 * - add: multi-line entry drafts (several amounts for one category), a
 *   full-height sheet with the action row pinned under the ScrollView, and
 *   reset-to-defaults on submit/cancel.
 * - edit: a single amount/description seeded from the entry, an 85%-height
 *   sheet with a tap-to-dismiss backdrop, a Delete action, and
 *   InteractionManager "ready" gating so the heavy form renders after the
 *   slide-in animation instead of janking it.
 *
 * The attachment model is unified on the edit semantics, which generalize
 * the add ones: photos added this session sit in newlyStagedIds and are the
 * only files a cancel path may delete. Pre-existing photos' files must
 * outlive removal/save because the Budget screen's Undo toast can restore
 * the pre-edit entry - the orphan sweep collects them once nothing
 * references the ids. In add mode every photo is newly staged, so "delete
 * newly staged on cancel" is exactly the old delete-all-staged behavior.
 */

import { entryPersonIds, personAssignmentFields } from "../utils/entryPeople";
import { parseMoneyInput } from "../utils/parseMoneyInput";
import { isRefundEntry } from "../utils/refunds";
import { getEmergencyFundSource } from "../utils/emergencyFund";
import {
  borrowerKey,
  LENT_TO_MAX_LENGTH,
  lentToSuggestions,
  normalizeLentTo,
} from "../utils/loans";
import React, { useCallback, useMemo, useState } from "react";
import {
  InteractionManager,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import ConfirmHost from "./ConfirmHost";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { categoryLabel } from "../i18n/categoryLabel";
import {
  BudgetEntry,
  BudgetEntryType,
  CategoryName,
  CustomCategory,
  DEFAULT_RECURRENCE_INTERVAL,
  DEFAULT_TAX_SET_ASIDE_RATE,
  IncomeType,
  PAY_FREQUENCIES,
  PayFrequency,
  NewBudgetEntryInput,
  RECURRENCE_INTERVAL_OPTIONS,
  RecurrenceInterval,
  AssetAccount,
  Business,
  Person,
  EntryAttachment,
} from "../types";
import { getRecurrenceInterval } from "../utils/recurrence";
import {
  rankBillCandidates,
  suggestEstimateFromActuals,
} from "../utils/billFulfillment";
import TagPillPicker from "./TagPillPicker";
import { useTheme } from "../theme/ThemeProvider";
import { useBusinesses } from "../people/PeopleProvider";
import { incomeTrackedBusinessIds } from "../utils/businessProfit";
import { businessTenants } from "../utils/tenants";
import type { ThemeColors } from "../theme/themes";
import CategoryPillPicker from "./CategoryPillPicker";
import MonthDayCalendar from "./MonthDayCalendar";
import AttachmentSection from "./AttachmentSection";
import MonthYearPicker from "./MonthYearPicker";
import SheetKeyboardAvoider from "./SheetKeyboardAvoider";
import { deleteAttachmentFiles } from "../services/attachments/attachmentStore";
import { normalizePaymentUrl } from "../utils/paymentUrl";
import { clampTaxSetAsideRate } from "../utils/paycheckMath";
import {
  buildEntryDateISO,
  dayOfMonthFromIso,
  lastDayOfYearMonth,
} from "../utils/entryDate";
import { formatYearMonthLabel } from "../utils/dateFormat";
import {
  buildDescriptionMemory,
  categoryForDescription,
  suggestDescriptions,
} from "../utils/entryMemory";
import { useCurrency } from "../currency/CurrencyProvider";
import { useValueChanged } from "../hooks/useValueChanged";

// Labels live in the locale tree (budget.entry.incomeType.options.<key>).
const INCOME_TYPE_OPTIONS: readonly {
  value: IncomeType | undefined;
  key: "regular" | "w2" | "1099";
}[] = [
  { value: undefined, key: "regular" },
  { value: "w2", key: "w2" },
  { value: "1099", key: "1099" },
];

// RECURRENCE_INTERVAL_OPTIONS (src/types) carries English labels; the form
// translates by interval value and falls back to that label for an
// interval the tree doesn't know.
const FREQUENCY_KEYS: Readonly<
  Record<number, "monthly" | "quarterly" | "semiannual" | "yearly" | undefined>
> = { 1: "monthly", 3: "quarterly", 6: "semiannual", 12: "yearly" };

const LINKABLE_CATEGORIES: ReadonlySet<string> = new Set([
  "Savings",
  "Retirement",
  "Investing",
]);

interface EntryLineDraft {
  id: string;
  amount: string;
  description: string;
}

interface BudgetEntryModalProps {
  mode: "add" | "edit";
  /** add mode's open flag; edit mode derives visibility from `entry`. */
  visible?: boolean;
  /** edit mode's target; null keeps the modal closed. */
  entry?: BudgetEntry | null;
  onClose: () => void;
  /**
   * add mode: receives one payload per valid line. `keepOpen` is the
   * "Save & add another" button - the host saves but leaves the sheet up.
   */
  onAdd?: (entries: NewBudgetEntryInput[], options?: { keepOpen?: boolean }) => void;
  /** edit mode: receives the updated entry. */
  onSave?: (updated: BudgetEntry) => void;
  /** edit mode: soft-delete (undoable upstream). */
  onDelete?: (id: string) => void;
  /**
   * Category to preselect when the modal opens (Quick Entry widget deep
   * link). Applied only on the closed -> open transition so it never
   * clobbers a selection the user makes while the modal is up.
   */
  initialCategory?: CategoryName;
  assetAccounts?: AssetAccount[];
  customCategories?: CustomCategory[];
  businesses?: Business[];
  people?: Person[];
  /**
   * Every live entry, so a one-off expense can be filed as the actual
   * charge for one of the month's recurring bills ("Applies to bill", see
   * utils/billFulfillment) and a bill being edited can show what its recent
   * actual charges averaged.
   */
  entries?: BudgetEntry[];
  /**
   * add mode: open prefilled as the actual charge for this bill in the given
   * month (the Spending card's "Log actual" action). Applied on the
   * closed -> open edge only, like initialCategory.
   */
  initialBill?: { bill: BudgetEntry; yearMonth: string };
  /**
   * add mode: open already tagged to this business as the given type (the
   * "+ Income" / "+ Expense" actions on a business's line in the Budget
   * tab's income box). Applied on the closed -> open edge only.
   */
  initialBusiness?: { businessId: string; type: BudgetEntryType };
}

let nextLineId = 0;
const createEmptyLine = (): EntryLineDraft => ({
  id: `line-${++nextLineId}`,
  amount: "",
  description: "",
});

// Local calendar month, NOT toISOString().slice(0,7) - the UTC month is
// already "next month" on the evening of the last day for users west of
// UTC, silently defaulting new entries into the wrong month's budget.
const todayYearMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const toYearMonth = (iso: string) => new Date(iso).toISOString().slice(0, 7);

/** Local calendar day, paired with todayYearMonth so "today" is one date. */
const todayDay = () => new Date().getDate();

/**
 * Single source of truth for mapping an entry (or none = add-mode defaults)
 * to the form fields. Feeds the useState initializers, the render-time
 * reset on entry change, and the add-mode reset, so none of the three can
 * drift when a field is added.
 */
interface EntryFormState {
  type: BudgetEntryType;
  category: CategoryName;
  lines: EntryLineDraft[];
  yearMonth: string;
  recurring: boolean;
  recurrenceInterval: RecurrenceInterval;
  /**
   * Day of month. For a one-off it is the date the entry happened (defaults
   * to today - manual entries used to be stamped on the 15th, which broke
   * the date column and the calendar's one-off overlay). For a recurring
   * bill it is the day the bill hits each month.
   */
  entryDay: number;
  paymentUrl: string;
  linkedAccountId: string | undefined;
  /** Savings that is emergency-fund money (BudgetEntry.forEmergencyFund). */
  forEmergencyFund: boolean;
  businessId: string | undefined;
  /** Tenant this income is rent from (BudgetEntry.tenantId). */
  tenantId: string | undefined;
  /** Everyone the expense was for - see utils/entryPeople. [] = unassigned. */
  personIds: string[];
  incomeType: IncomeType | undefined;
  retirementContribution: string;
  taxSetAsideRate: string;
  attachments: EntryAttachment[];
  isPrivate: boolean;
  /**
   * Recurring entry this one-off is the actual for - a bill (expense) or an
   * earner's recurring income (deposit). See BudgetEntry.fulfillsRecurringId.
   */
  fulfillsRecurringId: string | undefined;
  /** Who the money was lent to (BudgetEntry.lentTo); "" = not a loan. */
  lentTo: string;
  /** One-off income that is money back on a purchase (BudgetEntry.refund). */
  refund: boolean;
  /** Recurring income: whose paycheck this is (BudgetEntry.personId on income). */
  earnerId: string | undefined;
  /** Recurring income: paychecks per month behind the estimate (BudgetEntry.payFrequency). */
  payFrequency: PayFrequency;
}

const entryFormState = (entry: BudgetEntry | null): EntryFormState => ({
  type: entry?.type ?? "expense",
  category: entry?.category ?? "Grocery",
  lines: entry
    ? [
        {
          ...createEmptyLine(),
          amount: String(entry.amount),
          description: entry.description ?? "",
        },
      ]
    : [createEmptyLine()],
  yearMonth: entry ? toYearMonth(entry.date) : todayYearMonth(),
  recurring: !!entry?.recurring,
  recurrenceInterval: entry
    ? getRecurrenceInterval(entry)
    : DEFAULT_RECURRENCE_INTERVAL,
  entryDay: entry ? dayOfMonthFromIso(entry.date) : todayDay(),
  paymentUrl: entry?.paymentUrl ?? "",
  linkedAccountId: entry?.linkedAccountId,
  forEmergencyFund: entry?.forEmergencyFund === true,
  businessId: entry?.businessId,
  tenantId: entry?.tenantId,
  personIds: entry ? entryPersonIds(entry) : [],
  incomeType: entry?.incomeType,
  retirementContribution:
    entry?.retirementContribution !== undefined
      ? String(entry.retirementContribution)
      : "",
  taxSetAsideRate:
    entry?.taxSetAsideRate !== undefined
      ? String(entry.taxSetAsideRate)
      : String(DEFAULT_TAX_SET_ASIDE_RATE),
  attachments: entry?.attachments ?? [],
  isPrivate: !!entry?.isPrivate,
  fulfillsRecurringId: entry?.fulfillsRecurringId,
  lentTo: entry?.lentTo ?? "",
  refund: !!entry && isRefundEntry(entry),
  earnerId: entry?.type === "income" ? entry.personId : undefined,
  payFrequency: entry?.payFrequency ?? "monthly",
});

const BudgetEntryModal: React.FC<BudgetEntryModalProps> = ({
  mode,
  visible = false,
  entry = null,
  onClose,
  onAdd,
  onSave,
  onDelete,
  initialCategory,
  assetAccounts = [],
  customCategories = [],
  businesses = [],
  people = [],
  entries = [],
  initialBill,
  initialBusiness,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { formatCurrency } = useCurrency();

  const isEdit = mode === "edit";

  // Seeded from `entry` (via entryFormState - the one field mapping) so a
  // mount mid-edit prefills without an effect pass.
  const [initialForm] = useState(() => entryFormState(entry));
  const [type, setType] = useState<BudgetEntryType>(initialForm.type);
  const [category, setCategory] = useState<CategoryName>(initialForm.category);
  const [lines, setLines] = useState<EntryLineDraft[]>(initialForm.lines);
  const [yearMonth, setYearMonth] = useState(initialForm.yearMonth);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [recurring, setRecurring] = useState(initialForm.recurring);
  const [recurrenceInterval, setRecurrenceInterval] = useState<RecurrenceInterval>(
    initialForm.recurrenceInterval
  );
  const [entryDay, setEntryDay] = useState<number>(
    initialForm.entryDay
  );
  const [paymentUrl, setPaymentUrl] = useState(initialForm.paymentUrl);
  const [linkedAccountId, setLinkedAccountId] = useState<string | undefined>(
    initialForm.linkedAccountId
  );
  const [forEmergencyFund, setForEmergencyFund] = useState(initialForm.forEmergencyFund);
  const [businessId, setBusinessId] = useState<string | undefined>(
    initialForm.businessId
  );
  const [tenantId, setTenantId] = useState<string | undefined>(
    initialForm.tenantId
  );
  // Inline "+ New business" form under the business picker.
  const [newBusinessOpen, setNewBusinessOpen] = useState(false);
  const [newBusinessName, setNewBusinessName] = useState("");
  const [newBusinessError, setNewBusinessError] = useState<string | null>(null);
  const [addingBusiness, setAddingBusiness] = useState(false);
  const [personIds, setPersonIds] = useState<string[]>(initialForm.personIds);
  const [incomeType, setIncomeType] = useState<IncomeType | undefined>(
    initialForm.incomeType
  );
  const [retirementContribution, setRetirementContribution] = useState(
    initialForm.retirementContribution
  );
  const [taxSetAsideRate, setTaxSetAsideRate] = useState(
    initialForm.taxSetAsideRate
  );
  const [isPrivate, setIsPrivate] = useState(initialForm.isPrivate);
  const [fulfillsRecurringId, setFulfillsRecurringId] = useState<string | undefined>(
    initialForm.fulfillsRecurringId
  );
  const [lentTo, setLentTo] = useState(initialForm.lentTo);
  const [refund, setRefund] = useState(initialForm.refund);
  const [earnerId, setEarnerId] = useState<string | undefined>(initialForm.earnerId);
  const [payFrequency, setPayFrequency] = useState<PayFrequency>(initialForm.payFrequency);
  // See the header comment for the attachment lifecycle. Files are written
  // at pick time; newlyStagedIds tracks which ones a cancel may delete.
  const [attachments, setAttachments] = useState<EntryAttachment[]>(
    initialForm.attachments
  );
  const [newlyStagedIds, setNewlyStagedIds] = useState<Set<string>>(new Set());
  // Bumped whenever a staging context ends (submit, save, cancel, entry
  // switch) so a photo import still in flight is discarded by
  // AttachmentSection instead of ghost-staging onto the next entry.
  const [stagingSession, setStagingSession] = useState(0);

  // Edit mode defers the heavy form body until the slide-in animation is
  // done; add mode renders immediately (its defaults are cheap).
  const [ready, setReady] = useState(!isEdit);

  /**
   * Re-fill the form when the edited entry changes. Render-time adjustment
   * (see useValueChanged) so the form updates in one pass instead of an
   * effect-driven second render. Field values come from entryFormState so
   * this block can't drift from the initializers above.
   */
  if (useValueChanged(entry)) {
    if (entry) {
      const next = entryFormState(entry);
      setType(next.type);
      setCategory(next.category);
      setLines(next.lines);
      setYearMonth(next.yearMonth);
      setRecurring(next.recurring);
      setRecurrenceInterval(next.recurrenceInterval);
      setEntryDay(next.entryDay);
      setPaymentUrl(next.paymentUrl);
      setLinkedAccountId(next.linkedAccountId);
      setForEmergencyFund(next.forEmergencyFund);
      setBusinessId(next.businessId);
      setTenantId(next.tenantId);
      setPersonIds(next.personIds);
      setIncomeType(next.incomeType);
      setRetirementContribution(next.retirementContribution);
      setTaxSetAsideRate(next.taxSetAsideRate);
      setAttachments(next.attachments);
      setIsPrivate(next.isPrivate);
      setFulfillsRecurringId(next.fulfillsRecurringId);
      setLentTo(next.lentTo);
      setRefund(next.refund);
      setEarnerId(next.earnerId);
      setPayFrequency(next.payFrequency);
    }
    setNewlyStagedIds(new Set());
    setStagingSession((s) => s + 1);
    if (isEdit) setReady(false);
    setShowMonthPicker(false);
  }

  // Apply the widget-provided category / "Log actual" bill on the
  // closed -> open edge only. Render-time state adjustment (the same
  // pattern as the `entry` sync above) rather than an effect, so the
  // prefilled form paints in one pass with no setState inside an effect.
  if (useValueChanged(visible) && visible) {
    setNewBusinessOpen(false);
    setNewBusinessName("");
    setNewBusinessError(null);
    if (initialCategory) {
      setType("expense");
      setCategory(initialCategory);
    }
    if (initialBill) {
      setType("expense");
      setCategory(initialBill.bill.category);
      setYearMonth(initialBill.yearMonth);
      setRecurring(false);
      setFulfillsRecurringId(initialBill.bill.id);
      setLinkedAccountId(initialBill.bill.linkedAccountId);
      setForEmergencyFund(initialBill.bill.forEmergencyFund === true);
      // The real charge for a business's bill is the business's expense too.
      setBusinessId(initialBill.bill.businessId);
      setLines([
        { ...createEmptyLine(), description: initialBill.bill.description ?? "" },
      ]);
    }
    if (initialBusiness) {
      setType(initialBusiness.type);
      setBusinessId(initialBusiness.businessId);
    }
  }

  const showDayPicker = recurring && type === "expense";
  // "This is a refund" - one-off income only. While on, the entry is money
  // back on a purchase (utils/refunds): it has no paycheck fields, no
  // earner, and is never filed against a recurring income.
  const showRefundToggle = type === "income" && !recurring;
  const isRefund = showRefundToggle && refund;

  // Recurring entries this one-off could be the actual for, in the chosen
  // month: bills for an expense, earners' recurring income for a deposit.
  // Recurring entries can't fulfil another.
  const billCandidates = useMemo(() => {
    if (recurring) return [];
    const amountNum = parseMoneyInput(lines[0]?.amount ?? "") ?? 0;
    return rankBillCandidates(entries, yearMonth, {
      type,
      category,
      amount: amountNum > 0 ? amountNum : undefined,
      excludeId: entry?.id,
      keepId: fulfillsRecurringId,
    });
  }, [category, entries, entry?.id, fulfillsRecurringId, lines, recurring, type, yearMonth]);
  const showBillPicker = billCandidates.length > 0;
  // Only a bill still offered for this month can be saved - a pick left
  // over from a month change or a type flip is dropped at submit.
  const linkedRecurring = showBillPicker
    ? billCandidates.find((bill) => bill.id === fulfillsRecurringId)
    : undefined;
  const effectiveFulfillsRecurringId = isRefund ? undefined : linkedRecurring?.id;
  // Earner's name for an income candidate pill ("Maria · est. $4,000/mo");
  // falls back to the entry's own label when nobody is assigned.
  const personNameById = useMemo(
    () => new Map(people.map((person) => [person.id, person.name])),
    [people]
  );
  const candidateLabel = (bill: BudgetEntry): string =>
    (bill.type === "income" && bill.personId
      ? personNameById.get(bill.personId)
      : undefined) ??
    (bill.description?.trim() || categoryLabel(t, bill.category));
  // Whose paycheck a one-off income is: inherited from the recurring income
  // it is filed against (BudgetEntry.personId on income = the earner).
  const linkedEarnerId = linkedRecurring?.personId;
  const incomePersonIds = useMemo<string[]>(
    () =>
      type !== "income"
        ? []
        : recurring
          ? earnerId
            ? [earnerId]
            : []
          : linkedEarnerId
            ? [linkedEarnerId]
            : [],
    [earnerId, linkedEarnerId, recurring, type]
  );
  const showEarnerPicker =
    type === "income" && recurring && (people.length > 0 || !!earnerId);
  const earnerMissing = !!earnerId && !people.some((p) => p.id === earnerId);

  // "Your last 3 actual charges averaged $X" - only when editing a bill.
  // Nothing changes unless the user taps (see suggestEstimateFromActuals).
  const estimateSuggestion = useMemo(
    () => (isEdit && entry ? suggestEstimateFromActuals(entry, entries) : null),
    [entries, entry, isEdit]
  );

  const showAccountPicker =
    LINKABLE_CATEGORIES.has(category) && assetAccounts.length > 0;

  // Savings can be for anything, so it only counts as the emergency fund when
  // the user says so here. Hidden when the fund is tracked from accounts (the
  // mark would do nothing) and when the entry goes into an account of its own;
  // a mark already on the entry survives an edit made while it is hidden.
  const isUnlinkedSavings =
    type === "expense" &&
    category === "Savings" &&
    !(showAccountPicker && linkedAccountId);
  const showEmergencyFundToggle =
    isUnlinkedSavings && !getEmergencyFundSource(assetAccounts).linked;
  const storedFundMark = entry?.forEmergencyFund;
  const effectiveForEmergencyFund = !isUnlinkedSavings
    ? undefined
    : !showEmergencyFundToggle
      ? storedFundMark
      : forEmergencyFund || (entry && storedFundMark === undefined ? undefined : false);

  // A repeating Savings entry adds up in net worth beside a savings account
  // that probably holds the same money. Linking counts it once.
  const suggestAccountLink =
    isUnlinkedSavings &&
    recurring &&
    assetAccounts.some((account) => account.category === "savings" && !account.deletedAt);

  // Business tagging covers expenses and income (a client's payment is the
  // business's income). The row is always there: with no business yet it
  // is just the "+ New business" pill, so someone entering by hand can
  // start tracking a business from the form instead of having to find
  // Profile -> Businesses first.
  const taggedBusinessMissing =
    !!businessId && !businesses.some((b) => b.id === businessId);
  // A business with income tagged to it is netted (utils/businessProfit):
  // its expenses come out of its profit, not personal spending - the
  // expense hint has to say so.
  const selectedBusinessNetted = useMemo(
    () => !!businessId && incomeTrackedBusinessIds(entries).has(businessId),
    [businessId, entries]
  );

  const { addBusiness } = useBusinesses();

  // Rent from a tenant: offered on income for a business that has tenants
  // (Profile -> Businesses -> Tenants). A tagged one-off is a rent payment
  // and lowers what that tenant owes (utils/tenants).
  const tenantOptions = useMemo(
    () => businessTenants(businesses.find((b) => b.id === businessId)),
    [businessId, businesses]
  );
  const showTenantPicker =
    type === "income" && !isRefund && tenantOptions.length > 0;
  const effectiveTenantId =
    showTenantPicker && tenantOptions.some((option) => option.id === tenantId)
      ? tenantId
      : undefined;

  const closeNewBusiness = useCallback(() => {
    setNewBusinessOpen(false);
    setNewBusinessName("");
    setNewBusinessError(null);
  }, []);

  /** Creates the business and tags this entry to it in one step. */
  const handleCreateBusiness = useCallback(async () => {
    if (addingBusiness) return;
    setAddingBusiness(true);
    setNewBusinessError(null);
    try {
      const knownIds = new Set(businesses.map((b) => b.id));
      const result = await addBusiness(newBusinessName);
      if (result.ok) {
        const created = result.businesses.find((b) => !knownIds.has(b.id));
        if (created) setBusinessId(created.id);
        closeNewBusiness();
      } else {
        setNewBusinessError(result.error);
      }
    } catch {
      // A storage failure must not leave the button stuck disabled.
      setNewBusinessError(t("budget.entry.business.newError"));
    } finally {
      setAddingBusiness(false);
    }
  }, [addBusiness, addingBusiness, businesses, closeNewBusiness, newBusinessName, t]);

  /**
   * Filing an entry against a business's recurring bill or income makes it
   * that business's too - otherwise the actual would land in the personal
   * budget while its estimate sat in the business. Never overrides a
   * business the user already picked.
   */
  const handlePickRecurring = useCallback(
    (id: string | undefined) => {
      setFulfillsRecurringId(id);
      const picked = id
        ? entries.find((candidate) => candidate.id === id)
        : undefined;
      const pickedBusinessId = picked?.businessId;
      if (pickedBusinessId) setBusinessId((prev) => prev ?? pickedBusinessId);
      // The actual takes the repeating entry's place in the emergency fund.
      if (picked?.forEmergencyFund) setForEmergencyFund(true);
      // Recurring rent tagged to a tenant: the deposit is that tenant's
      // payment. Dropped at save if the business ends up different.
      const pickedTenantId = picked?.tenantId;
      if (pickedTenantId) setTenantId((prev) => prev ?? pickedTenantId);
    },
    [entries]
  );

  // People assignment mirrors the business picker (appears once a person
  // exists, must allow untagging a deleted person) except that it's
  // expense-only and MULTI-select: a grocery run is the whole family's.
  const showPersonPicker =
    type === "expense" && (people.length > 0 || personIds.length > 0);
  // "Lent to someone?" - one-off expenses only (a recurring bill is never a
  // loan, and income is the other direction).
  const showLoanField = type === "expense" && !recurring;
  const lentToChips = useMemo(() => {
    const current = normalizeLentTo(lentTo);
    return lentToSuggestions(entries).filter(
      (name) => !current || borrowerKey(name) !== borrowerKey(current)
    );
  }, [entries, lentTo]);
  // Ids that no longer resolve (person deleted): each gets its own
  // "(deleted person)" pill so it stays visible and can be untagged.
  const missingPersonIds = useMemo(
    () => personIds.filter((id) => !people.some((p) => p.id === id)),
    [personIds, people]
  );
  const togglePerson = useCallback((id: string) => {
    setPersonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const validLineCount = useMemo(
    () => lines.filter((line) => (parseMoneyInput(line.amount) ?? 0) > 0).length,
    [lines]
  );

  const isValid = validLineCount > 0;

  // Live "set aside $X for taxes" preview for 1099 income - the sum of the
  // valid lines times the entered rate (each saved entry carries the rate,
  // so the per-entry math downstream matches this total).
  const taxSetAsidePreview = useMemo(() => {
    if (type !== "income" || incomeType !== "1099") return 0;
    const total = lines.reduce((sum, line) => {
      const amountNum = parseMoneyInput(line.amount) ?? 0;
      return amountNum > 0 ? sum + amountNum : sum;
    }, 0);
    const rate = clampTaxSetAsideRate(parseMoneyInput(taxSetAsideRate) ?? 0);
    return Math.round(total * rate) / 100;
  }, [incomeType, lines, taxSetAsideRate, type]);

  const updateLine = useCallback(
    (lineId: string, patch: Partial<Pick<EntryLineDraft, "amount" | "description">>) => {
      setLines((prev) =>
        prev.map((line) => (line.id === lineId ? { ...line, ...patch } : line))
      );
    },
    []
  );

  const addLine = useCallback(() => {
    setLines((prev) => [...prev, createEmptyLine()]);
  }, []);

  const removeLine = useCallback((lineId: string) => {
    setLines((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((line) => line.id !== lineId);
    });
  }, []);

  /** Add-mode reset to defaults (submit and cancel both go through it). */
  const reset = useCallback(() => {
    const next = entryFormState(null);
    setType(next.type);
    setCategory(next.category);
    setLines(next.lines);
    setYearMonth(next.yearMonth);
    setShowMonthPicker(false);
    setRecurring(next.recurring);
    setRecurrenceInterval(next.recurrenceInterval);
    setEntryDay(next.entryDay);
    setPaymentUrl(next.paymentUrl);
    setLinkedAccountId(next.linkedAccountId);
    setForEmergencyFund(next.forEmergencyFund);
    setBusinessId(next.businessId);
    setTenantId(next.tenantId);
    setPersonIds(next.personIds);
    setIncomeType(next.incomeType);
    setRetirementContribution(next.retirementContribution);
    setTaxSetAsideRate(next.taxSetAsideRate);
    setIsPrivate(next.isPrivate);
    setFulfillsRecurringId(next.fulfillsRecurringId);
    setLentTo(next.lentTo);
    setRefund(next.refund);
    setEarnerId(next.earnerId);
    setPayFrequency(next.payFrequency);
    // Deliberately does NOT delete staged photo files - submit commits them
    // to the saved entry, so only the cancel path (handleCancel) deletes.
    setAttachments([]);
    setNewlyStagedIds(new Set());
    setStagingSession((s) => s + 1);
  }, []);

  /**
   * What past entries teach the form (utils/entryMemory): recent
   * descriptions as chips, and the category a known description belongs
   * to. Add mode only - an edit already has its description.
   */
  const descriptionMemory = useMemo(
    () => (isEdit ? [] : buildDescriptionMemory(entries)),
    [entries, isEdit]
  );

  const handleDescriptionChange = useCallback(
    (lineId: string, text: string) => {
      updateLine(lineId, { description: text });
      // A description the form has seen before switches to its category
      // (exact match only - a prefix is still being typed).
      const known = categoryForDescription(descriptionMemory, type, text);
      if (known && known !== category) setCategory(known);
    },
    [category, descriptionMemory, type, updateLine]
  );

  const submitAdd = useCallback((keepOpen: boolean) => {
    if (!onAdd) return;
    const entryDate = buildEntryDateISO(yearMonth, entryDay);
    const normalizedPaymentUrl = showDayPicker
      ? normalizePaymentUrl(paymentUrl) ?? undefined
      : undefined;

    const entryIncomeType = type === "income" && !isRefund ? incomeType : undefined;
    const contributionNum = parseMoneyInput(retirementContribution) ?? 0;
    const entryTaxSetAsideRate =
      entryIncomeType === "1099"
        ? clampTaxSetAsideRate(parseMoneyInput(taxSetAsideRate) ?? 0)
        : undefined;

    const payloads: NewBudgetEntryInput[] = [];
    for (const line of lines) {
      const amountNum = parseMoneyInput(line.amount) ?? 0;
      // A blank extra line parses to 0 and is skipped: it must not become an
      // entry, and it must not steal the payloads[0] attachments slot below.
      if (!(amountNum > 0)) continue;

      payloads.push({
        type,
        category,
        amount: amountNum,
        description: line.description.trim() || undefined,
        date: entryDate,
        recurring: recurring || undefined,
        recurrenceInterval: recurring ? recurrenceInterval : undefined,
        paymentUrl: normalizedPaymentUrl,
        linkedAccountId: showAccountPicker ? linkedAccountId : undefined,
        forEmergencyFund: effectiveForEmergencyFund,
        businessId,
        tenantId: effectiveTenantId,
        ...personAssignmentFields(
          type === "expense"
            ? (showPersonPicker ? personIds : [])
            : isRefund
              ? []
              : incomePersonIds
        ),
        refund: isRefund || undefined,
        incomeType: entryIncomeType,
        taxSetAsideRate: entryTaxSetAsideRate,
        isPrivate: isPrivate || undefined,
        fulfillsRecurringId: effectiveFulfillsRecurringId,
        payFrequency: type === "income" && recurring ? payFrequency : undefined,
        lentTo: showLoanField ? normalizeLentTo(lentTo) : undefined,
        // Photos land on the FIRST valid line (the UI hints at this when
        // multiple lines are open).
        attachments: undefined,
      });
    }

    if (payloads.length === 0) return;
    if (attachments.length > 0) {
      payloads[0] = { ...payloads[0], attachments };
    }
    // Like photos, the 401(k) contribution lands on the FIRST valid line -
    // it was withheld once from one paycheck, so duplicating it across
    // extra lines would double-count the monthly rollup.
    if (entryIncomeType === "w2" && contributionNum > 0) {
      payloads[0] = { ...payloads[0], retirementContribution: contributionNum };
    }

    onAdd(payloads, { keepOpen });
    if (keepOpen) {
      // Next receipt: same category, date and tags; fresh amounts and
      // photos (the staged ones were just committed to the saved entry).
      setLines([createEmptyLine()]);
      setAttachments([]);
      setNewlyStagedIds(new Set());
      setStagingSession((s) => s + 1);
    } else {
      reset();
    }
  }, [
    attachments,
    businessId,
    category,
    effectiveForEmergencyFund,
    effectiveFulfillsRecurringId,
    effectiveTenantId,
    incomePersonIds,
    incomeType,
    isPrivate,
    isRefund,
    lentTo,
    lines,
    linkedAccountId,
    onAdd,
    payFrequency,
    paymentUrl,
    personIds,
    recurring,
    entryDay,
    recurrenceInterval,
    reset,
    showLoanField,
    retirementContribution,
    showAccountPicker,
    showDayPicker,
    showPersonPicker,
    taxSetAsideRate,
    type,
    yearMonth,
  ]);

  const handleAddSubmit = useCallback(() => submitAdd(false), [submitAdd]);
  const handleAddAnother = useCallback(() => submitAdd(true), [submitAdd]);

  const handleEditSave = useCallback(() => {
    if (!entry || !onSave || !isValid) return;
    const line = lines[0];
    const amountNum = parseMoneyInput(line?.amount ?? "") ?? 0;
    if (!(amountNum > 0)) return;

    const entryIncomeType = type === "income" && !isRefund ? incomeType : undefined;
    const contributionNum = parseMoneyInput(retirementContribution) ?? 0;
    const editLentTo = showLoanField ? normalizeLentTo(lentTo) : undefined;

    onSave({
      ...entry,
      type,
      category,
      amount: amountNum,
      description: line.description.trim() || undefined,
      date: buildEntryDateISO(yearMonth, entryDay),
      recurring: recurring || undefined,
      recurrenceInterval: recurring ? recurrenceInterval : undefined,
      paymentUrl: showDayPicker
        ? normalizePaymentUrl(paymentUrl) ?? undefined
        : undefined,
      linkedAccountId: showAccountPicker ? linkedAccountId : undefined,
      forEmergencyFund: effectiveForEmergencyFund,
      // Kept across a type flip: income belongs to a business too.
      businessId,
      // Income only, and only a tenant of the picked business.
      tenantId: effectiveTenantId,
      // Expenses: who spent it. Income: the earner (or the earner of the
      // recurring income this deposit is filed against).
      ...personAssignmentFields(
        type === "expense" ? personIds : isRefund ? [] : incomePersonIds
      ),
      // Cleared when the type flips to expense or the entry turns recurring.
      refund: isRefund || undefined,
      payFrequency: type === "income" && recurring ? payFrequency : undefined,
      // Cleared when the type flips to expense or the income type changes.
      incomeType: entryIncomeType,
      retirementContribution:
        entryIncomeType === "w2" && contributionNum > 0
          ? contributionNum
          : undefined,
      taxSetAsideRate:
        entryIncomeType === "1099"
          ? clampTaxSetAsideRate(parseMoneyInput(taxSetAsideRate) ?? 0)
          : undefined,
      attachments: attachments.length > 0 ? attachments : undefined,
      isPrivate: isPrivate || undefined,
      fulfillsRecurringId: effectiveFulfillsRecurringId,
      // Clearing the borrower also drops the payments logged against the
      // loan - they have nothing to be "against" any more.
      lentTo: editLentTo,
      loanRepayments: editLentTo ? entry.loanRepayments : undefined,
      updatedAt: new Date().toISOString(),
    });

    // Save confirmed. Removed photos' files are intentionally NOT deleted
    // here: the Undo toast can restore the pre-edit entry (and the parent's
    // persist is async and may still fail) - the orphan sweep collects the
    // files once no entry references them. Newly staged photos now belong
    // to the saved entry and must not be deleted by any later cancel path.
    setNewlyStagedIds(new Set());
    setStagingSession((s) => s + 1);
  }, [
    attachments,
    businessId,
    category,
    effectiveForEmergencyFund,
    effectiveFulfillsRecurringId,
    effectiveTenantId,
    entry,
    incomePersonIds,
    incomeType,
    isPrivate,
    isRefund,
    isValid,
    lentTo,
    lines,
    linkedAccountId,
    onSave,
    payFrequency,
    paymentUrl,
    personIds,
    recurring,
    entryDay,
    recurrenceInterval,
    retirementContribution,
    showAccountPicker,
    showDayPicker,
    showLoanField,
    taxSetAsideRate,
    type,
    yearMonth,
  ]);

  /**
   * Cancel/dismiss path: delete only the files added THIS session; photos
   * removed from the strip keep their files (the entry still references
   * them - Cancel restored the reference). In add mode every staged photo
   * is "added this session", so this deletes them all - the entry they
   * would have belonged to was never created.
   */
  const handleCancel = useCallback(() => {
    if (newlyStagedIds.size > 0) {
      void deleteAttachmentFiles(Array.from(newlyStagedIds));
      setNewlyStagedIds(new Set());
    }
    if (isEdit) {
      setStagingSession((s) => s + 1);
    } else {
      reset();
    }
    onClose();
  }, [isEdit, newlyStagedIds, onClose, reset]);

  const handleAttachmentAdd = useCallback((attachment: EntryAttachment) => {
    setAttachments((prev) => [...prev, attachment]);
    setNewlyStagedIds((prev) => new Set(prev).add(attachment.id));
  }, []);

  const handleAttachmentRemove = useCallback(
    (id: string) => {
      setAttachments((prev) => prev.filter((a) => a.id !== id));
      if (newlyStagedIds.has(id)) {
        // Added this session and removed again - the file is ours alone.
        void deleteAttachmentFiles([id]);
        setNewlyStagedIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
      // Pre-existing photo: only the reference goes (on Save). The files
      // stay so the Undo toast can restore them; the orphan sweep collects
      // them once no live/tombstoned entry references the id.
    },
    [newlyStagedIds]
  );

  const handleDelete = useCallback(() => {
    if (!entry || !onDelete) return;
    // Photos staged this session were never saved onto any entry - clean
    // them up like Cancel does. The entry's own photos stay (the delete is
    // soft and undoable).
    if (newlyStagedIds.size > 0) {
      void deleteAttachmentFiles(Array.from(newlyStagedIds));
      setNewlyStagedIds(new Set());
    }
    setStagingSession((s) => s + 1);
    onDelete(entry.id);
  }, [entry, newlyStagedIds, onDelete]);

  const handleShow = useCallback(() => {
    if (!isEdit) return;
    InteractionManager.runAfterInteractions(() => {
      setReady(true);
    });
  }, [isEdit]);

  const addButtonLabel = t("budget.entry.add.submit", { count: Math.max(validLineCount, 1) });

  if (isEdit && !entry) return null;

  const formBody = (
    <>
      <View style={styles.field}>
        <Text style={styles.label}>{t("budget.entry.type.label")}</Text>
        <View style={styles.typeRow}>
          {(["expense", "income"] as const).map((entryType) => (
            <TouchableOpacity
              key={entryType}
              style={[
                styles.typeButton,
                type === entryType && styles.typeButtonActive,
                type === entryType && {
                  borderColor:
                    entryType === "expense" ? colors.warning : colors.success,
                },
              ]}
              onPress={() => setType(entryType)}
            >
              <Text
                style={[
                  styles.typeText,
                  type === entryType && {
                    color: entryType === "expense" ? colors.warning : colors.success,
                  },
                ]}
              >
                {entryType === "expense" ? t("budget.entry.type.expense") : t("budget.entry.type.income")}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {showRefundToggle && (
        <TouchableOpacity
          style={styles.recurringRow}
          onPress={() => setRefund((prev) => !prev)}
          activeOpacity={0.7}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: refund }}
          accessibilityLabel={t("budget.entry.refund.label")}
        >
          <View
            style={[
              styles.recurringToggle,
              refund && {
                backgroundColor: colors.accent,
                borderColor: colors.accent,
              },
            ]}
          >
            {refund && <Text style={styles.recurringCheck}>✓</Text>}
          </View>
          <View style={styles.recurringTextWrap}>
            <Text style={styles.recurringLabel}>{t("budget.entry.refund.label")}</Text>
            <Text style={styles.recurringHint}>{t("budget.entry.refund.hint")}</Text>
          </View>
        </TouchableOpacity>
      )}

      {type === "income" && !isRefund && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.incomeType.label")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.incomeType.hint")}</Text>
          <View style={styles.categoryWrap}>
            {INCOME_TYPE_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.key}
                style={[
                  styles.categoryPill,
                  incomeType === opt.value && styles.categoryPillActive,
                ]}
                onPress={() => setIncomeType(opt.value)}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    incomeType === opt.value && styles.categoryPillTextActive,
                  ]}
                >
                  {t(`budget.entry.incomeType.options.${opt.key}`)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {type === "income" && !isRefund && incomeType === "w2" && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.retirement.label")}</Text>
          <Text style={styles.accountPickerHint}>
            {isEdit
              ? t("budget.entry.retirement.hintEdit")
              : t("budget.entry.retirement.hintAdd")}
          </Text>
          <TextInput
            style={styles.input}
            placeholder={t("budget.entry.amount.placeholder")}
            placeholderTextColor={colors.textMuted}
            value={retirementContribution}
            onChangeText={setRetirementContribution}
            keyboardType="decimal-pad"
          />
          {validLineCount > 1 && (parseMoneyInput(retirementContribution) ?? 0) > 0 && (
            <Text style={styles.linesHint}>{t("budget.entry.retirement.firstLineNote")}</Text>
          )}
        </View>
      )}

      {type === "income" && !isRefund && incomeType === "1099" && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.taxSetAside.label")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.taxSetAside.hint")}</Text>
          <TextInput
            style={styles.input}
            placeholder={String(DEFAULT_TAX_SET_ASIDE_RATE)}
            placeholderTextColor={colors.textMuted}
            value={taxSetAsideRate}
            onChangeText={setTaxSetAsideRate}
            keyboardType="decimal-pad"
            maxLength={5}
          />
          {taxSetAsidePreview > 0 && (
            <Text style={[styles.helperText, { color: colors.success }]}>
              {t("budget.entry.taxSetAside.preview", { amount: formatCurrency(taxSetAsidePreview) })}
            </Text>
          )}
        </View>
      )}

      <View style={styles.field}>
        <Text style={styles.label}>{t("budget.entry.category.label")}</Text>
        <CategoryPillPicker
          value={category}
          onChange={setCategory}
          customCategories={customCategories}
          pinCurrentValue={isEdit}
          allowCreate
        />
      </View>

      {isEdit ? (
        <>
          <View style={styles.field}>
            <Text style={styles.label}>{t("budget.entry.amount.label")}</Text>
            <TextInput
              style={styles.input}
              placeholder={t("budget.entry.amount.placeholder")}
              placeholderTextColor={colors.textMuted}
              value={lines[0]?.amount ?? ""}
              onChangeText={(text) =>
                lines[0] && updateLine(lines[0].id, { amount: text })
              }
              keyboardType="decimal-pad"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{t("budget.entry.amount.descriptionLabel")}</Text>
            <TextInput
              style={styles.input}
              placeholder={t("budget.entry.amount.descriptionPlaceholder")}
              placeholderTextColor={colors.textMuted}
              value={lines[0]?.description ?? ""}
              onChangeText={(text) =>
                lines[0] && updateLine(lines[0].id, { description: text })
              }
              maxLength={100}
            />
          </View>
          {estimateSuggestion && (
            <View style={styles.estimateHintRow}>
              <Text style={styles.linesHint}>
                {t(
                  type === "income"
                    ? "budget.entry.estimate.hintIncome"
                    : "budget.entry.estimate.hint",
                  {
                    count: estimateSuggestion.count,
                    average: formatCurrency(estimateSuggestion.average),
                  }
                )}
              </Text>
              <TouchableOpacity
                style={styles.estimateHintButton}
                onPress={() =>
                  lines[0] &&
                  updateLine(lines[0].id, {
                    amount: String(estimateSuggestion.average),
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={t("budget.entry.estimate.useA11y", {
                  average: formatCurrency(estimateSuggestion.average),
                })}
              >
                <Text style={styles.estimateHintButtonText}>
                  {t("budget.entry.estimate.use", {
                    average: formatCurrency(estimateSuggestion.average),
                  })}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      ) : (
        <View style={styles.field}>
          <View style={styles.linesHeader}>
            <Text style={styles.label}>{t("budget.entry.lines.label")}</Text>
            <TouchableOpacity
              style={styles.addLineButton}
              onPress={addLine}
              accessibilityLabel={t("budget.entry.lines.addA11y")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.addLineButtonText}>+</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.linesHint}>{t("budget.entry.lines.hint")}</Text>
          {lines.map((line, index) => (
            <View key={line.id} style={styles.lineCard}>
              <View style={styles.lineCardHeader}>
                <Text style={styles.lineCardLabel}>
                  {lines.length > 1
                    ? t("budget.entry.lines.lineTitle", { index: index + 1 })
                    : t("budget.entry.lines.singleTitle")}
                </Text>
                {lines.length > 1 ? (
                  <TouchableOpacity
                    onPress={() => removeLine(line.id)}
                    accessibilityLabel={t("budget.entry.lines.removeA11y", { index: index + 1 })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.removeLineText}>×</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <TextInput
                style={styles.input}
                placeholder={t("budget.entry.amount.placeholder")}
                placeholderTextColor={colors.textMuted}
                value={line.amount}
                onChangeText={(text) => updateLine(line.id, { amount: text })}
                keyboardType="decimal-pad"
              />
              <TextInput
                style={[styles.input, styles.lineDescriptionInput]}
                placeholder={t("budget.entry.amount.descriptionLinePlaceholder")}
                placeholderTextColor={colors.textMuted}
                value={line.description}
                onChangeText={(text) => handleDescriptionChange(line.id, text)}
                maxLength={100}
              />
              {(() => {
                const chips = suggestDescriptions(descriptionMemory, {
                  type,
                  category,
                  query: line.description,
                });
                if (chips.length === 0) return null;
                return (
                  <View style={styles.suggestionRow}>
                    {chips.map((chip) => (
                      <TouchableOpacity
                        key={`${chip.category}:${chip.description}`}
                        style={styles.suggestionChip}
                        onPress={() => {
                          updateLine(line.id, { description: chip.description });
                          if (chip.category !== category) setCategory(chip.category);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={
                          chip.category !== category
                            ? t("budget.entry.suggestions.useInCategoryA11y", {
                                description: chip.description,
                                category: categoryLabel(t, chip.category),
                              })
                            : t("budget.entry.suggestions.useA11y", {
                                description: chip.description,
                              })
                        }
                      >
                        <Text style={styles.suggestionChipText}>
                          {chip.description}
                          {chip.category !== category ? (
                            <Text style={styles.suggestionChipMeta}>
                              {" · "}
                              {categoryLabel(t, chip.category)}
                            </Text>
                          ) : null}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                );
              })()}
            </View>
          ))}
        </View>
      )}

      <View style={styles.field}>
        <Text style={styles.label}>
          {recurring ? t("budget.entry.date.startMonthLabel") : t("budget.entry.date.monthLabel")}
        </Text>
        <TouchableOpacity
          style={styles.input}
          onPress={() => setShowMonthPicker(true)}
        >
          <Text style={{ color: colors.text, fontSize: 15 }}>
            {formatYearMonthLabel(yearMonth)}
          </Text>
        </TouchableOpacity>
      </View>

      {!recurring && (
        <View style={styles.field}>
          <View style={styles.linesHeader}>
            <Text style={styles.label}>{t("budget.entry.date.dayLabel")}</Text>
            {(yearMonth !== todayYearMonth() || entryDay !== todayDay()) && (
              <TouchableOpacity
                style={styles.estimateHintButton}
                onPress={() => {
                  setYearMonth(todayYearMonth());
                  setEntryDay(todayDay());
                }}
                accessibilityRole="button"
                accessibilityLabel={t("budget.entry.date.todayA11y")}
              >
                <Text style={styles.estimateHintButtonText}>{t("budget.entry.date.today")}</Text>
              </TouchableOpacity>
            )}
          </View>
          {/* A real calendar, not a numbered strip, so "Tuesday the 8th"
              is one glance. Shared with the recurring day picker below,
              the debt form and the Bill Calendar (MonthDayCalendar). */}
          <MonthDayCalendar
            yearMonth={yearMonth}
            mode="date"
            selectedDay={entryDay}
            onSelectDay={setEntryDay}
          />
        </View>
      )}

      {showBillPicker && type === "expense" && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.bill.label")}</Text>
          <TagPillPicker
            options={billCandidates.map((bill) => ({
              id: bill.id,
              name: t("budget.entry.bill.option", {
                name: candidateLabel(bill),
                amount: formatCurrency(bill.amount),
              }),
            }))}
            value={fulfillsRecurringId}
            onChange={handlePickRecurring}
            noneLabel={t("budget.entry.bill.none")}
            glyph="🧾"
          />
          <Text style={styles.linesHint}>{t("budget.entry.bill.hint")}</Text>
        </View>
      )}

      {/* A deposit is one of this month's paychecks for an earner: pick whose,
          and their monthly estimate shrinks by this paycheck's share (see
          utils/billFulfillment) instead of being counted twice. */}
      {showBillPicker && type === "income" && !isRefund && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.paycheck.label")}</Text>
          <TagPillPicker
            options={billCandidates.map((bill) => ({
              id: bill.id,
              name: t("budget.entry.paycheck.option", {
                name: candidateLabel(bill),
                amount: formatCurrency(bill.amount),
              }),
            }))}
            value={fulfillsRecurringId}
            onChange={handlePickRecurring}
            noneLabel={t("budget.entry.paycheck.none")}
            glyph="👤"
          />
          <Text style={styles.linesHint}>{t("budget.entry.paycheck.hint")}</Text>
        </View>
      )}

      <TouchableOpacity
        style={styles.recurringRow}
        onPress={() => setRecurring((prev) => !prev)}
        activeOpacity={0.7}
      >
        <View
          style={[
            styles.recurringToggle,
            recurring && {
              backgroundColor: colors.accent,
              borderColor: colors.accent,
            },
          ]}
        >
          {recurring && <Text style={styles.recurringCheck}>✓</Text>}
        </View>
        <View style={styles.recurringTextWrap}>
          <Text style={styles.recurringLabel}>{t("budget.entry.recurring.label")}</Text>
          <Text style={styles.recurringHint}>{t("budget.entry.recurring.hint")}</Text>
        </View>
      </TouchableOpacity>

      {showEmergencyFundToggle && (
        <TouchableOpacity
          style={styles.recurringRow}
          onPress={() => setForEmergencyFund((prev) => !prev)}
          activeOpacity={0.7}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: forEmergencyFund }}
        >
          <View
            style={[
              styles.recurringToggle,
              forEmergencyFund && {
                backgroundColor: colors.accent,
                borderColor: colors.accent,
              },
            ]}
          >
            {forEmergencyFund && <Text style={styles.recurringCheck}>✓</Text>}
          </View>
          <View style={styles.recurringTextWrap}>
            <Text style={styles.recurringLabel}>{t("budget.entry.emergencyFund.label")}</Text>
            <Text style={styles.recurringHint}>{t("budget.entry.emergencyFund.hint")}</Text>
          </View>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={styles.recurringRow}
        onPress={() => setIsPrivate((prev) => !prev)}
        activeOpacity={0.7}
      >
        <View
          style={[
            styles.recurringToggle,
            isPrivate && {
              backgroundColor: colors.accent,
              borderColor: colors.accent,
            },
          ]}
        >
          {isPrivate && <Text style={styles.recurringCheck}>✓</Text>}
        </View>
        <View style={styles.recurringTextWrap}>
          <Text style={styles.recurringLabel}>{t("budget.entry.privacy.label")}</Text>
          <Text style={styles.recurringHint}>
            {t("budget.entry.privacy.hint")}
            {isEdit && !entry?.isPrivate && isPrivate
              ? t("budget.entry.privacy.alreadySyncedNote")
              : ""}
          </Text>
        </View>
      </TouchableOpacity>

      {showLoanField && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.loan.label")}</Text>
          <Text style={styles.accountPickerHint}>
            {t("budget.entry.loan.hint")}
            {isEdit && entry?.lentTo && (entry.loanRepayments?.length ?? 0) > 0
              ? t("budget.entry.loan.clearNote")
              : ""}
          </Text>
          <TextInput
            style={styles.input}
            value={lentTo}
            onChangeText={setLentTo}
            placeholder={t("budget.entry.loan.placeholder")}
            placeholderTextColor={colors.textMuted}
            maxLength={LENT_TO_MAX_LENGTH}
            autoCapitalize="words"
            returnKeyType="done"
          />
          {lentToChips.length > 0 && (
            <View style={styles.suggestionRow}>
              {lentToChips.map((name) => (
                <TouchableOpacity
                  key={name}
                  style={styles.suggestionChip}
                  onPress={() => setLentTo(name)}
                  accessibilityRole="button"
                  accessibilityLabel={t("budget.entry.loan.chipA11y", { name })}
                >
                  <Text style={styles.suggestionChipText}>🤝 {name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}

      {recurring && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.recurring.frequencyLabel")}</Text>
          <View style={styles.categoryWrap}>
            {RECURRENCE_INTERVAL_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                style={[
                  styles.categoryPill,
                  recurrenceInterval === opt.value && styles.categoryPillActive,
                ]}
                onPress={() => setRecurrenceInterval(opt.value)}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    recurrenceInterval === opt.value &&
                      styles.categoryPillTextActive,
                  ]}
                >
                  {(() => {
                    const key = FREQUENCY_KEYS[opt.value];
                    return key ? t(`budget.entry.recurring.frequency.${key}`) : opt.label;
                  })()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* Recurring income = an earner's monthly estimate: whose, and how many
          paychecks make it up (utils/billFulfillment.expectedPaychecksInMonth). */}
      {showEarnerPicker && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.earner.label")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.earner.hint")}</Text>
          <TagPillPicker
            options={people}
            value={earnerId}
            onChange={setEarnerId}
            noneLabel={t("budget.entry.earner.unassigned")}
            glyph="👤"
            deletedLabel={earnerMissing ? t("budget.entry.earner.deleted") : undefined}
          />
        </View>
      )}

      {recurring && type === "income" && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.payFrequency.label")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.payFrequency.hint")}</Text>
          <View style={styles.categoryWrap}>
            {PAY_FREQUENCIES.map((frequency) => (
              <TouchableOpacity
                key={frequency}
                style={[
                  styles.categoryPill,
                  payFrequency === frequency && styles.categoryPillActive,
                ]}
                onPress={() => setPayFrequency(frequency)}
                accessibilityRole="button"
                accessibilityState={{ selected: payFrequency === frequency }}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    payFrequency === frequency && styles.categoryPillTextActive,
                  ]}
                >
                  {t(`budget.cards.paycheck.frequency.${frequency}`)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {showDayPicker && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.recurring.payUrlLabel")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.recurring.payUrlHint")}</Text>
          <TextInput
            style={styles.input}
            placeholder={t("budget.entry.recurring.payUrlPlaceholder")}
            placeholderTextColor={colors.textMuted}
            value={paymentUrl}
            onChangeText={setPaymentUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={512}
          />
        </View>
      )}

      {showDayPicker && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.recurring.dayOfMonthLabel")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.recurring.dayOfMonthHint")}</Text>
          {/* Laid out on the start month's weekdays; 29-31 stay pickable
              (dimmed in a short month) since the recurrence clamps them. */}
          <MonthDayCalendar
            yearMonth={yearMonth}
            mode="dayOfMonth"
            selectedDay={entryDay}
            onSelectDay={setEntryDay}
          />
        </View>
      )}

      {showAccountPicker && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.account.label")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.account.hint")}</Text>
          {suggestAccountLink && (
            <Text style={styles.accountLinkTip}>
              {t("budget.entry.account.linkTip")}
              {showEmergencyFundToggle && forEmergencyFund
                ? ` ${t("budget.entry.account.linkTipFund")}`
                : ""}
            </Text>
          )}
          <View style={styles.categoryWrap}>
            <TouchableOpacity
              style={[
                styles.categoryPill,
                !linkedAccountId && styles.categoryPillActive,
              ]}
              onPress={() => setLinkedAccountId(undefined)}
            >
              <Text
                style={[
                  styles.categoryPillText,
                  !linkedAccountId && styles.categoryPillTextActive,
                ]}
              >
                {t("budget.entry.account.none")}
              </Text>
            </TouchableOpacity>
            {assetAccounts.map((account) => (
              <TouchableOpacity
                key={account.id}
                style={[
                  styles.categoryPill,
                  linkedAccountId === account.id && styles.categoryPillActive,
                ]}
                onPress={() => setLinkedAccountId(account.id)}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    linkedAccountId === account.id && styles.categoryPillTextActive,
                  ]}
                >
                  {account.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.business.label")}</Text>
          <Text style={styles.accountPickerHint}>
            {businesses.length === 0 && !businessId
              ? t("budget.entry.business.hintNone")
              : type === "income"
                ? t("budget.entry.business.hintIncome")
                : selectedBusinessNetted
                  ? t("budget.entry.business.hintNetted")
                  : isEdit
                    ? t("budget.entry.business.hintEdit")
                    : t("budget.entry.business.hintAdd")}
          </Text>
          <View style={styles.categoryWrap}>
            {(businesses.length > 0 || !!businessId) && (
            <TouchableOpacity
              style={[styles.categoryPill, !businessId && styles.categoryPillActive]}
              onPress={() => setBusinessId(undefined)}
            >
              <Text
                style={[
                  styles.categoryPillText,
                  !businessId && styles.categoryPillTextActive,
                ]}
              >
                {t("budget.entry.business.personal")}
              </Text>
            </TouchableOpacity>
            )}
            {businesses.map((business) => (
              <TouchableOpacity
                key={business.id}
                style={[
                  styles.categoryPill,
                  businessId === business.id && styles.categoryPillActive,
                ]}
                onPress={() => setBusinessId(business.id)}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    businessId === business.id && styles.categoryPillTextActive,
                  ]}
                >
                  💼 {business.name}
                </Text>
              </TouchableOpacity>
            ))}
            {taggedBusinessMissing && (
              <TouchableOpacity
                style={[styles.categoryPill, styles.categoryPillActive]}
                onPress={() => setBusinessId(undefined)}
              >
                <Text style={[styles.categoryPillText, styles.categoryPillTextActive]}>
                  {t("budget.entry.business.deleted")}
                </Text>
              </TouchableOpacity>
            )}
            {!newBusinessOpen && (
              <TouchableOpacity
                style={styles.categoryPill}
                onPress={() => setNewBusinessOpen(true)}
                accessibilityRole="button"
              >
                <Text style={styles.categoryPillText}>
                  {t("budget.entry.business.new")}
                </Text>
              </TouchableOpacity>
            )}
          </View>
          {newBusinessOpen && (
            <>
              <TextInput
                style={styles.input}
                placeholder={t("budget.entry.business.newPlaceholder")}
                placeholderTextColor={colors.textMuted}
                value={newBusinessName}
                onChangeText={setNewBusinessName}
                autoFocus
                maxLength={60}
                returnKeyType="done"
                onSubmitEditing={() => void handleCreateBusiness()}
              />
              {newBusinessError ? (
                <Text style={[styles.accountPickerHint, { color: colors.danger }]}>
                  {newBusinessError}
                </Text>
              ) : null}
              <View style={styles.categoryWrap}>
                <TouchableOpacity
                  style={[styles.categoryPill, styles.categoryPillActive]}
                  onPress={() => void handleCreateBusiness()}
                  disabled={addingBusiness || newBusinessName.trim().length === 0}
                  accessibilityRole="button"
                >
                  <Text style={[styles.categoryPillText, styles.categoryPillTextActive]}>
                    {t("budget.entry.business.newAdd")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.categoryPill}
                  onPress={closeNewBusiness}
                  accessibilityRole="button"
                >
                  <Text style={styles.categoryPillText}>
                    {t("budget.entry.business.newCancel")}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
          {showTenantPicker && (
            <>
              <Text style={styles.label}>{t("budget.entry.tenant.label")}</Text>
              <Text style={styles.accountPickerHint}>
                {recurring
                  ? t("budget.entry.tenant.hintRecurring")
                  : t("budget.entry.tenant.hint")}
              </Text>
              <TagPillPicker
                options={tenantOptions}
                value={effectiveTenantId}
                onChange={setTenantId}
                noneLabel={t("budget.entry.tenant.none")}
                glyph="🔑"
              />
            </>
          )}
        </View>

      {showPersonPicker && (
        <View style={styles.field}>
          <Text style={styles.label}>{t("budget.entry.people.label")}</Text>
          <Text style={styles.accountPickerHint}>{t("budget.entry.people.hint")}</Text>
          <View style={styles.categoryWrap}>
            <TouchableOpacity
              style={[
                styles.categoryPill,
                personIds.length === 0 && styles.categoryPillActive,
              ]}
              onPress={() => setPersonIds([])}
            >
              <Text
                style={[
                  styles.categoryPillText,
                  personIds.length === 0 && styles.categoryPillTextActive,
                ]}
              >
                {t("budget.entry.people.unassigned")}
              </Text>
            </TouchableOpacity>
            {people.map((person) => {
              const active = personIds.includes(person.id);
              return (
                <TouchableOpacity
                  key={person.id}
                  style={[styles.categoryPill, active && styles.categoryPillActive]}
                  onPress={() => togglePerson(person.id)}
                >
                  <Text
                    style={[
                      styles.categoryPillText,
                      active && styles.categoryPillTextActive,
                    ]}
                  >
                    {active ? "✓ " : ""}👤 {person.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {missingPersonIds.map((id) => (
              <TouchableOpacity
                key={id}
                style={[styles.categoryPill, styles.categoryPillActive]}
                onPress={() => togglePerson(id)}
              >
                <Text style={[styles.categoryPillText, styles.categoryPillTextActive]}>
                  {t("budget.entry.people.deleted")}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      <AttachmentSection
        attachments={attachments}
        stagingSession={stagingSession}
        onAdd={handleAttachmentAdd}
        onRemove={handleAttachmentRemove}
      />
      {!isEdit && attachments.length > 0 && validLineCount > 1 && (
        <Text style={styles.linesHint}>{t("budget.entry.lines.photosFirstLine")}</Text>
      )}
    </>
  );

  return (
    <Modal
      visible={isEdit ? !!entry : visible}
      animationType="slide"
      transparent
      onRequestClose={handleCancel}
      onShow={handleShow}
    >
      <SheetKeyboardAvoider style={styles.overlay}>
        {isEdit ? (
          <>
            {/* Tap-to-dismiss area above the sheet */}
            <Pressable style={styles.backdrop} onPress={handleCancel} />

            <View style={styles.editSheet}>
              <ScrollView
                contentContainerStyle={[
                  styles.editScroll,
                  { paddingBottom: Math.max(insets.bottom, 16) },
                ]}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
              >
                <Text style={styles.title}>{t("budget.entry.edit.title")}</Text>
                <Text style={styles.subtitle}>{t("budget.entry.edit.subtitle")}</Text>

                {ready ? (
                  <>
                    {formBody}

                    <View style={styles.editButtonRow}>
                      <TouchableOpacity
                        style={[styles.deleteButton, styles.editButtonThree]}
                        onPress={handleDelete}
                      >
                        <Text style={styles.deleteText}>{t("common.delete")}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.cancelButton, styles.editButtonThree]}
                        onPress={handleCancel}
                      >
                        <Text style={styles.cancelText}>{t("common.cancel")}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.submitButton,
                          styles.editButtonThree,
                          !isValid && styles.submitButtonDisabled,
                        ]}
                        onPress={handleEditSave}
                        disabled={!isValid}
                      >
                        <Text style={styles.submitButtonText}>{t("common.save")}</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <View style={styles.loadingPlaceholder}>
                    <Text style={styles.subtitle}>{t("budget.entry.edit.loading")}</Text>
                  </View>
                )}
              </ScrollView>
            </View>
          </>
        ) : (
          /* Add sheet - fills from near top to bottom, buttons pinned */
          <View style={styles.addSheet}>
            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.addScroll}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
            >
              <Text style={styles.title}>{t("budget.entry.add.title")}</Text>
              <Text style={styles.subtitle}>{t("budget.entry.add.subtitle")}</Text>

              {formBody}
            </ScrollView>

            {/* Action buttons - pinned at bottom, always visible above keyboard */}
            <View
              style={[
                styles.addButtonRow,
                Platform.OS === "android" && insets.bottom > 0
                  ? { paddingBottom: insets.bottom + 12 }
                  : null,
              ]}
            >
              <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
                <Text style={styles.cancelText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.addAnotherButton, !isValid && styles.submitButtonDisabled]}
                onPress={handleAddAnother}
                disabled={!isValid}
                accessibilityLabel={t("budget.entry.add.saveAndAnotherA11y")}
              >
                <Text style={styles.addAnotherText}>{t("budget.entry.add.saveAndAnother")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitButton, !isValid && styles.submitButtonDisabled]}
                onPress={handleAddSubmit}
                disabled={!isValid}
              >
                <Text style={styles.submitButtonText}>{addButtonLabel}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </SheetKeyboardAvoider>

      {/* Nested INSIDE this Modal on purpose. iOS presents one modal per view
          controller: a sibling <Modal> rendered next to (not within) an open
          Modal never appears there - the MONTH field silently did nothing on
          iOS while Android, which has no such limit, showed the picker. */}
      <MonthYearPicker
        visible={showMonthPicker}
        value={yearMonth}
        onSelect={(next) => {
          setYearMonth(next);
          // A one-off's day can't outlive the month it moved to (Jan 31 ->
          // Feb 28); recurring bills keep their day and clamp at render.
          if (!recurring) {
            setEntryDay((day) => Math.min(day, lastDayOfYearMonth(next)));
          }
        }}
        onClose={() => setShowMonthPicker(false)}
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
    backdrop: {
      flex: 1,
    },
    /* Add mode: full-height sheet with the button row outside the scroll. */
    addSheet: {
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
    scrollArea: {
      flex: 1,
    },
    addScroll: {
      padding: 24,
      gap: 14,
      // Extra room so the last fields can scroll clear of the keyboard.
      paddingBottom: 56,
    },
    /* Edit mode: 85% sheet under a tap-to-dismiss backdrop. */
    editSheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderBottomWidth: 0,
      maxHeight: "85%",
    },
    editScroll: {
      padding: 24,
      gap: 14,
    },
    loadingPlaceholder: {
      alignItems: "center",
      paddingVertical: 40,
    },
    title: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textDim,
      marginBottom: 8,
    },
    field: {
      gap: 8,
    },
    linesHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    addLineButton: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: `${colors.accent}18`,
      alignItems: "center",
      justifyContent: "center",
    },
    addLineButtonText: {
      color: colors.accent,
      fontSize: 18,
      fontWeight: "700",
      lineHeight: 20,
      marginTop: -1,
    },
    estimateHintRow: {
      marginTop: 8,
      gap: 8,
    },
    estimateHintButton: {
      alignSelf: "flex-start",
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    estimateHintButtonText: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: "600",
    },
    linesHint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 17,
    },
    lineCard: {
      gap: 8,
      paddingTop: 4,
    },
    lineCardHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    lineCardLabel: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    removeLineText: {
      color: colors.textMuted,
      fontSize: 22,
      fontWeight: "600",
      lineHeight: 24,
      paddingHorizontal: 4,
    },
    lineDescriptionInput: {
      marginTop: 0,
    },
    label: {
      fontSize: 11,
      color: colors.textDim,
      fontWeight: "600",
      letterSpacing: 0.5,
    },
    input: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: colors.text,
      fontSize: 15,
    },
    typeRow: {
      flexDirection: "row",
      gap: 10,
    },
    typeButton: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: "center",
      backgroundColor: colors.bg,
    },
    typeButtonActive: {
      borderWidth: 2,
    },
    typeText: {
      color: colors.textDim,
      fontSize: 14,
      fontWeight: "600",
    },
    categoryWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    categoryPill: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    categoryPillActive: {
      borderColor: colors.accent,
      backgroundColor: `${colors.accent}20`,
    },
    categoryPillText: {
      color: colors.textDim,
      fontSize: 12,
      fontWeight: "500",
    },
    categoryPillTextActive: {
      color: colors.accent,
      fontWeight: "700",
    },
    helperText: {
      fontSize: 12,
      fontWeight: "500",
    },

    /* Recurring toggle */
    recurringRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      paddingVertical: 4,
    },
    recurringToggle: {
      width: 24,
      height: 24,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 2,
    },
    recurringCheck: {
      color: colors.accentButtonText,
      fontSize: 14,
      fontWeight: "700",
      lineHeight: 18,
    },
    recurringTextWrap: {
      flex: 1,
    },
    recurringLabel: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "600",
    },
    recurringHint: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 2,
    },
    accountLinkTip: {
      color: colors.text,
      fontSize: 12,
      marginTop: 4,
    },
    accountPickerHint: {
      color: colors.textMuted,
      fontSize: 12,
    },

    /* Add mode: pinned outside the ScrollView, above the keyboard. */
    addButtonRow: {
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: Platform.OS === "ios" ? 32 : 20,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    /* Edit mode: inline at the end of the scroll, with Delete. */
    // Delete / Cancel / Save: equal thirds leave ~95dp each on a 360dp
    // phone, too tight for "Abbrechen" / "Сохранить" at larger text sizes.
    // Buttons size to their label, share the leftover, and wrap if needed.
    editButtonRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
      marginTop: 8,
    },
    editButtonThree: {
      // flex: 0 cancels the base style's `flex: 1`, which would otherwise
      // pin the basis to zero and bring the equal thirds back.
      flex: 0,
      flexGrow: 1,
      flexShrink: 0,
      flexBasis: "auto",
      paddingHorizontal: 12,
    },
    deleteButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.danger,
      alignItems: "center",
    },
    deleteText: {
      color: colors.danger,
      fontSize: 15,
      fontWeight: "600",
    },
    cancelButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
    },
    addAnotherButton: {
      flex: 1.2,
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.accent,
      alignItems: "center",
    },
    addAnotherText: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "700",
    },
    suggestionRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
    },
    suggestionChip: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    suggestionChipText: {
      color: colors.text,
      fontSize: 13,
    },
    suggestionChipMeta: {
      color: colors.textMuted,
      fontSize: 11,
    },
    cancelText: {
      color: colors.textDim,
      fontSize: 15,
      fontWeight: "600",
    },
    submitButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      backgroundColor: colors.accent,
      alignItems: "center",
    },
    submitButtonDisabled: {
      opacity: 0.4,
    },
    submitButtonText: {
      color: colors.accentButtonText,
      fontSize: 15,
      fontWeight: "700",
    },
  });

export default React.memo(BudgetEntryModal);
