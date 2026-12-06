/**
 * BudgetArk - Card statement import (pure)
 * File: src/utils/cardStatementImport.ts
 *
 * Reads a card's statement file for the only three kinds of line Card
 * insights cares about - a benefit credit, the annual fee and an interest
 * charge - and records them straight on that card. Everything else in
 * the file (every purchase and payment) is ignored: nothing is sent to
 * the Review Inbox and no budget entry is created. That is the point of
 * it: a card that is not connected to a bank, or whose history is older
 * than the connection reaches, can be caught up in one step without a
 * few hundred rows to approve.
 *
 * The file is parsed by utils/bankCsvImport (the same reader the Review
 * Inbox import uses); this module only decides what the parsed lines
 * mean. Detection is deliberately the same as the bank sync's
 * (matchCreditBenefit, isInterestCharge, ANNUAL_FEE_PATTERNS), so a line
 * is read the same way whichever road it arrives by, including anything
 * the user taught the card from the inbox.
 *
 * Counting once:
 *  - a line's id comes from its day, amount, description and position
 *    among identical lines, so importing the same file again, or an
 *    overlapping one, adds nothing;
 *  - a line the bank sync already recorded (same card, same benefit or
 *    interest, same amount, within STATEMENT_DUPLICATE_DAYS) is skipped,
 *    and the sync planners drop a statement record when the bank later
 *    reports its twin.
 *
 * Which way round the amounts are: card exports disagree on whether a
 * charge is positive. The reader guesses from the majority; here an
 * interest or annual-fee line, which can only be a charge, overrules the
 * guess when every such line in the file points the other way.
 */

import {
  ANNUAL_FEE_PATTERNS,
  STATEMENT_RECORD_PREFIX,
  USAGE_RETENTION_DAYS,
  isInboxStatementRecordId,
  isStatementRecordId,
  matchCreditBenefit,
  matchesAnyPattern,
  parseBenefitDate,
  resolveCardProduct,
  sameChargeWindow,
  toDateKey,
  type BenefitUsage,
  type CardBenefitsState,
  type TrackedCard,
} from "./cardBenefits";
import { isInterestCharge, manualInterestId, type InterestRecord } from "./cardInterest";
import { roundToCents } from "./money";
import {
  MAX_STATEMENT_ROWS,
  guessBankCsvMapping,
  isMappingComplete,
  parseStatementCsv,
  parseStatementRows,
  type BankCsvMapping,
} from "./bankCsvImport";

const DAY_MS = 86_400_000;

/**
 * How close the newest line of a file must come to the day tracking
 * began for the file to extend it backwards. An older file with a gap
 * after it says nothing about the months in between, so it must not turn
 * them into "missed".
 */
export const STATEMENT_JOIN_DAYS = 7;

/** One parsed statement row. `amount` is negative for a charge. */
export interface StatementLine {
  /** Deterministic within the file (bankCsvImport's statementTransactionId). */
  id: string;
  postedAt: string;
  amount: number;
  description: string;
}

export interface CardStatementPlan {
  state: CardBenefitsState;
  /** True when importing would change anything. */
  changed: boolean;
  /** False when the Debts-tab card has no card type, so only interest is read. */
  hasCardType: boolean;
  /** Benefit credits that would be added, newest first. */
  credits: { benefitId: string; benefitName: string; amount: number; date: string }[];
  /** Interest charges that would be added, newest first. */
  interest: { amount: number; date: string }[];
  /** Matching lines skipped because they are already recorded. */
  alreadyCounted: number;
  /** Matching lines too old to keep (see USAGE_RETENTION_DAYS). */
  tooOld: number;
  /** Renewal month learned from an annual-fee line, when it changed. */
  renewalMonth: number | null;
  /** Lines read, and the first and last day they cover. */
  lines: number;
  from: string | null;
  to: string | null;
  /** The file's charges turned out to be signed the other way round. */
  flipped: boolean;
}

export const statementRecordId = (debtId: string, lineId: string): string =>
  `${STATEMENT_RECORD_PREFIX}${debtId}:${lineId}`;

const isAnnualFeeLine = (description: string): boolean =>
  matchesAnyPattern(description, ANNUAL_FEE_PATTERNS);

/**
 * Work out what a statement file adds to one Debts-tab card. Pure: the
 * caller shows the result and, if the user agrees, stores `state`.
 */
export const planCardStatementImport = (input: {
  state: CardBenefitsState;
  debtId: string;
  lines: readonly StatementLine[];
  nowISO: string;
}): CardStatementPlan => {
  const { state, debtId } = input;
  const now = parseBenefitDate(input.nowISO) ?? new Date(input.nowISO);
  const today = toDateKey(now);
  const oldest = toDateKey(new Date(now.getTime() - USAGE_RETENTION_DAYS * DAY_MS));

  const dated = input.lines
    .map((line) => {
      const date = parseBenefitDate(line.postedAt);
      return date ? { ...line, date: toDateKey(date), month: date.getMonth() + 1 } : null;
    })
    .filter((line): line is NonNullable<typeof line> => line !== null)
    .filter((line) => line.date <= today);

  // Lines that can only be charges settle which sign a charge has.
  const anchors = dated.filter(
    (line) => isInterestCharge(line.description) || isAnnualFeeLine(line.description)
  );
  const flipped =
    anchors.length > 0 && anchors.every((line) => line.amount > 0);
  const lines = dated.map((line) => ({
    ...line,
    flow: flipped ? -line.amount : line.amount,
  }));

  const sortedDays = lines.map((line) => line.date).sort();
  const from = sortedDays[0] ?? null;
  const to = sortedDays[sortedDays.length - 1] ?? null;

  const found = state.cards.find((c) => c.debtId === debtId && !c.removedAt);
  const product = found ? resolveCardProduct(state, found.productId) : undefined;
  const card: TrackedCard | undefined = found && product ? { ...found } : undefined;

  let alreadyCounted = 0;
  let tooOld = 0;
  let renewalMonth: number | null = null;
  let cardChanged = false;

  /* ── Benefit credits and the annual fee ── */
  const addedUsage: BenefitUsage[] = [];
  const credits: CardStatementPlan["credits"] = [];
  if (card && product) {
    const known = new Set(state.usage.map((record) => record.id));
    const fromBank = state.usage.filter(
      (record) =>
        record.cardId === card.id &&
        record.source === "credit" &&
        // A credit labelled by hand on a statement row in the Review
        // Inbox is the same line under another id, so it counts here.
        (!isStatementRecordId(record.id) || isInboxStatementRecordId(record.id))
    );
    const claimed = new Set<string>();

    for (const line of lines) {
      if (line.flow < 0) {
        if (
          card.anniversarySource !== "manual" &&
          isAnnualFeeLine(line.description) &&
          Math.abs(line.flow) >= product.annualFee * 0.5 &&
          card.anniversaryMonth !== line.month
        ) {
          card.anniversaryMonth = line.month;
          card.anniversarySource = "auto";
          renewalMonth = line.month;
          cardChanged = true;
        }
        continue;
      }
      if (!(line.flow > 0)) continue;
      const benefit = matchCreditBenefit(card, product, line.description);
      if (!benefit) continue;
      const id = statementRecordId(debtId, line.id);
      if (card.ignoredUsageIds?.includes(id)) continue;
      if (line.date < oldest) {
        tooOld += 1;
        continue;
      }
      const amount = roundToCents(line.flow);
      if (known.has(id)) {
        alreadyCounted += 1;
        continue;
      }
      const twin = fromBank.find(
        (record) =>
          !claimed.has(record.id) &&
          record.benefitId === benefit.id &&
          record.amount === amount &&
          sameChargeWindow(record.date, line.date)
      );
      if (twin) {
        claimed.add(twin.id);
        alreadyCounted += 1;
        continue;
      }
      known.add(id);
      if (!card.confirmedBenefits?.includes(benefit.id)) {
        card.confirmedBenefits = [...(card.confirmedBenefits ?? []), benefit.id];
        cardChanged = true;
      }
      addedUsage.push({
        id,
        cardId: card.id,
        benefitId: benefit.id,
        amount,
        date: line.date,
        source: "credit",
      });
      credits.push({
        benefitId: benefit.id,
        benefitName: benefit.name,
        amount,
        date: line.date,
      });
    }

    // The file shows every credit in its range, so "nothing posted" is
    // known that far back - but only when the range reaches the time
    // already being tracked.
    if (from && to && from < card.trackedSince) {
      const tracked = parseBenefitDate(card.trackedSince);
      const last = parseBenefitDate(to);
      if (
        tracked &&
        last &&
        last.getTime() >= tracked.getTime() - STATEMENT_JOIN_DAYS * DAY_MS
      ) {
        card.trackedSince = from;
        cardChanged = true;
      }
    }
  }

  /* ── Interest ── */
  const existingInterest: InterestRecord[] = state.interest ?? [];
  const knownInterest = new Set(existingInterest.map((record) => record.id));
  const bankInterest = existingInterest.filter(
    (record) =>
      record.debtId === debtId &&
      record.source === "bank" &&
      !isStatementRecordId(record.id)
  );
  const claimedInterest = new Set<string>();
  const addedInterest: InterestRecord[] = [];
  for (const line of lines) {
    if (!(line.flow < 0) || !isInterestCharge(line.description)) continue;
    const id = statementRecordId(debtId, line.id);
    const amount = roundToCents(Math.abs(line.flow));
    if (knownInterest.has(id)) {
      alreadyCounted += 1;
      continue;
    }
    const twin = bankInterest.find(
      (record) =>
        !claimedInterest.has(record.id) &&
        record.amount === amount &&
        sameChargeWindow(record.date, line.date)
    );
    if (twin) {
      claimedInterest.add(twin.id);
      alreadyCounted += 1;
      continue;
    }
    knownInterest.add(id);
    // Stored as bank-reported: it is the issuer's own figure, so like a
    // synced charge it replaces a hand-typed amount for its month.
    addedInterest.push({ id, debtId, date: line.date, amount, source: "bank" });
  }

  const newestFirst = <T extends { date: string }>(items: T[]): T[] =>
    items.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const changed = cardChanged || addedUsage.length > 0 || addedInterest.length > 0;
  let next = state;
  if (changed) {
    const typedOver = new Set(
      addedInterest.map((record) => manualInterestId(debtId, record.date.slice(0, 7)))
    );
    next = {
      ...state,
      cards:
        card && cardChanged
          ? state.cards.map((existing) =>
              existing.id === card.id ? { ...card, updatedAt: input.nowISO } : existing
            )
          : state.cards,
      usage: addedUsage.length > 0 ? [...state.usage, ...addedUsage] : state.usage,
      interest:
        addedInterest.length > 0
          ? [
              ...existingInterest.filter((record) => !typedOver.has(record.id)),
              ...addedInterest,
            ]
          : state.interest,
    };
  }

  return {
    state: next,
    changed,
    hasCardType: Boolean(card),
    credits: newestFirst(credits),
    interest: newestFirst(
      addedInterest.map((record) => ({ amount: record.amount, date: record.date }))
    ),
    alreadyCounted,
    tooOld,
    renewalMonth,
    lines: lines.length,
    from,
    to,
    flipped,
  };
};

export type StatementReadResult =
  | { ok: true; lines: StatementLine[]; skippedRows: number }
  | { ok: false; reason: "empty" | "columns" | "tooManyRows" };

/**
 * Turn a statement file's text into lines, with no questions asked: the
 * columns are taken from a mapping the user already confirmed for this
 * layout (`remembered`), otherwise guessed. Fails closed - when the date,
 * description or amount column cannot be placed the file is refused
 * rather than read on a hunch.
 */
export const readStatementLines = (
  text: string,
  remembered?: Partial<BankCsvMapping> | null
): StatementReadResult => {
  if (text.trim() === "") return { ok: false, reason: "empty" };
  let file: ReturnType<typeof parseStatementCsv>;
  try {
    // Throws when no row holds a date, which is a file with no
    // transactions in it as far as this import is concerned.
    file = parseStatementCsv(text);
  } catch {
    return { ok: false, reason: "columns" };
  }
  if (file.rows.length === 0) return { ok: false, reason: "empty" };
  if (file.rows.length > MAX_STATEMENT_ROWS) return { ok: false, reason: "tooManyRows" };
  const mapping =
    remembered && isMappingComplete(remembered) ? remembered : guessBankCsvMapping(file);
  if (!isMappingComplete(mapping)) return { ok: false, reason: "columns" };
  if (!mapping.dateColumn || !file.headers.includes(mapping.dateColumn)) {
    return { ok: false, reason: "columns" };
  }
  const parsed = parseStatementRows(file, mapping, "card-statement");
  if (parsed.transactions.length === 0) return { ok: false, reason: "columns" };
  return {
    ok: true,
    lines: parsed.transactions.map((tx) => ({
      id: tx.providerTxId,
      postedAt: tx.postedAt,
      amount: tx.amount,
      description: tx.description,
    })),
    skippedRows: parsed.skipped.length,
  };
};
