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
import type { CardProductDef } from "../data/cardBenefitsCatalog";
import {
  EMPTY_CARD_BENEFITS_STATE,
  isCustomProductId,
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

export const getCardBenefitsState = async (): Promise<CardBenefitsState> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEY);
  if (!raw) return EMPTY_CARD_BENEFITS_STATE;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return EMPTY_CARD_BENEFITS_STATE;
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
