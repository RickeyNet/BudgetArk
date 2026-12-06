/**
 * BudgetArk - Card insights: validation and backup shape (pure)
 * File: src/utils/cardInsightsBackup.ts
 *
 * One place that decides what a well-formed card-insights state is, used
 * by both the storage read and the backup import, so a file from outside
 * is held to exactly the standard of the device's own data (fail closed:
 * malformed records are dropped, never guessed at).
 *
 * Also the backup shape. A backup must not carry bank-connection
 * pointers (connection ids are per-device and credential-adjacent, and
 * would be dead on another phone), so cards are exported WITHOUT their
 * account link and "do not re-add" markers are left out. After a restore
 * the next bank sync re-attaches an account to its card through the
 * Debts-tab card they share.
 */

import type { CardProductDef } from "../data/cardBenefitsCatalog";
import {
  isCustomProductId,
  type BenefitUsage,
  type CardBenefitsState,
  type TrackedCard,
} from "./cardBenefits";

const isString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isTrackedCard = (value: unknown): value is TrackedCard => {
  if (!value || typeof value !== "object") return false;
  const card = value as Record<string, unknown>;
  return (
    isString(card.id) &&
    isString(card.productId) &&
    isString(card.trackedSince) &&
    (card.source === "auto" || card.source === "manual") &&
    (card.accountKey === undefined || isString(card.accountKey)) &&
    (card.debtId === undefined || isString(card.debtId)) &&
    (card.perkValues === undefined ||
      (typeof card.perkValues === "object" &&
        card.perkValues !== null &&
        !Array.isArray(card.perkValues) &&
        Object.values(card.perkValues).every(
          (v) => typeof v === "number" && Number.isFinite(v) && v > 0
        ))) &&
    (card.anniversaryMonth === undefined ||
      (typeof card.anniversaryMonth === "number" &&
        Number.isInteger(card.anniversaryMonth) &&
        card.anniversaryMonth >= 1 &&
        card.anniversaryMonth <= 12))
  );
};

const isBenefitUsage = (value: unknown): value is BenefitUsage => {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    isString(record.id) &&
    isString(record.cardId) &&
    isString(record.benefitId) &&
    isString(record.date) &&
    typeof record.amount === "number" &&
    Number.isFinite(record.amount) &&
    record.amount >= 0 &&
    (record.source === "credit" || record.source === "manual")
  );
};

const isInterestRecord = (
  value: unknown
): value is NonNullable<CardBenefitsState["interest"]>[number] => {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    isString(record.id) &&
    isString(record.debtId) &&
    isString(record.date) &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
    typeof record.amount === "number" &&
    Number.isFinite(record.amount) &&
    record.amount > 0 &&
    (record.source === "bank" || record.source === "manual")
  );
};

const CADENCES = ["monthly", "quarterly", "semiannual", "annual"];

/** A hand-described card: every field the summary maths reads is checked. */
const isCustomProduct = (value: unknown): value is CardProductDef => {
  if (!value || typeof value !== "object") return false;
  const product = value as Record<string, unknown>;
  return (
    isString(product.id) &&
    isCustomProductId(product.id) &&
    typeof product.name === "string" &&
    typeof product.issuer === "string" &&
    typeof product.annualFee === "number" &&
    Number.isFinite(product.annualFee) &&
    product.annualFee >= 0 &&
    Array.isArray(product.namePatterns) &&
    Array.isArray(product.benefits) &&
    product.benefits.every((entry: unknown) => {
      if (!entry || typeof entry !== "object") return false;
      const benefit = entry as Record<string, unknown>;
      return (
        isString(benefit.id) &&
        typeof benefit.name === "string" &&
        typeof benefit.amount === "number" &&
        Number.isFinite(benefit.amount) &&
        benefit.amount >= 0 &&
        typeof benefit.cadence === "string" &&
        CADENCES.includes(benefit.cadence) &&
        (benefit.basis === "calendar" || benefit.basis === "cardYear") &&
        (benefit.tracking === "manual" || benefit.tracking === "statementCredit")
      );
    })
  );
};

/** A validated state, or null when the value is not an object at all. */
export const parseCardBenefitsState = (
  value: unknown
): CardBenefitsState | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const parsed = value as Record<string, unknown>;
  return {
    cards: Array.isArray(parsed.cards) ? parsed.cards.filter(isTrackedCard) : [],
    usage: Array.isArray(parsed.usage) ? parsed.usage.filter(isBenefitUsage) : [],
    customProducts: Array.isArray(parsed.customProducts)
      ? parsed.customProducts.filter(isCustomProduct)
      : [],
    interest: Array.isArray(parsed.interest)
      ? parsed.interest.filter(isInterestRecord)
      : [],
  };
};

const withoutBankLink = (card: TrackedCard): TrackedCard => {
  const { accountKey: _accountKey, label: _label, ...rest } = card;
  return rest;
};

/**
 * The state as it goes into a backup: no account pointers, no removal
 * markers (they only exist to stop a specific account being re-added).
 * Null when there is nothing worth writing.
 */
export const cardInsightsForBackup = (
  state: CardBenefitsState
): CardBenefitsState | null => {
  const cards = state.cards.filter((card) => !card.removedAt).map(withoutBankLink);
  const cardIds = new Set(cards.map((card) => card.id));
  const backup: CardBenefitsState = {
    cards,
    usage: state.usage.filter((record) => cardIds.has(record.cardId)),
    customProducts: state.customProducts ?? [],
    interest: state.interest ?? [],
  };
  return cards.length > 0 || (backup.interest?.length ?? 0) > 0 ? backup : null;
};

/**
 * Validate a backup's card insights. Account pointers are stripped again
 * here: a file is untrusted, and an older or edited one must not be able
 * to plant a connection reference.
 */
export const sanitizeImportedCardInsights = (
  value: unknown
): CardBenefitsState | undefined => {
  const parsed = parseCardBenefitsState(value);
  if (!parsed) return undefined;
  return cardInsightsForBackup(parsed) ?? undefined;
};

/**
 * Merge a backup into what is already on the device (import "merge"
 * mode). The device wins every conflict - its cards are the ones wired
 * to live bank connections:
 *  - a backup card is added only when the device has no card with its id
 *    or for the same Debts-tab card;
 *  - usage and interest are unioned by id, for cards that survive;
 *  - a typed interest month is dropped when the other side has the
 *    bank's figure for that card and month (never both).
 */
export const mergeCardInsights = (
  local: CardBenefitsState,
  incoming: CardBenefitsState
): CardBenefitsState => {
  const cards = [...local.cards];
  for (const card of incoming.cards) {
    const clash = cards.some(
      (mine) =>
        mine.id === card.id ||
        (card.debtId !== undefined && mine.debtId === card.debtId)
    );
    if (!clash) cards.push(card);
  }
  const cardIds = new Set(cards.map((card) => card.id));
  const byId = <T extends { id: string }>(mine: readonly T[], theirs: readonly T[]): T[] => {
    const seen = new Set(mine.map((item) => item.id));
    return [...mine, ...theirs.filter((item) => !seen.has(item.id))];
  };
  const interest = byId(local.interest ?? [], incoming.interest ?? []);
  const bankMonths = new Set(
    interest
      .filter((record) => record.source === "bank")
      .map((record) => `${record.debtId}:${record.date.slice(0, 7)}`)
  );
  return {
    cards,
    usage: byId(local.usage, incoming.usage).filter((record) =>
      cardIds.has(record.cardId)
    ),
    customProducts: byId(local.customProducts ?? [], incoming.customProducts ?? []),
    interest: interest.filter(
      (record) =>
        record.source === "bank" ||
        !bankMonths.has(`${record.debtId}:${record.date.slice(0, 7)}`)
    ),
  };
};
