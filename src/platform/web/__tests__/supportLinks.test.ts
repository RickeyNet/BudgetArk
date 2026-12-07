/**
 * BudgetArk - Support links tests
 * File: src/platform/web/__tests__/supportLinks.test.ts
 *
 * The desktop "Buy Me a Coffee" buttons open these URLs in the user's
 * browser. A malformed handle must hide its button, never produce a link
 * to some other page or host.
 */

import {
  CASH_APP_CASHTAG,
  SUPPORT_LINKS,
  VENMO_USERNAME,
  buildSupportLinks,
  cashAppUrl,
  venmoUrl,
} from "../supportLinks";

describe("cashAppUrl", () => {
  it("builds the cash.app page for a valid cashtag", () => {
    expect(cashAppUrl("BudgetArk")).toBe("https://cash.app/$BudgetArk");
  });

  it.each(["", "$BudgetArk", "1abc", "a b", "a/b", "a?x=1", "a".repeat(21), "evil.com/x"])(
    "rejects %p",
    (handle) => {
      expect(cashAppUrl(handle)).toBeNull();
    },
  );
});

describe("venmoUrl", () => {
  it("builds the venmo.com profile page for a valid username", () => {
    expect(venmoUrl("Budget-Ark_1")).toBe("https://venmo.com/u/Budget-Ark_1");
  });

  it.each(["", "@budgetark", "abcd", "a b c d e", "../pay", "user?x=1", "a".repeat(31)])(
    "rejects %p",
    (handle) => {
      expect(venmoUrl(handle)).toBeNull();
    },
  );
});

describe("buildSupportLinks", () => {
  it("lists Cash App then Venmo when both are set", () => {
    expect(buildSupportLinks("BudgetArk", "budgetark")).toEqual([
      { id: "cashApp", name: "Cash App", url: "https://cash.app/$BudgetArk" },
      { id: "venmo", name: "Venmo", url: "https://venmo.com/u/budgetark" },
    ]);
  });

  it("drops a service whose handle is empty or malformed", () => {
    expect(buildSupportLinks("", "budgetark").map((link) => link.id)).toEqual(["venmo"]);
    expect(buildSupportLinks("BudgetArk", "no").map((link) => link.id)).toEqual(["cashApp"]);
    expect(buildSupportLinks("", "")).toEqual([]);
  });
});

describe("shipped handles", () => {
  it("offer both services, so the desktop sheet is never empty", () => {
    expect(SUPPORT_LINKS.map((link) => link.url)).toEqual([
      "https://cash.app/$rcode1790",
      "https://venmo.com/u/rcode1790",
    ]);
  });

  it("only ever produce https links to the two payment hosts", () => {
    expect(SUPPORT_LINKS).toEqual(buildSupportLinks(CASH_APP_CASHTAG, VENMO_USERNAME));
    for (const link of SUPPORT_LINKS) {
      const { protocol, host } = new URL(link.url);
      expect(protocol).toBe("https:");
      expect(["cash.app", "venmo.com"]).toContain(host);
    }
  });
});
