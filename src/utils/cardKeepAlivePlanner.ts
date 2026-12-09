/**
 * BudgetArk - card keep-alive notification planner (pure).
 *
 * Plans the local "use your card soon" nudges from the debts' keep-alive
 * state. Same shape as trackingReminderPlanner: no expo/React Native
 * imports (the scheduler in src/notifications/cardKeepAliveReminders.ts
 * owns OS integration), deterministic per-fire-day identifiers so the
 * cancel-then-reschedule cycle is idempotent, a bounded scheduling window,
 * and a hard cap under iOS's 64-pending-request ceiling (shared with
 * tracking check-ins' 32).
 *
 * Security rule 11: notification content NEVER carries card names, amounts,
 * or even counts - the lock screen learns only that "a card" wants
 * attention. Because the copy can't disambiguate cards anyway, all cards'
 * nudges are coalesced into ONE notification per calendar day, which also
 * bounds the schedule regardless of how many cards are tracked. The in-app
 * banner is where the specific card and deadline appear.
 */

import type { Debt } from "../types";
import { t } from "../i18n/translate";
import {
  KEEP_ALIVE_URGENT_DAYS,
  getEffectiveKeepAliveLeadDays,
  keepAliveStatus,
} from "./cardKeepAlive";
import { isCreditCardDebt } from "./debtType";

/** How far ahead nudges are scheduled; replanning happens on every app open. */
export const KEEP_ALIVE_WINDOW_DAYS = 30;

/** Ceiling on scheduled keep-alive notifications (per-day coalescing keeps
 * real counts far lower). */
export const MAX_SCHEDULED_KEEP_ALIVE_REMINDERS = 16;

/** Local hour nudges fire at - mid-morning, when a small errand purchase is
 * actually actionable. */
export const KEEP_ALIVE_REMINDER_HOUR = 10;

/** Cadence of repeat nudges once a card is overdue. */
const OVERDUE_REPEAT_DAYS = 7;

export interface PlannedKeepAliveReminder {
  /** Deterministic per-fire-day id, e.g. `budgetark-keepalive-2026-07-15`. */
  identifier: string;
  title: string;
  body: string;
  fireDate: Date;
}

/**
 * Rotating generic copy. Deliberately content-free (rule 11): no card
 * names, amounts, or counts on the lock screen. Resolved through the global
 * translator at plan time (language active at the last reschedule).
 */
export const keepAliveMessages = (): readonly {
  readonly title: string;
  readonly body: string;
}[] => [
  {
    title: t("helpers.notifications.keepAlive.messages.activity.title"),
    body: t("helpers.notifications.keepAlive.messages.activity.body"),
  },
  {
    title: t("helpers.notifications.keepAlive.messages.afloat.title"),
    body: t("helpers.notifications.keepAlive.messages.afloat.body"),
  },
  {
    title: t("helpers.notifications.keepAlive.messages.quickCheck.title"),
    body: t("helpers.notifications.keepAlive.messages.quickCheck.body"),
  },
];

const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

export interface PlanKeepAliveRemindersInput {
  debts: readonly Debt[];
  now?: Date;
}

/**
 * Candidate nudge days for one card: the day its lead window opens, one
 * week out, the deadline itself, then weekly while overdue - for as long as
 * it stays overdue. All relative to the deadline (every OVERDUE_REPEAT_DAYS
 * after it) so a reschedule lands on the same days (deterministic).
 *
 * The weekly run starts at the first repeat on/after today (`daysOverdue` =
 * whole calendar days past the deadline, <= 0 when not yet due) and covers
 * the scheduling window, so a card overdue for months still gets its nudges
 * instead of stopping a few weeks after the deadline. Bounded: at most
 * ~KEEP_ALIVE_WINDOW_DAYS / OVERDUE_REPEAT_DAYS + 1 repeats, however overdue.
 */
const candidateOffsets = (leadDays: number, daysOverdue: number): number[] => {
  const offsets = new Set<number>([-leadDays, -KEEP_ALIVE_URGENT_DAYS, 0]);
  const firstRepeat = Math.max(
    1,
    Math.ceil(Math.max(0, daysOverdue) / OVERDUE_REPEAT_DAYS),
  );
  for (
    let after = firstRepeat * OVERDUE_REPEAT_DAYS;
    after <= Math.max(0, daysOverdue) + KEEP_ALIVE_WINDOW_DAYS;
    after += OVERDUE_REPEAT_DAYS
  ) {
    offsets.add(after);
  }
  return Array.from(offsets);
};

/**
 * Plans every keep-alive nudge to schedule right now. One notification per
 * calendar day across ALL tracked cards, future fires only, inside the
 * window, capped, sorted soonest-first.
 */
export const planKeepAliveReminders = (
  input: PlanKeepAliveRemindersInput,
): PlannedKeepAliveReminder[] => {
  const now = input.now ?? new Date();
  const windowEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + KEEP_ALIVE_WINDOW_DAYS,
    23,
    59,
    59,
  );

  const fireDays = new Map<string, Date>();
  for (const debt of input.debts) {
    if (debt.deletedAt) continue;
    if (!isCreditCardDebt(debt)) continue;
    const status = keepAliveStatus(debt, now);
    if (!status) continue;

    const { deadline, daysUntil } = status;
    for (const offset of candidateOffsets(
      getEffectiveKeepAliveLeadDays(debt),
      -daysUntil,
    )) {
      const fire = new Date(
        deadline.getFullYear(),
        deadline.getMonth(),
        deadline.getDate() + offset,
        KEEP_ALIVE_REMINDER_HOUR,
        0,
        0,
      );
      if (fire.getTime() <= now.getTime()) continue;
      if (fire.getTime() > windowEnd.getTime()) continue;
      const key = dayKey(fire);
      if (!fireDays.has(key)) fireDays.set(key, fire);
    }
  }

  const messages = keepAliveMessages();
  return Array.from(fireDays.values())
    .sort((a, b) => a.getTime() - b.getTime())
    .slice(0, MAX_SCHEDULED_KEEP_ALIVE_REMINDERS)
    .map((fire) => {
      // Rotate copy deterministically by calendar day so a reschedule
      // doesn't reshuffle a message already sitting in the tray.
      const message =
        messages[Math.floor(fire.getTime() / 86_400_000) % messages.length];
      return {
        identifier: `budgetark-keepalive-${dayKey(fire)}`,
        title: message.title,
        body: message.body,
        fireDate: fire,
      };
    });
};
