/**
 * Loan interest split. Pins: one month's interest on the balance, taken
 * once per calendar month (later payments are all principal), only for a
 * loan whose balance no bank link on this phone feeds, and - without the
 * split - exactly the old whole-amount rule, so cards and bank-fed debts
 * don't change at all.
 */
import { makeDebt, makePayment } from "../../__tests__/fixtures";
import type { ExternalAccountLink } from "../../types";
import {
  amountToClearDebt,
  monthlyInterest,
  planPaymentApplication,
  shouldSplitLoanInterest,
} from "../loanInterest";

// Mid-month UTC noon, so the local month is July in every test time zone.
const JULY = "2026-07-15T12:00:00.000Z";
const JULY_LATER = "2026-07-20T12:00:00.000Z";
const AUGUST = "2026-08-15T12:00:00.000Z";

const carLoan = makeDebt({
  id: "car",
  name: "Car loan",
  debtClass: "car",
  balance: 12000,
  rate: 6,
});

const link = (over: Partial<ExternalAccountLink> = {}) => ({
  debtId: "car",
  updateDebtBalance: undefined as boolean | undefined,
  ...over,
});

describe("monthlyInterest", () => {
  it("is balance x APR / 12, rounded to cents", () => {
    expect(monthlyInterest(12000, 6)).toBe(60);
    expect(monthlyInterest(1000, 19.9)).toBe(16.58);
  });

  it("is zero for a zero rate, an empty or negative balance, and junk", () => {
    expect(monthlyInterest(12000, 0)).toBe(0);
    expect(monthlyInterest(0, 6)).toBe(0);
    expect(monthlyInterest(-50, 6)).toBe(0);
    expect(monthlyInterest(Number.NaN, 6)).toBe(0);
    expect(monthlyInterest(1000, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("shouldSplitLoanInterest", () => {
  it("splits a loan of every type with no link", () => {
    expect(shouldSplitLoanInterest(carLoan, [])).toBe(true);
    expect(shouldSplitLoanInterest(makeDebt({ id: "car", debtClass: "house" }), [])).toBe(true);
    expect(
      shouldSplitLoanInterest(makeDebt({ id: "car", creditKind: "loan" }), [])
    ).toBe(true);
  });

  it("never splits a credit card", () => {
    expect(shouldSplitLoanInterest(makeDebt({ id: "car" }), [])).toBe(false);
  });

  it("does not split when a link feeds the balance (undefined counts as on)", () => {
    expect(shouldSplitLoanInterest(carLoan, [link()])).toBe(false);
    expect(shouldSplitLoanInterest(carLoan, [link({ updateDebtBalance: true })])).toBe(false);
  });

  it("splits when the link's balance half is off or the link is another debt's", () => {
    expect(shouldSplitLoanInterest(carLoan, [link({ updateDebtBalance: false })])).toBe(true);
    expect(shouldSplitLoanInterest(carLoan, [link({ debtId: "other" })])).toBe(true);
    expect(shouldSplitLoanInterest(carLoan, [link({ debtId: null })])).toBe(true);
  });
});

describe("planPaymentApplication", () => {
  const pay = (amount: number, over = {}) =>
    makePayment({ id: "new", debtId: "car", amount, date: JULY, ...over });

  it("without the split, is the old rule: whole amount, clamped at zero", () => {
    expect(
      planPaymentApplication({
        debt: carLoan,
        payment: pay(300),
        payments: [],
        splitInterest: false,
      })
    ).toEqual({ balance: 11700, applied: 300, interest: 0 });
    expect(
      planPaymentApplication({
        debt: { ...carLoan, balance: 100 },
        payment: pay(300),
        payments: [],
        splitInterest: false,
      })
    ).toEqual({ balance: 0, applied: 100, interest: 0 });
  });

  it("takes the month's interest first and applies the rest", () => {
    expect(
      planPaymentApplication({
        debt: carLoan,
        payment: pay(300),
        payments: [],
        splitInterest: true,
      })
    ).toEqual({ balance: 11760, applied: 240, interest: 60 });
  });

  it("charges the interest once a month: a second payment is all principal", () => {
    const first = makePayment({
      id: "first",
      debtId: "car",
      amount: 300,
      appliedAmount: 240,
      interestAmount: 60,
      date: JULY,
    });
    expect(
      planPaymentApplication({
        debt: { ...carLoan, balance: 11760 },
        payment: pay(200, { date: JULY_LATER }),
        payments: [first],
        splitInterest: true,
      })
    ).toEqual({ balance: 11560, applied: 200, interest: 0 });
  });

  it("charges the next month's interest again", () => {
    const july = makePayment({
      id: "first",
      debtId: "car",
      amount: 300,
      appliedAmount: 240,
      interestAmount: 60,
      date: JULY,
    });
    const plan = planPaymentApplication({
      debt: { ...carLoan, balance: 11760 },
      payment: pay(300, { date: AUGUST }),
      payments: [july],
      splitInterest: true,
    });
    expect(plan.interest).toBe(58.8);
    expect(plan.applied).toBe(241.2);
  });

  it("a payment smaller than the interest is all interest; the next one pays the rest", () => {
    const small = planPaymentApplication({
      debt: carLoan,
      payment: pay(40),
      payments: [],
      splitInterest: true,
    });
    expect(small).toEqual({ balance: 12000, applied: 0, interest: 40 });

    const rest = planPaymentApplication({
      debt: carLoan,
      payment: pay(100, { id: "second", date: JULY_LATER }),
      payments: [makePayment({ id: "new", debtId: "car", amount: 40, interestAmount: 40, appliedAmount: 0, date: JULY })],
      splitInterest: true,
    });
    expect(rest).toEqual({ balance: 11920, applied: 80, interest: 20 });
  });

  it("ignores deleted payments, other debts' payments and the payment's own id", () => {
    const others = [
      makePayment({ id: "gone", debtId: "car", amount: 300, interestAmount: 60, date: JULY, deletedAt: JULY }),
      makePayment({ id: "else", debtId: "other", amount: 300, interestAmount: 60, date: JULY }),
      // A revived / restored record must not have paid its own interest.
      makePayment({ id: "new", debtId: "car", amount: 300, interestAmount: 60, date: JULY }),
    ];
    expect(
      planPaymentApplication({
        debt: carLoan,
        payment: pay(300),
        payments: others,
        splitInterest: true,
      }).interest
    ).toBe(60);
  });

  it("pays a loan off with the interest included, applying only the balance", () => {
    expect(
      planPaymentApplication({
        debt: { ...carLoan, balance: 100 },
        payment: pay(500),
        payments: [],
        splitInterest: true,
      })
    ).toEqual({ balance: 0, applied: 100, interest: 0.5 });
  });

  it("a zero-rate loan behaves like the old rule", () => {
    expect(
      planPaymentApplication({
        debt: { ...carLoan, rate: 0 },
        payment: pay(300),
        payments: [],
        splitInterest: true,
      })
    ).toEqual({ balance: 11700, applied: 300, interest: 0 });
  });
});

describe("amountToClearDebt", () => {
  it("adds a month's interest for a loan, not for a card", () => {
    expect(amountToClearDebt({ ...carLoan, balance: 100 })).toBe(100.5);
    expect(amountToClearDebt(makeDebt({ balance: 100, rate: 19.9 }))).toBe(100);
    expect(amountToClearDebt({ ...carLoan, balance: -5 })).toBe(0);
  });
});
