/**
 * BudgetArk - payment reminder scheduler tests
 * File: src/notifications/__tests__/paymentReminders.test.ts
 *
 * Security rule 11 regression guard: what reaches
 * Notifications.scheduleNotificationAsync must come verbatim from the
 * vetted generic pool (paymentReminderMessages) and the request as a whole
 * - content AND data - must never contain a bill's payee, a card's name,
 * an amount or a balance. Fixtures use deliberately distinctive values.
 * Also covers: nothing is scheduled while the feature or OS permission is
 * off (and permission is never requested from here), cancel-then-schedule
 * only touches this feature's own requests, and failures are swallowed.
 *
 * expo-notifications, react-native and the storage getters are mocked; the
 * real planner supplies the plan. The clock is faked because the scheduler
 * calls the planner with no explicit `now`.
 */
import { paymentReminderMessages } from "../../utils/paymentReminderPlanner";
import { DEFAULT_TRACKING_REMINDER_SETTINGS } from "../../utils/trackingReminderPlanner";
import { makeBudgetEntry, makeDebt } from "../../__tests__/fixtures";
import {
  PAYMENT_REMINDER_CHANNEL_ID,
  PAYMENT_REMINDER_DATA_TYPE,
  cancelAllPaymentReminders,
  reschedulePaymentReminders,
} from "../paymentReminders";

jest.mock("expo-notifications", () => ({
  setNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getAllScheduledNotificationsAsync: jest.fn(async () => [] as unknown[]),
  cancelScheduledNotificationAsync: jest.fn(async (_id: string) => {}),
  scheduleNotificationAsync: jest.fn(async (_request: unknown) => "scheduled-id"),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

jest.mock("react-native", () => ({ Platform: { OS: "android" } }));

jest.mock("../../storage/budgetStorage", () => ({
  getBudgetEntries: jest.fn(async () => [] as unknown[]),
}));
jest.mock("../../storage/debtStorage", () => ({
  getDebts: jest.fn(async () => [] as unknown[]),
  getPayments: jest.fn(async () => [] as unknown[]),
}));
jest.mock("../../storage/trackingReminderSettingsStorage", () => ({
  getTrackingReminderSettings: jest.fn(async () => ({})),
}));

type ScheduledRequest = {
  identifier: string;
  content: { title: string; body: string; data: unknown };
  trigger: { channelId: string; date: Date };
};
const Notifications = jest.requireMock("expo-notifications") as {
  setNotificationChannelAsync: jest.Mock;
  getPermissionsAsync: jest.Mock;
  requestPermissionsAsync: jest.Mock;
  getAllScheduledNotificationsAsync: jest.Mock;
  cancelScheduledNotificationAsync: jest.Mock;
  scheduleNotificationAsync: jest.Mock<Promise<string>, [ScheduledRequest]>;
};
const BudgetStorage = jest.requireMock("../../storage/budgetStorage") as {
  getBudgetEntries: jest.Mock;
};
const DebtStorage = jest.requireMock("../../storage/debtStorage") as {
  getDebts: jest.Mock;
  getPayments: jest.Mock;
};
const SettingsStorage = jest.requireMock(
  "../../storage/trackingReminderSettingsStorage"
) as { getTrackingReminderSettings: jest.Mock };

const SECRET_PAYEE = "ZZZ-SECRET-PAYEE";
const SECRET_CARD = "ZZZ-SECRET-CARD";

const allOn = {
  ...DEFAULT_TRACKING_REMINDER_SETTINGS,
  enabled: true,
  hour: 9 as const,
  paymentLeadDays: 1 as const,
  billsDueEnabled: true,
  cardPaymentsDueEnabled: true,
  loanPaymentsDueEnabled: true,
};

const seedData = () => {
  BudgetStorage.getBudgetEntries.mockResolvedValue([
    makeBudgetEntry({
      id: "bill-1",
      description: SECRET_PAYEE,
      category: SECRET_PAYEE,
      amount: 4321.99,
      date: "2026-06-20T12:00:00.000Z",
      recurring: true,
    }),
  ]);
  DebtStorage.getDebts.mockResolvedValue([
    makeDebt({
      id: "card-1",
      name: SECRET_CARD,
      balance: 8765.43,
      minPayment: 123.45,
      paymentDueDay: 25,
    }),
  ]);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 5, 10, 8, 0, 0));
  jest.clearAllMocks();
  Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  Notifications.getPermissionsAsync.mockResolvedValue({ granted: true });
  BudgetStorage.getBudgetEntries.mockResolvedValue([]);
  DebtStorage.getDebts.mockResolvedValue([]);
  DebtStorage.getPayments.mockResolvedValue([]);
  SettingsStorage.getTrackingReminderSettings.mockResolvedValue({ ...allOn });
  (global as { __DEV__?: boolean }).__DEV__ = false;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("reschedulePaymentReminders - rule 11 content guard", () => {
  it("schedules only vetted generic copy and a tab name, never a name or amount", async () => {
    seedData();
    await reschedulePaymentReminders();

    const calls = Notifications.scheduleNotificationAsync.mock.calls;
    expect(calls.map(([r]) => r.identifier)).toEqual([
      "budgetark-payment-2026-06-19",
      "budgetark-payment-2026-06-24",
    ]);
    const pool = paymentReminderMessages();
    for (const [request] of calls) {
      const { content, trigger } = request;
      expect(
        pool.some((m) => m.title === content.title && m.body === content.body)
      ).toBe(true);
      expect(trigger.channelId).toBe(PAYMENT_REMINDER_CHANNEL_ID);
      const whole = JSON.stringify(request);
      expect(whole).not.toContain(SECRET_PAYEE);
      expect(whole).not.toContain(SECRET_CARD);
      expect(whole).not.toMatch(/4321|8765|123\.45/);
      expect(whole).not.toMatch(/bill-1|card-1/);
    }
    expect(calls[0][0].content.data).toEqual({
      type: PAYMENT_REMINDER_DATA_TYPE,
      target: "Budget",
    });
    expect(calls[1][0].content.data).toEqual({
      type: PAYMENT_REMINDER_DATA_TYPE,
      target: "DebtTracker",
    });
  });
});

describe("reschedulePaymentReminders - when nothing is scheduled", () => {
  it("schedules nothing with the default settings, without reading any data", async () => {
    seedData();
    SettingsStorage.getTrackingReminderSettings.mockResolvedValue({
      ...DEFAULT_TRACKING_REMINDER_SETTINGS,
      enabled: true,
    });
    await reschedulePaymentReminders();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(BudgetStorage.getBudgetEntries).not.toHaveBeenCalled();
    expect(DebtStorage.getDebts).not.toHaveBeenCalled();
  });

  it("schedules nothing and never prompts when OS permission is missing", async () => {
    seedData();
    Notifications.getPermissionsAsync.mockResolvedValue({ granted: false });
    await reschedulePaymentReminders();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("cancels its own pending reminders when switched off, leaving others alone", async () => {
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: "ours", content: { data: { type: PAYMENT_REMINDER_DATA_TYPE } } },
      { identifier: "theirs", content: { data: { type: "tracking-reminder" } } },
      { identifier: "bare", content: {} },
    ]);
    SettingsStorage.getTrackingReminderSettings.mockResolvedValue({
      ...allOn,
      enabled: false,
    });
    await reschedulePaymentReminders();
    expect(
      Notifications.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id)
    ).toEqual(["ours"]);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("replaces the previous plan instead of adding to it", async () => {
    seedData();
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: "stale", content: { data: { type: PAYMENT_REMINDER_DATA_TYPE } } },
    ]);
    await reschedulePaymentReminders();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("stale");
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
  });
});

describe("failure handling", () => {
  it("never throws when scheduling fails, and keeps working afterwards", async () => {
    seedData();
    Notifications.scheduleNotificationAsync.mockRejectedValueOnce(new Error("boom"));
    await expect(reschedulePaymentReminders()).resolves.toBeUndefined();

    await expect(reschedulePaymentReminders()).resolves.toBeUndefined();
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(3);
  });

  it("cancelAllPaymentReminders swallows errors", async () => {
    Notifications.getAllScheduledNotificationsAsync.mockRejectedValue(new Error("boom"));
    await expect(cancelAllPaymentReminders()).resolves.toBeUndefined();
  });
});
