/**
 * BudgetArk - payment reminder planner tests
 * File: src/utils/__tests__/paymentReminderPlanner.test.ts
 *
 * Covers what gets a reminder (opt-in per kind, unpaid only, debts only
 * with a due day the user set), when it fires (lead days, chosen hour,
 * never in the past), the one-notification-per-day coalescing, and the
 * security rule 11 guard: no payee, card name, amount or balance ever
 * appears in the planned copy, in English or German.
 */
import i18next from "i18next";
import {
  MAX_SCHEDULED_PAYMENT_REMINDERS,
  paymentReminderMessages,
  planPaymentReminders,
} from "../paymentReminderPlanner";
import {
  DEFAULT_TRACKING_REMINDER_SETTINGS,
  type TrackingReminderSettings,
} from "../trackingReminderPlanner";
import { makeBudgetEntry, makeDebt, makePayment } from "../../__tests__/fixtures";
import { de } from "../../i18n/locales/de";

const settings = (
  over: Partial<TrackingReminderSettings> = {}
): TrackingReminderSettings => ({
  ...DEFAULT_TRACKING_REMINDER_SETTINGS,
  enabled: true,
  hour: 9,
  paymentLeadDays: 0,
  ...over,
});

/** Monthly bill on the 20th, first due June 2026. */
const bill = (over: Parameters<typeof makeBudgetEntry>[0] = {}) =>
  makeBudgetEntry({
    id: "bill-1",
    category: "Utilities",
    description: "ZZZ Secret Power Co",
    amount: 4321.99,
    date: "2026-06-20T12:00:00.000Z",
    recurring: true,
    ...over,
  });

const card = (over: Parameters<typeof makeDebt>[0] = {}) =>
  makeDebt({
    id: "card-1",
    name: "ZZZ Secret Card",
    balance: 8765.43,
    debtClass: "personal_credit",
    paymentDueDay: 25,
    ...over,
  });

const loan = (over: Parameters<typeof makeDebt>[0] = {}) =>
  makeDebt({
    id: "loan-1",
    name: "ZZZ Secret Car Loan",
    debtClass: "car",
    paymentDueDay: 25,
    ...over,
  });

/** Jun 10 2026, 08:00 local. */
const NOW = new Date(2026, 5, 10, 8, 0, 0);

const ids = (planned: { identifier: string }[]) =>
  planned.map((p) => p.identifier);

describe("planPaymentReminders - what is included", () => {
  it("plans nothing while every payment kind is off (the default)", () => {
    const planned = planPaymentReminders({
      entries: [bill()],
      debts: [card(), loan()],
      payments: [],
      settings: { ...DEFAULT_TRACKING_REMINDER_SETTINGS, enabled: true },
      now: NOW,
    });
    expect(planned).toEqual([]);
  });

  it("plans nothing when the master switch is off", () => {
    const planned = planPaymentReminders({
      entries: [bill()],
      debts: [card()],
      payments: [],
      settings: settings({
        enabled: false,
        billsDueEnabled: true,
        cardPaymentsDueEnabled: true,
      }),
      now: NOW,
    });
    expect(planned).toEqual([]);
  });

  it("reminds about a recurring bill on its due day, opening the Budget tab", () => {
    const planned = planPaymentReminders({
      entries: [bill()],
      debts: [card()],
      payments: [],
      settings: settings({ billsDueEnabled: true }),
      now: NOW,
    });
    expect(ids(planned)).toEqual(["budgetark-payment-2026-06-20"]);
    expect(planned[0].kind).toBe("bill");
    expect(planned[0].target).toBe("Budget");
    expect(planned[0].fireDate).toEqual(new Date(2026, 5, 20, 9, 0, 0));
  });

  it("ignores one-off expenses and income", () => {
    const planned = planPaymentReminders({
      entries: [
        bill({ recurring: false }),
        bill({ id: "pay", type: "income" }),
      ],
      debts: [],
      payments: [],
      settings: settings({ billsDueEnabled: true }),
      now: NOW,
    });
    expect(planned).toEqual([]);
  });

  it("drops a bill once its actual charge is filed for the month", () => {
    const planned = planPaymentReminders({
      entries: [
        bill(),
        makeBudgetEntry({
          id: "actual",
          amount: 80,
          date: "2026-06-09T12:00:00.000Z",
          fulfillsRecurringId: "bill-1",
        }),
      ],
      debts: [],
      payments: [],
      settings: settings({ billsDueEnabled: true }),
      now: NOW,
    });
    // June's is paid; July's (the 20th) is still outside the 30-day window.
    expect(ids(planned)).toEqual([]);
  });

  it("splits debts into card and loan switches", () => {
    const input = {
      entries: [],
      debts: [card({ paymentDueDay: 15 }), loan({ paymentDueDay: 25 })],
      payments: [],
      now: NOW,
    };
    const cards = planPaymentReminders({
      ...input,
      settings: settings({ cardPaymentsDueEnabled: true }),
    });
    expect(ids(cards)).toEqual(["budgetark-payment-2026-06-15"]);
    expect(cards[0].kind).toBe("card");
    expect(cards[0].target).toBe("DebtTracker");

    const loans = planPaymentReminders({
      ...input,
      settings: settings({ loanPaymentsDueEnabled: true }),
    });
    expect(ids(loans)).toEqual(["budgetark-payment-2026-06-25"]);
    expect(loans[0].kind).toBe("loan");
  });

  it("files a personal loan under the loan switch, not the card one", () => {
    const personalLoan = card({ id: "pl-1", creditKind: "loan" });
    const asCard = planPaymentReminders({
      entries: [],
      debts: [personalLoan],
      payments: [],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(asCard).toEqual([]);

    const asLoan = planPaymentReminders({
      entries: [],
      debts: [personalLoan],
      payments: [],
      settings: settings({ loanPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(asLoan).toHaveLength(1);
    expect(asLoan[0].kind).toBe("loan");
  });

  it("skips a debt with no due day set instead of assuming the 15th", () => {
    const planned = planPaymentReminders({
      entries: [],
      debts: [card({ paymentDueDay: undefined })],
      payments: [],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(planned).toEqual([]);
  });

  it("skips paid-off and deleted debts", () => {
    const planned = planPaymentReminders({
      entries: [],
      debts: [
        card({ balance: 0 }),
        card({ id: "gone", deletedAt: "2026-06-01T00:00:00.000Z" }),
      ],
      payments: [],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(planned).toEqual([]);
  });

  it("drops a debt reminder once a payment is logged that month", () => {
    const planned = planPaymentReminders({
      entries: [],
      debts: [card()],
      payments: [
        makePayment({ debtId: "card-1", date: "2026-06-05T12:00:00.000Z" }),
      ],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(ids(planned)).toEqual([]);
  });

  it("counts a payment made a few days early in the previous month", () => {
    const planned = planPaymentReminders({
      entries: [],
      debts: [card({ paymentDueDay: 1 })],
      payments: [
        makePayment({ debtId: "card-1", date: "2026-06-29T12:00:00.000Z" }),
      ],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: new Date(2026, 5, 29, 20, 0, 0),
    });
    expect(ids(planned)).toEqual([]);
  });

  it("does not count a deleted payment", () => {
    const planned = planPaymentReminders({
      entries: [],
      debts: [card()],
      payments: [
        makePayment({
          debtId: "card-1",
          date: "2026-06-05T12:00:00.000Z",
          deletedAt: "2026-06-06T00:00:00.000Z",
        }),
      ],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(ids(planned)).toEqual(["budgetark-payment-2026-06-25"]);
  });

  it("clamps a due day of 31 to the last day of a shorter month", () => {
    const planned = planPaymentReminders({
      entries: [],
      debts: [card({ paymentDueDay: 31 })],
      payments: [],
      settings: settings({ cardPaymentsDueEnabled: true }),
      now: NOW,
    });
    expect(ids(planned)).toEqual(["budgetark-payment-2026-06-30"]);
  });
});

describe("planPaymentReminders - timing", () => {
  it("fires the chosen number of days early, at the chosen hour", () => {
    const planned = planPaymentReminders({
      entries: [bill()],
      debts: [],
      payments: [],
      settings: settings({
        billsDueEnabled: true,
        paymentLeadDays: 3,
        hour: 19,
      }),
      now: NOW,
    });
    expect(planned[0].fireDate).toEqual(new Date(2026, 5, 17, 19, 0, 0));
    expect(planned[0].identifier).toBe("budgetark-payment-2026-06-17");
  });

  it("uses wording that matches the lead time", () => {
    const titles = ([0, 1, 3] as const).map(
      (paymentLeadDays) =>
        planPaymentReminders({
          entries: [bill()],
          debts: [],
          payments: [],
          settings: settings({ billsDueEnabled: true, paymentLeadDays }),
          now: NOW,
        })[0].title
    );
    expect(titles).toEqual([
      "A bill is due today",
      "A bill is due tomorrow",
      "A bill is due in 3 days",
    ]);
  });

  it("never plans a fire time that has already passed", () => {
    // 10:00 on the due day, reminders set for 09:00: today's is gone.
    const planned = planPaymentReminders({
      entries: [bill()],
      debts: [],
      payments: [],
      settings: settings({ billsDueEnabled: true }),
      now: new Date(2026, 5, 20, 10, 0, 0),
    });
    expect(ids(planned)).toEqual(["budgetark-payment-2026-07-20"]);
  });

  it("does not move a missed early reminder to a later day", () => {
    // Due the 20th, 3 days early = the 17th. On the 18th it is simply past.
    const planned = planPaymentReminders({
      entries: [bill()],
      debts: [],
      payments: [],
      settings: settings({ billsDueEnabled: true, paymentLeadDays: 3 }),
      now: new Date(2026, 5, 18, 8, 0, 0),
    });
    expect(ids(planned)).toEqual(["budgetark-payment-2026-07-17"]);
  });

  it("is stable across replans", () => {
    const input = {
      entries: [bill()],
      debts: [card(), loan()],
      payments: [],
      settings: settings({
        billsDueEnabled: true,
        cardPaymentsDueEnabled: true,
        loanPaymentsDueEnabled: true,
      }),
      now: NOW,
    };
    expect(planPaymentReminders(input)).toEqual(planPaymentReminders(input));
  });
});

describe("planPaymentReminders - coalescing and caps", () => {
  it("sends one notification for several payments due the same day", () => {
    const planned = planPaymentReminders({
      entries: [bill({ date: "2026-06-25T12:00:00.000Z" })],
      debts: [card(), loan()],
      payments: [],
      settings: settings({
        billsDueEnabled: true,
        cardPaymentsDueEnabled: true,
        loanPaymentsDueEnabled: true,
      }),
      now: NOW,
    });
    expect(ids(planned)).toEqual(["budgetark-payment-2026-06-25"]);
    expect(planned[0].kind).toBe("mixed");
    expect(planned[0].title).toBe("You have payments due today");
    expect(planned[0].target).toBe("DebtTracker");
  });

  it("keeps the single-kind wording when two bills share a day", () => {
    const planned = planPaymentReminders({
      entries: [bill(), bill({ id: "bill-2" })],
      debts: [],
      payments: [],
      settings: settings({ billsDueEnabled: true }),
      now: NOW,
    });
    expect(planned).toHaveLength(1);
    expect(planned[0].kind).toBe("bill");
  });

  it("caps the schedule and returns it soonest first", () => {
    const entries = Array.from({ length: 28 }, (_, i) =>
      bill({
        id: `bill-${i}`,
        date: `2026-06-${String(i + 1).padStart(2, "0")}T12:00:00.000Z`,
      })
    );
    const planned = planPaymentReminders({
      entries,
      debts: [],
      payments: [],
      settings: settings({ billsDueEnabled: true }),
      now: NOW,
    });
    expect(planned).toHaveLength(MAX_SCHEDULED_PAYMENT_REMINDERS);
    const times = planned.map((p) => p.fireDate.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(planned[0].identifier).toBe("budgetark-payment-2026-06-10");
  });
});

const expectContentFree = (planned: { title: string; body: string }[]) => {
  const pool = paymentReminderMessages();
  expect(planned.length).toBeGreaterThan(0);
  for (const p of planned) {
    expect(pool.some((m) => m.title === p.title && m.body === p.body)).toBe(true);
    const text = `${p.title} ${p.body}`;
    expect(text).not.toMatch(/helpers\.notifications/);
    expect(text).not.toMatch(/Secret/);
    expect(text).not.toMatch(/4321|8765|\.99|\.43/);
    expect(text).not.toMatch(/[$€£]/);
  }
};

const everythingOn = () => ({
  entries: [bill()],
  debts: [card({ paymentDueDay: 22 }), loan()],
  payments: [],
  settings: settings({
    billsDueEnabled: true,
    cardPaymentsDueEnabled: true,
    loanPaymentsDueEnabled: true,
  }),
  now: NOW,
});

describe("payment reminder copy (rule 11)", () => {
  it("never names a payee, card or loan and never shows an amount", () => {
    expectContentFree(planPaymentReminders(everythingOn()));
  });

  it("has a distinct title for every kind and lead time", () => {
    const titles = paymentReminderMessages().map((m) => m.title);
    expect(titles).toHaveLength(12);
    expect(new Set(titles).size).toBe(12);
  });
});

describe("payment reminder copy in German (rule 11 holds in every language)", () => {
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

  it("plans German copy with no name or amount", () => {
    const planned = planPaymentReminders(everythingOn());
    expectContentFree(planned);
    expect(planned[0].title).toBe("Eine Rechnung ist heute fällig");
  });
});
