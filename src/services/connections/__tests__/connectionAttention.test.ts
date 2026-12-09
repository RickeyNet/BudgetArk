/**
 * BudgetArk - Connection Attention Tests
 * File: src/services/connections/__tests__/connectionAttention.test.ts
 *
 * Pins the one "this connection needs the user" rule shared by the
 * attention banner and the Connections manager's list order: an enabled
 * connection with a non-ok auth status or a bridge warning; paused
 * connections never count. And the order: those first, stored order
 * otherwise, input untouched.
 */

import type { BankConnection } from "../../../types";
import {
  connectionNeedsAttention,
  orderConnectionsByAttention,
} from "../connectionAttention";

const conn = (
  id: string,
  overrides: Partial<Pick<BankConnection, "enabled" | "authStatus" | "providerWarnings">> = {},
): Pick<BankConnection, "id" | "enabled" | "authStatus" | "providerWarnings"> => ({
  id,
  enabled: true,
  authStatus: "ok",
  ...overrides,
});

describe("connectionNeedsAttention", () => {
  it("is false for a healthy enabled connection", () => {
    expect(connectionNeedsAttention(conn("a"))).toBe(false);
    expect(connectionNeedsAttention(conn("a", { providerWarnings: [] }))).toBe(false);
  });

  it("is true for an enabled connection that needs re-auth or errored", () => {
    expect(connectionNeedsAttention(conn("a", { authStatus: "needs-reauth" }))).toBe(true);
    expect(connectionNeedsAttention(conn("a", { authStatus: "error" }))).toBe(true);
  });

  it("is true for an enabled connection the bridge reports a bank on", () => {
    expect(
      connectionNeedsAttention(conn("a", { providerWarnings: ["Chase needs a new login"] })),
    ).toBe(true);
  });

  it("never counts a paused connection", () => {
    expect(
      connectionNeedsAttention(
        conn("a", { enabled: false, authStatus: "error", providerWarnings: ["x"] }),
      ),
    ).toBe(false);
  });
});

describe("orderConnectionsByAttention", () => {
  it("returns an empty list for no connections", () => {
    expect(orderConnectionsByAttention([])).toEqual([]);
  });

  it("moves connections needing attention first, stored order within each group", () => {
    const list = [
      conn("ok-a"),
      conn("reauth", { authStatus: "needs-reauth" }),
      conn("paused-error", { enabled: false, authStatus: "error" }),
      conn("ok-b"),
      conn("warned", { providerWarnings: ["x"] }),
    ];
    expect(orderConnectionsByAttention(list).map((c) => c.id)).toEqual([
      "reauth",
      "warned",
      "ok-a",
      "paused-error",
      "ok-b",
    ]);
  });

  it("does not mutate the stored list", () => {
    const list = [conn("ok"), conn("bad", { authStatus: "error" })];
    orderConnectionsByAttention(list);
    expect(list.map((c) => c.id)).toEqual(["ok", "bad"]);
  });
});
