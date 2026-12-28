/**
 * BudgetArk - Linked Account Balance Changes Tests
 * File: src/utils/__tests__/linkedBalance.test.ts
 *
 * An account linked to a repeating saving gets the estimate every month, so a
 * real transaction filed against it may only move the balance by the difference.
 */

import type { BudgetEntry } from "../../types";
import { makeAssetAccount, makeBudgetEntry } from "../../__tests__/fixtures";
import { capBalanceDeltas, oneOffBalanceDeltas, recurringBalanceDeltas } from "../linkedBalance";

const saving = (over: Partial<BudgetEntry> = {}): BudgetEntry =>
  makeBudgetEntry({
    id: "rec",
    category: "Savings",
    amount: 100,
    date: "2026-01-15T12:00:00.000Z",
    recurring: true,
    linkedAccountId: "a1",
    lastAppliedMonth: "2026-06",
    ...over,
  });

const filed = (over: Partial<BudgetEntry> = {}): BudgetEntry =>
  makeBudgetEntry({
    id: "filed",
    category: "Savings",
    amount: 130.1,
    date: "2026-06-16T12:00:00.000Z",
    fulfillsRecurringId: "rec",
    linkedAccountId: "a1",
    ...over,
  });

const a1 = (amount: number) => [{ accountId: "a1", amount }];

describe("oneOffBalanceDeltas", () => {
  it("moves the account by the difference, and back when the transaction goes", () => {
    expect(oneOffBalanceDeltas([saving()], [saving(), filed()])).toEqual(a1(30.1));
    expect(oneOffBalanceDeltas([saving(), filed()], [saving()])).toEqual(a1(-30.1));
  });

  it("credits a second transaction of the month in full", () => {
    const second = filed({ id: "second", amount: 50 });
    expect(oneOffBalanceDeltas([saving(), filed()], [saving(), filed(), second])).toEqual(a1(50));
  });

  it("follows an edit, an unfiled and an unlinked transaction", () => {
    const from = [saving(), filed()];
    expect(oneOffBalanceDeltas(from, [saving(), filed({ amount: 90 })])).toEqual(a1(-40.1));
    expect(oneOffBalanceDeltas(from, [saving(), filed({ fulfillsRecurringId: undefined })])).toEqual(a1(100));
    expect(oneOffBalanceDeltas(from, [saving(), filed({ linkedAccountId: undefined })])).toEqual(a1(-30.1));
  });

  it("ignores changes to the repeating entry itself", () => {
    const from = [saving(), filed()];
    expect(oneOffBalanceDeltas(from, [saving({ amount: 200 }), filed()])).toEqual([]);
    expect(oneOffBalanceDeltas(from, [filed()])).toEqual([]);
  });

  it("credits an ordinary linked entry in full", () => {
    expect(oneOffBalanceDeltas([], [filed({ fulfillsRecurringId: undefined })])).toEqual(a1(130.1));
    expect(oneOffBalanceDeltas([], [filed({ linkedAccountId: undefined })])).toEqual([]);
  });
});

describe("recurringBalanceDeltas", () => {
  const JUNE_20 = new Date(2026, 5, 20, 12);

  it("replaces this month's amount unless a transaction already did", () => {
    const updated = saving({ amount: 150 });
    expect(recurringBalanceDeltas(saving(), updated, [saving()], JUNE_20)).toEqual([...a1(-100), ...a1(150)]);
    expect(recurringBalanceDeltas(saving(), updated, [saving(), filed()], JUNE_20)).toEqual([]);
  });
});

describe("capBalanceDeltas", () => {
  it("never takes an account below zero and drops unknown accounts", () => {
    const accounts = [makeAssetAccount({ id: "a1", balance: 80 })];
    expect(capBalanceDeltas([...a1(-100), { accountId: "gone", amount: 5 }], accounts)).toEqual(a1(-80));
    expect(capBalanceDeltas(a1(25), accounts)).toEqual(a1(25));
  });
});
