/**
 * BudgetArk - Card Benefits Storage
 * File: src/storage/cardBenefitsStorage.ts
 *
 * The Card Benefits tracker's state: which cards are tracked and the
 * credits seen (or hand-marked) on each. PER-DEVICE like the bank
 * connections that feed it - a tracked card points at a connection's
 * account id, which means nothing on a partner's phone - so it is never
 * synced and never exported. Losing it is cheap: the next bank sync
 * recognises the cards again and re-reads the credits still inside the
 * fetch window.
 *
 * Reads validate the shape and drop anything malformed (fail closed)
 * rather than letting a bad record reach the summary maths.
 */

import * as EncryptedStorage from "./encryptedStorage";
import {
  EMPTY_CARD_BENEFITS_STATE,
  type BenefitUsage,
  type CardBenefitsState,
  type TrackedCard,
} from "../utils/cardBenefits";

const STORAGE_KEY = "@budgetark_card_benefits" as const;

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

export const getCardBenefitsState = async (): Promise<CardBenefitsState> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEY);
  if (!raw) return EMPTY_CARD_BENEFITS_STATE;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return EMPTY_CARD_BENEFITS_STATE;
    return {
      cards: Array.isArray(parsed.cards) ? parsed.cards.filter(isTrackedCard) : [],
      usage: Array.isArray(parsed.usage) ? parsed.usage.filter(isBenefitUsage) : [],
    };
  } catch {
    return EMPTY_CARD_BENEFITS_STATE;
  }
};

export const saveCardBenefitsState = async (
  state: CardBenefitsState
): Promise<void> => {
  await EncryptedStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

/**
 * Read-modify-write in one step. `update` returns the next state, or the
 * same object to skip the write.
 */
export const updateCardBenefitsState = async (
  update: (state: CardBenefitsState) => CardBenefitsState
): Promise<CardBenefitsState> => {
  const current = await getCardBenefitsState();
  const next = update(current);
  if (next !== current) await saveCardBenefitsState(next);
  return next;
};

export const clearCardBenefitsState = async (): Promise<void> => {
  await EncryptedStorage.removeItem(STORAGE_KEY);
};
