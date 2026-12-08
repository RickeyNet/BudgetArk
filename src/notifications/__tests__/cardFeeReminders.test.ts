/**
 * BudgetArk - annual-fee reminder scheduler tests
 * File: src/notifications/__tests__/cardFeeReminders.test.ts
 *
 * Security rule 11 regression guard: the fee reminder is opt-in (nothing
 * is scheduled unless reminders AND the card-fee switch are on, and never
 * without OS permission, which is never requested from here), and what
 * reaches Notifications.scheduleNotificationAsync carries no card name,
 * card id or fee, in English or German. Also covers: cancel-then-schedule
 * only touches this feature's own requests, Reset All Data's cancel, and
 * swallowed failures.
 *
 * expo-notifications, react-native and the storage getters are mocked; the
 * real planner supplies the plan. The clock is faked because the scheduler
 * plans from `new Date()`.
 */
import i18next from "i18next";
import { de } from "../../i18n/locales/de";
import {
  planFeeReminders,
  summarizeCardBenefits,
  type CardBenefitsState,
} from "../../utils/cardBenefits";
import { DEFAULT_TRACKING_REMINDER_SETTINGS } from "../../utils/trackingReminderPlanner";
import {
  CARD_FEE_CHANNEL_ID,
  CARD_FEE_DATA_TYPE,
  cancelAllCardFeeReminders,
  rescheduleCardFeeReminders,
} from "../cardFeeReminders";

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

jest.mock("../../storage/cardBenefitsStorage", () => ({
  getCardBenefitsState: jest.fn(async () => ({ cards: [], usage: [] })),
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
const CardStorage = jest.requireMock("../../storage/cardBenefitsStorage") as {
  getCardBenefitsState: jest.Mock;
};
const SettingsStorage = jest.requireMock(
  "../../storage/trackingReminderSettingsStorage"
) as { getTrackingReminderSettings: jest.Mock };

const NOW = new Date(2026, 11, 5, 8, 0, 0); // 5 Dec 2026
const SECRET_CARD_ID = "zzz-secret-card-id";

/** An Amex Gold ($325 fee) renewing in February: both lead times ahead. */
const cardState = (): CardBenefitsState => ({
  cards: [
    {
      id: SECRET_CARD_ID,
      productId: "amex-gold",
      source: "manual",
      trackedSince: "2026-01-01",
      anniversaryMonth: 2,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    },
  ],
  usage: [],
});

const allOn = {
  ...DEFAULT_TRACKING_REMINDER_SETTINGS,
  enabled: true,
  cardFeesEnabled: true,
};

const expectContentFree = (request: ScheduledRequest) => {
  const whole = JSON.stringify(request);
  expect(whole).not.toContain(SECRET_CARD_ID);
  expect(whole).not.toMatch(/gold|amex/i);
  expect(`${request.content.title} ${request.content.body}`).not.toMatch(
    /\d|[$€£¥₽₴]|\{\{/
  );
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  jest.clearAllMocks();
  Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  Notifications.getPermissionsAsync.mockResolvedValue({ granted: true });
  CardStorage.getCardBenefitsState.mockResolvedValue(cardState());
  SettingsStorage.getTrackingReminderSettings.mockResolvedValue({ ...allOn });
  (global as { __DEV__?: boolean }).__DEV__ = false;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("rescheduleCardFeeReminders - rule 11 content guard", () => {
  it("schedules the planned reminders with generic copy and only a type marker", async () => {
    await rescheduleCardFeeReminders();

    const calls = Notifications.scheduleNotificationAsync.mock.calls;
    const expected = planFeeReminders(
      summarizeCardBenefits(cardState(), [], NOW),
      NOW
    );
    expect(expected).toHaveLength(2);
    expect(calls.map(([r]) => r.identifier)).toEqual(
      expected.map((r) => r.identifier)
    );
    for (const [request] of calls) {
      expect(request.content.title).toBe("A card's annual fee is coming up");
      expect(request.content.data).toEqual({ type: CARD_FEE_DATA_TYPE });
      expect(request.trigger.channelId).toBe(CARD_FEE_CHANNEL_ID);
      expectContentFree(request);
    }
  });
});

describe("rescheduleCardFeeReminders - opt-in", () => {
  it("schedules nothing with the default settings, even with reminders on", async () => {
    SettingsStorage.getTrackingReminderSettings.mockResolvedValue({
      ...DEFAULT_TRACKING_REMINDER_SETTINGS,
      enabled: true,
    });
    await rescheduleCardFeeReminders();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(CardStorage.getCardBenefitsState).not.toHaveBeenCalled();
  });

  it("schedules nothing when reminders as a whole are off", async () => {
    SettingsStorage.getTrackingReminderSettings.mockResolvedValue({
      ...allOn,
      enabled: false,
    });
    await rescheduleCardFeeReminders();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("schedules nothing and never prompts when OS permission is missing", async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ granted: false });
    await rescheduleCardFeeReminders();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe("rescheduleCardFeeReminders - its own requests only", () => {
  const pending = [
    { identifier: "ours", content: { data: { type: CARD_FEE_DATA_TYPE } } },
    { identifier: "theirs", content: { data: { type: "tracking-reminder" } } },
    { identifier: "bare", content: {} },
  ];

  it("cancels its own pending reminders when switched off, leaving others alone", async () => {
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue(pending);
    SettingsStorage.getTrackingReminderSettings.mockResolvedValue({
      ...allOn,
      cardFeesEnabled: false,
    });
    await rescheduleCardFeeReminders();
    expect(
      Notifications.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id)
    ).toEqual(["ours"]);
  });

  it("cancelAllCardFeeReminders (Reset All Data) cancels only its own", async () => {
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue(pending);
    await cancelAllCardFeeReminders();
    expect(
      Notifications.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id)
    ).toEqual(["ours"]);
  });

  it("swallows failures instead of breaking the caller", async () => {
    CardStorage.getCardBenefitsState.mockRejectedValue(new Error("locked"));
    await expect(rescheduleCardFeeReminders()).resolves.toBeUndefined();
    Notifications.getAllScheduledNotificationsAsync.mockRejectedValue(
      new Error("os")
    );
    await expect(cancelAllCardFeeReminders()).resolves.toBeUndefined();
    // The chain recovers: the next call schedules again.
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
    CardStorage.getCardBenefitsState.mockResolvedValue(cardState());
    await rescheduleCardFeeReminders();
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalled();
  });
});

describe("fee reminder copy in German (rule 11 holds in every language)", () => {
  beforeAll(() => {
    i18next.addResourceBundle("de", "translation", de, true, true);
  });
  beforeEach(async () => {
    // eslint-disable-next-line import/no-named-as-default-member
    await i18next.changeLanguage("de");
  });
  afterEach(async () => {
    // eslint-disable-next-line import/no-named-as-default-member
    await i18next.changeLanguage("en");
  });

  it("schedules German copy with no card name or amount", async () => {
    await rescheduleCardFeeReminders();
    const calls = Notifications.scheduleNotificationAsync.mock.calls;
    expect(calls).toHaveLength(
      planFeeReminders(summarizeCardBenefits(cardState(), [], NOW), NOW).length
    );
    for (const [request] of calls) {
      expect(request.content.title).toBe("Die Jahresgebühr einer Karte steht an");
      expectContentFree(request);
    }
  });
});
