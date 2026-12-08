/**
 * Reminder switches must read as "off" unless a literal `true` was saved:
 * a record written before a switch existed (every phone that had check-ins
 * on before fee reminders got a switch) must not start a new notification
 * type on its own after an update (security rule 11).
 */
import {
  getTrackingReminderSettings,
  setTrackingReminderSettings,
} from "../trackingReminderSettingsStorage";
import { DEFAULT_TRACKING_REMINDER_SETTINGS } from "../../utils/trackingReminderPlanner";

let mockStore: Map<string, string>;

jest.mock("../encryptedStorage", () => ({
  getItem: jest.fn(async (k: string) => (mockStore.has(k) ? mockStore.get(k)! : null)),
  setItem: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
}));

const KEY = "@budgetark_tracking_reminder_settings";

beforeEach(() => {
  mockStore = new Map();
});

describe("trackingReminderSettingsStorage", () => {
  it("defaults to everything off", async () => {
    const settings = await getTrackingReminderSettings();
    expect(settings).toEqual(DEFAULT_TRACKING_REMINDER_SETTINGS);
    expect(settings.enabled).toBe(false);
    expect(settings.cardFeesEnabled).toBe(false);
  });

  it("reads a record saved before the fee switch existed as fee reminders off", async () => {
    mockStore.set(
      KEY,
      JSON.stringify({ enabled: true, billsDueEnabled: true, hour: 9 })
    );
    const settings = await getTrackingReminderSettings();
    expect(settings.enabled).toBe(true);
    expect(settings.billsDueEnabled).toBe(true);
    expect(settings.cardFeesEnabled).toBe(false);
  });

  it.each([1, "true", "yes", null])("treats %p as off", async (value) => {
    mockStore.set(KEY, JSON.stringify({ enabled: true, cardFeesEnabled: value }));
    expect((await getTrackingReminderSettings()).cardFeesEnabled).toBe(false);
  });

  it("round-trips the fee switch", async () => {
    await setTrackingReminderSettings({
      ...DEFAULT_TRACKING_REMINDER_SETTINGS,
      enabled: true,
      cardFeesEnabled: true,
    });
    expect((await getTrackingReminderSettings()).cardFeesEnabled).toBe(true);
  });
});
