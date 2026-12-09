/**
 * Pure planning logic for expense-tracking check-in notifications.
 *
 * These are habit nudges, not payment alerts (banks already remind people
 * about bills). A check-in fires only when the user has gone quiet: the
 * next reminder is anchored `cadenceDays` after the most recent budget
 * entry, and the scheduler replans on every app open/background - so a
 * user who logs regularly never hears from it, while a lapsed user gets
 * nudged at their chosen cadence until they log something again.
 *
 * No expo/React Native imports - the scheduler in
 * `src/notifications/trackingReminders.ts` owns the OS integration, this
 * module stays unit-testable in Node.
 */

import type { BudgetEntry } from "../types";
import { t } from "../i18n/translate";

export type ReminderCadenceDays = 1 | 3 | 7;

/** Local hour the reminder fires at: morning, afternoon, or evening. */
export type ReminderHour = 9 | 13 | 19;

/**
 * How many days before a due date a payment reminder fires: on the day, the
 * day before, or three days ahead (see utils/paymentReminderPlanner).
 */
export type PaymentLeadDays = 0 | 1 | 3;

export interface TrackingReminderSettings {
  /** Master switch. Off by default - reminders are strictly opt-in. */
  enabled: boolean;
  /** Quiet-spell check-ins: nudge when nothing has been logged for a while. */
  checkInsEnabled: boolean;
  /** Days of no logged entries before a check-in fires (and repeats). */
  cadenceDays: ReminderCadenceDays;
  /**
   * Month-start planning nudge on the 1st: set this month's budget goals and
   * review how last month went.
   */
  monthStartEnabled: boolean;
  /** Local hour of day (see ReminderHour) all reminders fire at. */
  hour: ReminderHour;
  /**
   * Payment reminders (utils/paymentReminderPlanner), one switch per kind.
   * All off by default, also for someone who already had check-ins on: a
   * new kind of notification never starts on its own after an update.
   */
  billsDueEnabled: boolean;
  /** Credit card minimums (utils/debtType `isCreditCardDebt`). */
  cardPaymentsDueEnabled: boolean;
  /** Personal, car and home loan payments (every other debt). */
  loanPaymentsDueEnabled: boolean;
  /** Days before the due date a payment reminder fires. */
  paymentLeadDays: PaymentLeadDays;
  /**
   * Annual-fee decision reminders (notifications/cardFeeReminders), 45 and
   * 14 days before a tracked card's fee posts. Off by default like the
   * payment switches.
   */
  cardFeesEnabled: boolean;
}

export const DEFAULT_TRACKING_REMINDER_SETTINGS: TrackingReminderSettings = {
  enabled: false,
  checkInsEnabled: true,
  cadenceDays: 3,
  monthStartEnabled: true,
  hour: 19,
  billsDueEnabled: false,
  cardPaymentsDueEnabled: false,
  loanPaymentsDueEnabled: false,
  paymentLeadDays: 1,
  cardFeesEnabled: false,
};

/**
 * How far ahead check-ins are scheduled. Rescheduling happens on every app
 * open and background, so the window only needs to outlast a realistic gap
 * between app opens.
 */
export const REMINDER_WINDOW_DAYS = 30;

/**
 * Ceiling on scheduled notifications. iOS keeps only the 64 soonest pending
 * requests per app, shared by every type (the MAX_SCHEDULED_* caps add up to
 * 64). A daily cadence over the 30-day window wants ~30, so this trims the
 * last few days of the window; every app open and background replans, so
 * the tail is planned again long before it is reached.
 */
export const MAX_SCHEDULED_REMINDERS = 28;

export interface PlannedReminder {
  /** Deterministic per-fire-day identifier, e.g. `budgetark-checkin-2026-07-15`. */
  identifier: string;
  title: string;
  body: string;
  fireDate: Date;
}

type NotificationCopy = { readonly title: string; readonly body: string };

/**
 * Friendly rotating copy so repeated nudges don't read like a broken robot.
 * Deliberately content-free: no names, no amounts, nothing sensitive on the
 * lock screen. Resolved through the global translator at plan time, so the
 * pool reflects the language active when the scheduler last replanned.
 */
export const checkInMessages = (): readonly NotificationCopy[] => [
  {
    title: t("helpers.notifications.tracking.checkIn.quick.title"),
    body: t("helpers.notifications.tracking.checkIn.quick.body"),
  },
  {
    title: t("helpers.notifications.tracking.checkIn.onCourse.title"),
    body: t("helpers.notifications.tracking.checkIn.onCourse.body"),
  },
  {
    title: t("helpers.notifications.tracking.checkIn.expense.title"),
    body: t("helpers.notifications.tracking.checkIn.expense.body"),
  },
  {
    title: t("helpers.notifications.tracking.checkIn.tidyLedger.title"),
    body: t("helpers.notifications.tracking.checkIn.tidyLedger.body"),
  },
  {
    title: t("helpers.notifications.tracking.checkIn.drift.title"),
    body: t("helpers.notifications.tracking.checkIn.drift.body"),
  },
];

/** Month-start copy, rotated by month so January doesn't read like December. */
export const monthStartMessages = (): readonly NotificationCopy[] => [
  {
    title: t("helpers.notifications.tracking.monthStart.newMonth.title"),
    body: t("helpers.notifications.tracking.monthStart.newMonth.body"),
  },
  {
    title: t("helpers.notifications.tracking.monthStart.chartCourse.title"),
    body: t("helpers.notifications.tracking.monthStart.chartCourse.body"),
  },
  {
    title: t("helpers.notifications.tracking.monthStart.freshStart.title"),
    body: t("helpers.notifications.tracking.monthStart.freshStart.body"),
  },
];

const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

/**
 * When the user last logged anything: the newest entry `createdAt`.
 * (`updatedAt` deliberately ignored - sync merges touch it without any
 * tracking happening on this device.) Returns null when no entry has a
 * parseable timestamp.
 */
export const lastTrackedAt = (entries: readonly BudgetEntry[]): Date | null => {
  let latest = Number.NEGATIVE_INFINITY;
  for (const entry of entries) {
    const parsed = Date.parse(entry.createdAt);
    if (Number.isFinite(parsed) && parsed > latest) latest = parsed;
  }
  return Number.isFinite(latest) ? new Date(latest) : null;
};

export interface PlanTrackingRemindersInput {
  entries: readonly BudgetEntry[];
  settings: TrackingReminderSettings;
  now?: Date;
}

/**
 * Month-start planning nudges: the 1st of every month inside the window, at
 * the chosen hour. A 30-day window holds at most one (occasionally two when
 * "now" is the 1st before the hour).
 */
const planMonthStarts = (now: Date, hour: ReminderHour, windowEnd: Date) => {
  const planned: PlannedReminder[] = [];
  const messages = monthStartMessages();
  // Start from this month's 1st; the past-check below drops it when gone.
  for (let offset = 0; offset <= 2; offset++) {
    const fire = new Date(
      now.getFullYear(),
      now.getMonth() + offset,
      1,
      hour,
      0,
      0,
    );
    if (fire.getTime() <= now.getTime()) continue;
    if (fire.getTime() > windowEnd.getTime()) break;
    const message =
      messages[(fire.getFullYear() * 12 + fire.getMonth()) % messages.length];
    planned.push({
      identifier: `budgetark-monthstart-${fire.getFullYear()}-${String(
        fire.getMonth() + 1,
      ).padStart(2, "0")}`,
      title: message.title,
      body: message.body,
      fireDate: fire,
    });
  }
  return planned;
};

/**
 * Quiet-spell check-ins: the first fires `cadenceDays` after the last logged
 * entry at the chosen hour - or, when the user is already overdue, at the
 * next occurrence of that hour - then repeats every `cadenceDays` through
 * the scheduling window.
 */
const planCheckIns = (
  entries: readonly BudgetEntry[],
  settings: TrackingReminderSettings,
  now: Date,
  windowEnd: Date,
) => {
  const { cadenceDays, hour } = settings;

  // Someone with no entries yet is treated as having tracked "now" - the
  // first nudge waits a full cadence rather than pestering a brand-new user.
  const anchor = lastTrackedAt(entries) ?? now;

  let fire = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate() + cadenceDays,
    hour,
    0,
    0,
  );
  if (fire.getTime() <= now.getTime()) {
    // Already overdue - nudge at the next occurrence of the chosen hour
    // (today if it hasn't passed, otherwise tomorrow), not up to a full
    // cadence later.
    fire = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hour,
      0,
      0,
    );
    if (fire.getTime() <= now.getTime()) {
      fire = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        hour,
        0,
        0,
      );
    }
  }

  const planned: PlannedReminder[] = [];
  const messages = checkInMessages();
  while (
    fire.getTime() <= windowEnd.getTime() &&
    planned.length < MAX_SCHEDULED_REMINDERS
  ) {
    // Rotate copy deterministically by calendar day so a reschedule doesn't
    // reshuffle the message a user already saw in their notification list.
    const message =
      messages[Math.floor(fire.getTime() / 86_400_000) % messages.length];
    planned.push({
      identifier: `budgetark-checkin-${dayKey(fire)}`,
      title: message.title,
      body: message.body,
      fireDate: fire,
    });
    fire = new Date(
      fire.getFullYear(),
      fire.getMonth(),
      fire.getDate() + cadenceDays,
      hour,
      0,
      0,
    );
  }
  return planned;
};

/**
 * Plans every reminder to schedule right now: month-start planning nudges
 * (1st of the month) plus quiet-spell check-ins, each behind its own toggle.
 * A check-in landing on the same day as a month-start nudge is dropped -
 * the month-start message already brings the user into the app, and two
 * notifications in one day reads as nagging.
 */
export const planTrackingReminders = (
  input: PlanTrackingRemindersInput,
): PlannedReminder[] => {
  const { entries, settings } = input;
  if (!settings.enabled) return [];
  const now = input.now ?? new Date();

  const windowEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + REMINDER_WINDOW_DAYS,
    23,
    59,
    59,
  );

  const monthStarts = settings.monthStartEnabled
    ? planMonthStarts(now, settings.hour, windowEnd)
    : [];
  const monthStartDays = new Set(monthStarts.map((r) => dayKey(r.fireDate)));

  const checkIns = settings.checkInsEnabled
    ? planCheckIns(entries, settings, now, windowEnd).filter(
        (r) => !monthStartDays.has(dayKey(r.fireDate)),
      )
    : [];

  return [...monthStarts, ...checkIns]
    .sort((a, b) => a.fireDate.getTime() - b.fireDate.getTime())
    .slice(0, MAX_SCHEDULED_REMINDERS);
};
