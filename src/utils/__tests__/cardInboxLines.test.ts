/**
 * BudgetArk - Card lines in the Review Inbox tests
 * File: src/utils/__tests__/cardInboxLines.test.ts
 *
 * Pins which inbox rows are named as a card fee, benefit credit or
 * interest charge, and that an ordinary purchase, payment or deposit on
 * the same card is left alone.
 */

import type { CardBenefitsState } from "../cardBenefits";
import { classifyCardLine, suggestedCategoryForCardLine } from "../cardInboxLines";
import { findCardProduct } from "../../data/cardBenefitsCatalog";

const RESERVE_NAME = findCardProduct("chase-sapphire-reserve")?.name ?? "";

const state: CardBenefitsState = {
  cards: [
    {
      id: "csr",
      productId: "chase-sapphire-reserve",
      debtId: "d1",
      accountKey: "c1:a1",
      source: "auto",
      trackedSince: "2026-01-01",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  usage: [],
};
const links = [
  { connectionId: "c1", externalAccountId: "a1", debtId: "d1" },
  { connectionId: "c1", externalAccountId: "plain", debtId: "d2" },
  { connectionId: "c1", externalAccountId: "checking", debtId: null },
];
const row = (over: Partial<Parameters<typeof classifyCardLine>[0]>) => ({
  connectionId: "c1",
  externalAccountId: "a1",
  description: "COFFEE SHOP",
  amount: -5,
  postedAt: "2026-06-14T12:00:00Z",
  ...over,
});
const classify = (over: Partial<Parameters<typeof classifyCardLine>[0]>) =>
  classifyCardLine(row(over), { links, state });

describe("classifyCardLine", () => {
  it("names the annual fee and the month it posted", () => {
    expect(classify({ description: "ANNUAL MEMBERSHIP FEE", amount: -795 })).toEqual({
      kind: "annualFee",
      cardId: "csr",
      cardName: RESERVE_NAME,
      month: 6,
    });
  });

  it("ignores a small charge that only reads like the fee", () => {
    expect(classify({ description: "ANNUAL FEE ADJUSTMENT", amount: -20 })).toBeNull();
  });

  it("names a benefit credit by its benefit", () => {
    expect(classify({ description: "DOORDASH CREDIT", amount: 10 })).toMatchObject({
      kind: "benefitCredit",
      benefitName: expect.stringMatching(/doordash/i),
    });
  });

  it("names interest on any card linked to the Debts tab, premium or not", () => {
    expect(classify({ description: "PURCHASE INTEREST CHARGE", amount: -42 })).toMatchObject({
      kind: "interest",
      cardName: RESERVE_NAME,
    });
    expect(
      classify({ externalAccountId: "plain", description: "INTEREST CHARGED", amount: -9 })
    ).toEqual({ kind: "interest" });
  });

  it("leaves ordinary rows, deposits and unlinked accounts alone", () => {
    expect(classify({})).toBeNull();
    expect(classify({ description: "PAYMENT THANK YOU", amount: 500 })).toBeNull();
    expect(
      classify({ externalAccountId: "checking", description: "INTEREST CHARGE", amount: -3 })
    ).toBeNull();
    expect(classify({ description: "INTEREST CHARGE REFUND", amount: 42 })).toBeNull();
  });
});

describe("suggestedCategoryForCardLine", () => {
  it("uses the user's own category when one reads that way", () => {
    const names = ["Pets", "Premium fee", "Card interest"];
    expect(suggestedCategoryForCardLine("annualFee", names)).toBe("Premium fee");
    expect(suggestedCategoryForCardLine("interest", names)).toBe("Card interest");
    expect(suggestedCategoryForCardLine("benefitCredit", names)).toBeUndefined();
    // No category of their own: the built-in ones.
    expect(suggestedCategoryForCardLine("annualFee", ["Pets"])).toBe("Card Fees");
    expect(suggestedCategoryForCardLine("interest", [])).toBe("Interest");
  });
});
