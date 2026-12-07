/**
 * BudgetArk - Debt Due Calendar
 * File: src/utils/debtDueCalendar.ts
 *
 * Pure due-date math for debts: the effective due day (default 15, clamped
 * to short months), whether a payment was already made in a month, the
 * early-payment window, upcoming dues, and the dismissal key used by
 * storage/debtDueReminderStorage.ts.
 */

import type { Debt, Payment } from "../types";
import { getMonthKey } from "./budgetMonths";

export const DEFAULT_DEBT_PAYMENT_DUE_DAY = 15;

export interface UpcomingDebtDue {
  debt: Debt;
  date: Date;
  daysUntil: number;
  amount: number;
}

const lastDayOfMonth = (year: number, monthIndex: number): number =>
  new Date(year, monthIndex + 1, 0).getDate();

export const getEffectivePaymentDueDay = (debt: Debt): number => {
  const day = debt.paymentDueDay;
  if (typeof day === "number" && day >= 1 && day <= 31) {
    return Math.floor(day);
  }
  return DEFAULT_DEBT_PAYMENT_DUE_DAY;
};

export const clampDueDayToMonth = (
  year: number,
  monthIndex: number,
  day: number
): number => Math.min(Math.max(1, day), lastDayOfMonth(year, monthIndex));

export const dismissalKey = (debtId: string, monthKey: string): string =>
  `${debtId}:${monthKey}`;

/**
 * Month bucket for a recorded payment date. Full ISO timestamps (what
 * `recordPayment` stamps) bucket by the LOCAL calendar month the payment was
 * made in - a UTC prefix match would attribute an evening payment on the
 * last day of the month to the NEXT month for users west of UTC. Date-only
 * strings keep their stored YYYY-MM prefix (parsing them as UTC midnight
 * would shift day-1 dates into the prior local month). Shared by the
 * reminder math and the Budget screen so both attribute a payment to the
 * same month.
 */
export const paymentMonthKey = (dateISO: string): string =>
  dateISO.includes("T") ? getMonthKey(new Date(dateISO)) : dateISO.slice(0, 7);

export const hasPaymentInMonth = (
  debtId: string,
  payments: readonly Payment[],
  monthKey: string
): boolean =>
  payments.some(
    (p) => p.debtId === debtId && paymentMonthKey(p.date) === monthKey
  );

/**
 * How many days before a due date a payment still counts toward it. A
 * payment made (or posted by the bank) a few days early can land in the
 * PREVIOUS calendar month - paid Jan 29 for a Feb 1 due date - and the
 * month check alone would then ask "did you pay?" again; a yes logged the
 * same payment twice. Mirrors the inbox's PAYMENT_MATCH_WINDOW_DAYS
 * (utils/inboxDebtPayments), kept local so this module stays a leaf.
 */
export const EARLY_PAYMENT_WINDOW_DAYS = 7;

/**
 * True when a payment on `debtId` is dated in the `windowDays` before the
 * due date (inclusive) - early payments that fall in the prior month.
 * Payments on or after the due date in the same month are already covered
 * by `hasPaymentInMonth`.
 */
export const hasEarlyPaymentForDueDate = (
  debtId: string,
  payments: readonly Payment[],
  dueDate: Date,
  windowDays: number = EARLY_PAYMENT_WINDOW_DAYS
): boolean => {
  const dueEnd = new Date(
    dueDate.getFullYear(),
    dueDate.getMonth(),
    dueDate.getDate() + 1
  ).getTime();
  const windowStart = new Date(
    dueDate.getFullYear(),
    dueDate.getMonth(),
    dueDate.getDate() - windowDays
  ).getTime();
  return payments.some((p) => {
    if (p.debtId !== debtId || p.deletedAt) return false;
    const time = Date.parse(p.date);
    return Number.isFinite(time) && time >= windowStart && time < dueEnd;
  });
};

const isDebtDueOnDate = (
  debt: Debt,
  cursor: Date,
  fromStart: Date
): boolean => {
  if (debt.balance <= 0) return false;
  const dueDay = getEffectivePaymentDueDay(debt);
  const clamped = clampDueDayToMonth(
    cursor.getFullYear(),
    cursor.getMonth(),
    dueDay
  );
  if (cursor.getDate() !== clamped) return false;
  const daysUntil = Math.round(
    (cursor.getTime() - fromStart.getTime()) / (1000 * 60 * 60 * 24)
  );
  return daysUntil >= 0;
};

/**
 * Active debts whose minimum was due earlier this calendar month and has
 * no payment logged yet. `daysUntil` is negative (days overdue). The
 * Until Payday card lists these with the upcoming ones: the money still
 * has to leave before the next check, and the ledger never counted it
 * (only logged payments do) - so without this row it would vanish from
 * safe-to-spend entirely.
 */
export const overdueDebtDuesThisMonth = (
  debts: readonly Debt[],
  payments: readonly Payment[],
  fromDate: Date = new Date()
): UpcomingDebtDue[] => {
  const today = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const monthKey = getMonthKey(today);
  const overdue: UpcomingDebtDue[] = [];
  for (const debt of debts) {
    if (!(debt.balance > 0)) continue;
    const dueDay = clampDueDayToMonth(
      today.getFullYear(),
      today.getMonth(),
      getEffectivePaymentDueDay(debt)
    );
    if (dueDay >= today.getDate()) continue;
    if (hasPaymentInMonth(debt.id, payments, monthKey)) continue;
    overdue.push({
      debt,
      date: new Date(today.getFullYear(), today.getMonth(), dueDay),
      daysUntil: dueDay - today.getDate(),
      amount: debt.minPayment,
    });
  }
  return overdue.sort((a, b) => a.daysUntil - b.daysUntil || b.amount - a.amount);
};

/**
 * Active debts with a minimum due in the next `daysAhead` days (inclusive).
 * Skips debts already paid this calendar month.
 */
export const upcomingDebtDuesWithin = (
  debts: readonly Debt[],
  payments: readonly Payment[],
  daysAhead: number,
  dismissed: Readonly<Record<string, string>> = {},
  fromDate: Date = new Date()
): UpcomingDebtDue[] => {
  if (daysAhead < 0) return [];

  const start = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  );
  const active = debts.filter((d) => d.balance > 0);
  const upcoming: UpcomingDebtDue[] = [];

  for (let offset = 0; offset <= daysAhead; offset++) {
    const cursor = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset
    );
    const cursorMonthKey = getMonthKey(cursor);

    for (const debt of active) {
      if (!isDebtDueOnDate(debt, cursor, start)) continue;
      if (hasPaymentInMonth(debt.id, payments, cursorMonthKey)) continue;
      if (dismissed[dismissalKey(debt.id, cursorMonthKey)]) continue;

      upcoming.push({
        debt,
        date: new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()),
        daysUntil: offset,
        amount: debt.minPayment,
      });
    }
  }

  return upcoming.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return b.amount - a.amount;
  });
};

/**
 * Active debts whose minimum is due **on or before today** in the current
 * calendar month, still unpaid this month and not dismissed.
 *
 * Unlike `debtsDueTodayNeedingPrompt` (which fires only on the exact due day),
 * this also surfaces a payment whose due day has already passed this month - so
 * a reminder keeps showing once it's overdue instead of vanishing the day
 * after the due date. The due day is clamped to the month first, so a "due day
 * 31" debt counts as due once the month's last day arrives. Sorted
 * most-overdue first, then by larger minimum.
 */
export const debtsDueOrOverdueNeedingPrompt = (
  debts: readonly Debt[],
  payments: readonly Payment[],
  dismissed: Readonly<Record<string, string>> = {},
  fromDate: Date = new Date()
): Debt[] => {
  const start = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  );
  const monthKey = getMonthKey(start);
  const today = start.getDate();
  const matched: { debt: Debt; dueDay: number }[] = [];
  const seen = new Set<string>();

  for (const debt of debts) {
    if (debt.balance <= 0) continue;
    if (seen.has(debt.id)) continue;
    const dueDay = clampDueDayToMonth(
      start.getFullYear(),
      start.getMonth(),
      getEffectivePaymentDueDay(debt)
    );
    if (dueDay > today) continue; // not due yet this month
    if (hasPaymentInMonth(debt.id, payments, monthKey)) continue;
    if (
      hasEarlyPaymentForDueDate(
        debt.id,
        payments,
        new Date(start.getFullYear(), start.getMonth(), dueDay)
      )
    )
      continue;
    if (dismissed[dismissalKey(debt.id, monthKey)]) continue;
    seen.add(debt.id);
    matched.push({ debt, dueDay });
  }

  return matched
    .sort((a, b) => {
      if (a.dueDay !== b.dueDay) return a.dueDay - b.dueDay; // most overdue first
      return b.debt.minPayment - a.debt.minPayment;
    })
    .map((m) => m.debt);
};

/** Debts due today with no payment logged this month and not dismissed. */
export const debtsDueTodayNeedingPrompt = (
  debts: readonly Debt[],
  payments: readonly Payment[],
  dismissed: Readonly<Record<string, string>> = {},
  fromDate: Date = new Date()
): Debt[] => {
  const today = upcomingDebtDuesWithin(
    debts,
    payments,
    0,
    dismissed,
    fromDate
  ).filter((item) => item.daysUntil === 0);
  const seen = new Set<string>();
  const result: Debt[] = [];
  for (const item of today) {
    if (seen.has(item.debt.id)) continue;
    seen.add(item.debt.id);
    result.push(item.debt);
  }
  return result;
};
