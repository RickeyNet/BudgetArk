/**
 * BudgetArk - Card lines in the Review Inbox tests
 * File: src/utils/__tests__/cardInboxLines.test.ts
 *
 * Pins which inbox rows are named as a card fee, benefit credit or
 * interest charge, and that an ordinary purchase, payment or deposit on
 * the same card is left alone.
 */

import {
  isStatementRecordId,
  markInboxCredit,
  unmarkInboxCredit,
  type CardBenefitsState,
} from "../cardBenefits";
import {
  classifyCardLine,
  creditTargets,
  inboxStatementCreditKey,
  recordedCreditLine,
  suggestedCategoryForCardLine,
} from "../cardInboxLines";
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

describe("labelling a credit by hand", () => {
  const twoCards: CardBenefitsState = {
    ...state,
    cards: [
      ...state.cards,
      {
        id: "manual",
        productId: "chase-sapphire-reserve",
        debtId: "d9",
        source: "manual",
        trackedSince: "2026-01-01",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "gone",
        productId: "chase-sapphire-reserve",
        source: "manual",
        removedAt: "2026-02-01T00:00:00.000Z",
        trackedSince: "2026-01-01",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-02-01T00:00:00.000Z",
      },
    ],
  };

  it("offers every tracked card, the row's own card first", () => {
    const targets = creditTargets(twoCards, {
      accountKey: "c1:a1",
      debtNames: new Map([["d9", "Travel card"]]),
    });
    expect(targets.map((target) => target.cardId)).toEqual(["csr", "manual"]);
    expect(targets[0].name).toBe(RESERVE_NAME);
    expect(targets[1].name).toBe(`${RESERVE_NAME} (Travel card)`);
    expect(targets[0].benefits.length).toBeGreaterThan(0);
  });

  it("still offers cards for a statement-file row with no linked card", () => {
    const targets = creditTargets(twoCards, { accountKey: "csv-import:csv:Amex" });
    expect(targets.map((target) => target.cardId)).toEqual(["csr", "manual"]);
  });

  it("offers nothing when no card is tracked", () => {
    expect(creditTargets({ ...state, cards: [] })).toEqual([]);
  });

  it("keeps the label on a row whose account is not the card's own", () => {
    const key = inboxStatementCreditKey("csv-abc");
    expect(isStatementRecordId(key)).toBe(true);
    const benefitId = creditTargets(twoCards)[0].benefits[0].id;
    const marked = markInboxCredit(twoCards, {
      cardId: "manual",
      benefitId,
      txKey: key,
      amount: 25,
      date: "2026-06-14",
      description: "SOME UNFAMILIAR CREDIT",
      nowISO: "2026-06-15T00:00:00.000Z",
    });
    expect(recordedCreditLine(marked, key)).toEqual({
      kind: "benefitCredit",
      cardId: "manual",
      cardName: RESERVE_NAME,
      benefitName: creditTargets(twoCards)[0].benefits[0].name,
    });
    expect(recordedCreditLine(twoCards, key)).toBeNull();
    const undone = unmarkInboxCredit(marked, {
      cardId: "manual",
      txKey: key,
      description: "SOME UNFAMILIAR CREDIT",
      nowISO: "2026-06-16T00:00:00.000Z",
    });
    expect(recordedCreditLine(undone, key)).toBeNull();
  });
});
