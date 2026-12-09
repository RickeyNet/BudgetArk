/**
 * BudgetArk - payment reminder planner (pure).
 *
 * Plans the opt-in local "something is due" notifications: recurring bills
 * from the Bill Calendar, credit card minimums and loan payments. Bill-due
 * alerts were originally left out (banks send them); they are here because
 * the user asked for them, and only as an explicit opt-in per kind.
 *
 * Same shape as cardKeepAlivePlanner: no expo/React Native imports (the
 * scheduler in src/notifications/paymentReminders.ts owns OS integration),
 * deterministic per-fire-day identifiers so cancel-then-reschedule is
 * idempotent, a bounded window, and a hard cap that keeps the app under
 * iOS's 64 pending requests alongside the other reminder features.
 *
 * Security rule 11: the copy NEVER carries a payee, card or loan name, an
 * amount, a balance or a count. The lock screen learns only that "a bill"
 * or "a card payment" is due and roughly when. Because the copy cannot tell
 * two bills apart anyway, everything due on one day is coalesced into ONE
 * notification, which also bounds the schedule however many bills exist.
 * The in-app banners and the Bill Calendar are where the details live.
 *
 * A reminder is dropped once the app knows the payment happened: a bill
 * whose actual charge was filed this month (utils/billFulfillment), or a
 * debt with a payment logged for that due date. Replanning runs on every
 * app open and background, so logging the payment cancels its reminder.
 */

import type { BudgetEntry, Debt, Payment } from "../types";
import { t } from "../i18n/translate";
import { upcomingBillsWithin } from "./billCalendar";
import { getMonthKey } from "./budgetMonths";
import {
  clampDueDayToMonth,
  hasEarlyPaymentForDueDate,
  hasPaymentInMonth,
} from "./debtDueCalendar";
import { isCreditCardDebt } from "./debtType";
import type {
  PaymentLeadDays,
  TrackingReminderSettings,
} from "./trackingReminderPlanner";

/** How far ahead reminders are scheduled; replanning happens on every app open. */
export const PAYMENT_REMINDER_WINDOW_DAYS = 30;

/** Ceiling on scheduled payment reminders (one per day at most). */
export const MAX_SCHEDULED_PAYMENT_REMINDERS = 16;

/** What a planned reminder is about. `mixed` = more than one kind that day. */
export type PaymentReminderKind = "bill" | "card" | "loan" | "mixed";

/**
 * Tab a tapped reminder opens. Bills live on the Budget tab's Bill
 * Calendar; card and loan payments on the Debts tab. A tab name only: the
 * notification's data never identifies a bill or a debt.
 */
export type PaymentReminderTarget = "Budget" | "DebtTracker";

export interface PlannedPaymentReminder {
  /** Deterministic per-fire-day id, e.g. `budgetark-payment-2026-07-15`. */
  identifier: string;
  title: string;
  body: string;
  fireDate: Date;
  kind: PaymentReminderKind;
  target: PaymentReminderTarget;
}

const KINDS: readonly PaymentReminderKind[] = ["bill", "card", "loan", "mixed"];
const LEADS: readonly PaymentLeadDays[] = [0, 1, 3];

/** Title for one kind at one lead time; the wording says today / tomorrow / soon. */
const titleFor = (kind: PaymentReminderKind, lead: PaymentLeadDays): string =>
  t(`helpers.notifications.payments.titles.${kind}.${lead}`);

const bodyText = (): string => t("helpers.notifications.payments.body");

/**
 * Every title/body pair this planner can produce. Deliberately content-free
 * (rule 11). Exported so the tests can prove nothing outside this vetted
 * pool ever reaches the OS. Resolved through the global translator at plan
 * time (the language active at the last reschedule).
 */
export const paymentReminderMessages = (): readonly {
  readonly title: string;
  readonly body: string;
}[] =>
  KINDS.flatMap((kind) =>
    LEADS.map((lead) => ({ title: titleFor(kind, lead), body: bodyText() })),
  );

const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

/**
 * The due day the user actually entered, or null. Deliberately NOT
 * getEffectivePaymentDueDay: that falls back to the 15th for the in-app
 * banner, and a notification announcing a payment "due today" on a date
 * nobody set would be a false alarm on the lock screen.
 */
const explicitDueDay = (debt: Debt): number | null => {
  const day = debt.paymentDueDay;
  return typeof day === "number" && day >= 1 && day <= 31
    ? Math.floor(day)
    : null;
};

export interface PlanPaymentRemindersInput {
  entries: readonly BudgetEntry[];
  debts: readonly Debt[];
  payments: readonly Payment[];
  settings: TrackingReminderSettings;
  now?: Date;
}

/** True when at least one kind of payment reminder is switched on. */
export const anyPaymentReminderEnabled = (
  settings: TrackingReminderSettings,
): boolean =>
  settings.enabled &&
  (settings.billsDueEnabled ||
    settings.cardPaymentsDueEnabled ||
    settings.loanPaymentsDueEnabled);

/**
 * Plans every payment reminder to schedule right now: one notification per
 * calendar day, `paymentLeadDays` before the due date at the chosen hour,
 * future fires only, inside the window, capped, soonest first.
 *
 * A fire time already in the past is skipped rather than moved to "the next
 * free slot": replanning runs on every app open, so catching up would send
 * the same reminder again each day until the due date.
 */
export const planPaymentReminders = (
  input: PlanPaymentRemindersInput,
): PlannedPaymentReminder[] => {
  const { settings } = input;
  if (!anyPaymentReminderEnabled(settings)) return [];

  const now = input.now ?? new Date();
  const lead = settings.paymentLeadDays;
  const windowEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + PAYMENT_REMINDER_WINDOW_DAYS,
    23,
    59,
    59,
  );

  const days = new Map<
    string,
    { fire: Date; kinds: Set<Exclude<PaymentReminderKind, "mixed">> }
  >();
  const add = (due: Date, kind: Exclude<PaymentReminderKind, "mixed">) => {
    const fire = new Date(
      due.getFullYear(),
      due.getMonth(),
      due.getDate() - lead,
      settings.hour,
      0,
      0,
    );
    if (fire.getTime() <= now.getTime()) return;
    if (fire.getTime() > windowEnd.getTime()) return;
    const key = dayKey(fire);
    const existing = days.get(key);
    if (existing) existing.kinds.add(kind);
    else days.set(key, { fire, kinds: new Set([kind]) });
  };

  if (settings.billsDueEnabled) {
    // Already-paid bills (an actual charge filed against them) are left out
    // by upcomingBillsWithin, the same rule the in-app banner uses.
    const bills = upcomingBillsWithin(
      [...input.entries],
      PAYMENT_REMINDER_WINDOW_DAYS + lead,
      now,
    );
    for (const bill of bills) add(bill.date, "bill");
  }

  if (settings.cardPaymentsDueEnabled || settings.loanPaymentsDueEnabled) {
    const livePayments = input.payments.filter((p) => !p.deletedAt);
    for (const debt of input.debts) {
      if (debt.deletedAt) continue;
      if (!(debt.balance > 0)) continue;
      const kind = isCreditCardDebt(debt) ? "card" : "loan";
      if (kind === "card" && !settings.cardPaymentsDueEnabled) continue;
      if (kind === "loan" && !settings.loanPaymentsDueEnabled) continue;
      const dueDay = explicitDueDay(debt);
      if (dueDay === null) continue;

      // This month and the next two cover the window plus any lead time.
      for (let offset = 0; offset <= 2; offset++) {
        const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        const due = new Date(
          month.getFullYear(),
          month.getMonth(),
          clampDueDayToMonth(month.getFullYear(), month.getMonth(), dueDay),
        );
        if (hasPaymentInMonth(debt.id, livePayments, getMonthKey(due))) continue;
        if (hasEarlyPaymentForDueDate(debt.id, livePayments, due)) continue;
        add(due, kind);
      }
    }
  }

  return Array.from(days.values())
    .sort((a, b) => a.fire.getTime() - b.fire.getTime())
    .slice(0, MAX_SCHEDULED_PAYMENT_REMINDERS)
    .map(({ fire, kinds }) => {
      const kind: PaymentReminderKind =
        kinds.size === 1 ? Array.from(kinds)[0] : "mixed";
      return {
        identifier: `budgetark-payment-${dayKey(fire)}`,
        title: titleFor(kind, lead),
        body: bodyText(),
        fireDate: fire,
        kind,
        target: kind === "bill" ? "Budget" : "DebtTracker",
      };
    });
};
