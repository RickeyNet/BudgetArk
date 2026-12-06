/**
 * BudgetArk - Card statement import tests
 *
 * The import's promises: only benefit credits, the annual fee and
 * interest are taken from a file; nothing is counted twice, whether the
 * file is imported again or the bank reports the same line; and an old
 * file never turns the months after it into misses.
 */

import {
  EMPTY_CARD_BENEFITS_STATE,
  INBOX_STATEMENT_RECORD_PREFIX,
  planCardBenefitsSync,
  type CardBenefitsState,
  type TrackedCard,
} from "../cardBenefits";
import { planInterestSync } from "../cardInterest";
import {
  planCardStatementImport,
  readStatementLines,
  statementRecordId,
  type StatementLine,
} from "../cardStatementImport";

const NOW_ISO = new Date(2026, 11, 5, 12).toISOString();

const gold = (over: Partial<TrackedCard> = {}): TrackedCard => ({
  id: "gold",
  productId: "amex-gold",
  debtId: "debt-1",
  source: "manual",
  trackedSince: "2026-12-01",
  createdAt: NOW_ISO,
  updatedAt: NOW_ISO,
  ...over,
});

const stateWith = (over: Partial<CardBenefitsState> = {}): CardBenefitsState => ({
  ...EMPTY_CARD_BENEFITS_STATE,
  cards: [gold()],
  ...over,
});

let seq = 0;
const line = (
  postedAt: string,
  amount: number,
  description: string,
  id = `l${(seq += 1)}`
): StatementLine => ({ id, postedAt, amount, description });

/** Charges negative, money back positive. */
const NOVEMBER: StatementLine[] = [
  line("2026-11-03", -42.5, "TRADER JOES #123", "a"),
  line("2026-11-08", 10, "DINING CREDIT GRUBHUB", "b"),
  line("2026-11-12", 500, "ONLINE PAYMENT - THANK YOU", "c"),
  line("2026-11-20", -31.17, "INTEREST CHARGE ON PURCHASES", "d"),
  line("2026-11-25", 7, "DUNKIN CREDIT", "e"),
  line("2026-11-28", 18.4, "REFUND AMAZON", "f"),
];

const plan = (state: CardBenefitsState, lines: StatementLine[], debtId = "debt-1") =>
  planCardStatementImport({ state, debtId, lines, nowISO: NOW_ISO });

describe("reading a card statement", () => {
  it("takes benefit credits and interest and nothing else", () => {
    const result = plan(stateWith(), NOVEMBER);
    expect(result.credits.map((c) => [c.benefitId, c.amount, c.date])).toEqual([
      ["dunkin", 7, "2026-11-25"],
      ["dining", 10, "2026-11-08"],
    ]);
    expect(result.interest).toEqual([{ amount: 31.17, date: "2026-11-20" }]);
    expect(result.state.usage).toHaveLength(2);
    expect(result.state.interest).toEqual([
      {
        id: statementRecordId("debt-1", "d"),
        debtId: "debt-1",
        date: "2026-11-20",
        amount: 31.17,
        source: "bank",
      },
    ]);
    expect(result).toMatchObject({
      changed: true,
      lines: 6,
      from: "2026-11-03",
      to: "2026-11-28",
      alreadyCounted: 0,
    });
  });

  it("adds nothing when the same file is imported again", () => {
    const first = plan(stateWith(), NOVEMBER);
    const again = plan(first.state, NOVEMBER);
    expect(again.changed).toBe(false);
    expect(again.alreadyCounted).toBe(3);
    expect(again.state).toBe(first.state);
  });

  it("turns the file round when its charges are written as positive", () => {
    const flippedFile = NOVEMBER.map((l) => ({ ...l, amount: -l.amount }));
    const result = plan(stateWith(), flippedFile);
    expect(result.flipped).toBe(true);
    expect(result.credits).toHaveLength(2);
    expect(result.interest).toEqual([{ amount: 31.17, date: "2026-11-20" }]);
  });

  it("reads only interest for a card with no card type", () => {
    const result = plan({ ...EMPTY_CARD_BENEFITS_STATE }, NOVEMBER);
    expect(result.hasCardType).toBe(false);
    expect(result.credits).toEqual([]);
    expect(result.interest).toHaveLength(1);
    expect(result.state.usage).toEqual([]);
  });

  it("ignores an interest refund and lines dated in the future", () => {
    const result = plan(stateWith(), [
      line("2026-11-20", -30, "INTEREST CHARGE ON PURCHASES"),
      line("2026-11-22", 30, "INTEREST CHARGE REFUND"),
      line("2027-01-02", -30, "INTEREST CHARGE ON PURCHASES"),
    ]);
    expect(result.interest).toEqual([{ amount: 30, date: "2026-11-20" }]);
    expect(result.lines).toBe(2);
  });

  it("replaces a typed interest amount for the same month", () => {
    const result = plan(
      stateWith({
        interest: [
          {
            id: "manual:debt-1:2026-11",
            debtId: "debt-1",
            date: "2026-11-01",
            amount: 99,
            source: "manual",
          },
        ],
      }),
      NOVEMBER
    );
    expect(result.state.interest?.map((r) => r.amount)).toEqual([31.17]);
  });

  it("learns the renewal month from the annual fee, unless it was set by hand", () => {
    const fee = [line("2026-03-14", -325, "ANNUAL MEMBERSHIP FEE")];
    const learned = plan(stateWith(), fee);
    expect(learned.renewalMonth).toBe(3);
    expect(learned.state.cards[0]).toMatchObject({
      anniversaryMonth: 3,
      anniversarySource: "auto",
    });
    const byHand = plan(
      stateWith({ cards: [gold({ anniversaryMonth: 6, anniversarySource: "manual" })] }),
      fee
    );
    expect(byHand.renewalMonth).toBeNull();
    expect(byHand.changed).toBe(false);
  });

  it("leaves out credits older than the app keeps", () => {
    const result = plan(stateWith(), [line("2023-01-08", 10, "DINING CREDIT")]);
    expect(result.tooOld).toBe(1);
    expect(result.changed).toBe(false);
  });
});

describe("how far back tracking is known", () => {
  it("moves back when the file runs up to the tracked period", () => {
    const result = plan(stateWith(), NOVEMBER);
    expect(result.state.cards[0].trackedSince).toBe("2026-11-03");
  });

  it("stays put when months lie between the file and the tracked period", () => {
    const spring = [
      line("2026-03-03", -20, "TRADER JOES"),
      line("2026-03-08", 10, "DINING CREDIT"),
    ];
    const result = plan(stateWith(), spring);
    expect(result.credits).toHaveLength(1);
    expect(result.state.cards[0].trackedSince).toBe("2026-12-01");
  });
});

describe("a statement and a bank sync describing the same line", () => {
  const account = {
    accountKey: "simplefin:acct-1",
    externalAccountId: "acct-1",
    debtId: "debt-1",
    names: ["Gold Card"],
  };
  const tx = (key: string, postedAt: string, amount: number, description: string) => ({
    key,
    externalAccountId: "acct-1",
    postedAt,
    amount,
    description,
    pending: false,
  });

  it("skips a credit the bank already recorded, one for one", () => {
    const state = stateWith({
      usage: [
        {
          id: "bank-1",
          cardId: "gold",
          benefitId: "dining",
          amount: 10,
          date: "2026-11-09",
          source: "credit",
        },
      ],
    });
    const result = plan(state, [
      line("2026-11-08", 10, "DINING CREDIT"),
      line("2026-11-08", 10, "DINING CREDIT"),
    ]);
    expect(result.alreadyCounted).toBe(1);
    expect(result.credits).toHaveLength(1);
  });

  it("skips a credit already labelled by hand on a statement row in the inbox", () => {
    const state = stateWith({
      usage: [
        {
          id: `${INBOX_STATEMENT_RECORD_PREFIX}csv-abc`,
          cardId: "gold",
          benefitId: "dining",
          amount: 10,
          date: "2026-11-08",
          source: "credit",
        },
      ],
    });
    const result = plan(state, [line("2026-11-08", 10, "DINING CREDIT")]);
    expect(result.alreadyCounted).toBe(1);
    expect(result.credits).toHaveLength(0);
  });

  it("lets the bank's record replace an imported credit", () => {
    const imported = plan(stateWith({ cards: [gold({ accountKey: account.accountKey })] }), [
      line("2026-11-08", 10, "DINING CREDIT"),
    ]).state;
    const synced = planCardBenefitsSync({
      state: imported,
      accounts: [account],
      transactions: [tx("bank-1", "2026-11-09", 10, "DINING CREDIT")],
      nowISO: NOW_ISO,
    }).state;
    expect(synced.usage.map((u) => u.id)).toEqual(["bank-1"]);
  });

  it("does the same for interest, in both directions", () => {
    const imported = plan(stateWith(), [
      line("2026-11-20", -31.17, "INTEREST CHARGE ON PURCHASES"),
    ]).state;
    const synced = planInterestSync({
      records: imported.interest ?? [],
      accounts: [account],
      transactions: [tx("bank-i", "2026-11-21", -31.17, "INTEREST CHARGE ON PURCHASES")],
    });
    expect(synced.records.map((r) => r.id)).toEqual(["bank-i"]);

    const after = plan(
      stateWith({ interest: synced.records }),
      [line("2026-11-20", -31.17, "INTEREST CHARGE ON PURCHASES")]
    );
    expect(after.changed).toBe(false);
    expect(after.alreadyCounted).toBe(1);
  });
});

describe("turning a CSV into lines", () => {
  it("reads a card export whose charges are positive", () => {
    const csv = [
      "Date,Description,Amount",
      "11/03/2026,TRADER JOES,42.50",
      "11/05/2026,SHELL OIL,30.00",
      "11/08/2026,DINING CREDIT,-10.00",
      "11/20/2026,INTEREST CHARGE ON PURCHASES,31.17",
    ].join("\n");
    const read = readStatementLines(csv);
    if (!read.ok) throw new Error(read.reason);
    expect(read.lines.map((l) => l.amount)).toEqual([-42.5, -30, 10, -31.17]);
    const result = plan(stateWith(), read.lines);
    expect(result.credits).toHaveLength(1);
    expect(result.interest).toHaveLength(1);
  });

  it("refuses a file it cannot place the columns of, and an empty one", () => {
    expect(readStatementLines("Foo,Bar\nhello,world\nmore,text")).toEqual({
      ok: false,
      reason: "columns",
    });
    expect(readStatementLines("")).toMatchObject({ ok: false });
  });
});
