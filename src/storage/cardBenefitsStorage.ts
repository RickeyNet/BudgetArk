/**
 * BudgetArk - Card Benefits Storage
 * File: src/storage/cardBenefitsStorage.ts
 *
 * Card insights state: which cards are tracked, the credits seen (or
 * hand-marked) on each, hand-described cards, perk values and interest.
 * One blob per device: a tracked card points at a bank connection's
 * account id, which means nothing on another phone. Two things leave
 * with those pointers stripped: backups (utils/cardInsightsBackup.ts)
 * and, when the user has Card insights ticked under "What syncs",
 * partner sync (utils/cardInsightsSync.ts), which shares it per
 * Debts-tab card. Local writes are stamped here for that sync.
 *
 * Reads go through parseCardBenefitsState, which drops anything
 * malformed (fail closed) before it can reach the summary maths.
 */

import * as EncryptedStorage from "./encryptedStorage";
import {
  EMPTY_CARD_BENEFITS_STATE,
  type CardBenefitsState,
} from "../utils/cardBenefits";
import { parseCardBenefitsState } from "../utils/cardInsightsBackup";
import {
  applySyncedCardInsights,
  stampCardInsightsTouched,
  type SyncedCardInsights,
} from "../utils/cardInsightsSync";

const STORAGE_KEY = "@budgetark_card_benefits" as const;

export const getCardBenefitsState = async (): Promise<CardBenefitsState> => {
  const raw = await EncryptedStorage.getItem(STORAGE_KEY);
  if (!raw) return EMPTY_CARD_BENEFITS_STATE;
  try {
    return parseCardBenefitsState(JSON.parse(raw)) ?? EMPTY_CARD_BENEFITS_STATE;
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
  const updated = update(current);
  if (updated === current) return current;
  // Every local edit lands here, so this is the one place parts are
  // stamped for partner sync - no edit path has to remember to.
  const next = stampCardInsightsTouched(current, updated, new Date().toISOString());
  await saveCardBenefitsState(next);
  return next;
};

/**
 * Merge card insights a partner sent. Deliberately NOT through
 * updateCardBenefitsState: a received part keeps the partner's stamp,
 * and restamping it "now" would bounce it back on every sync. Returns
 * how many parts were applied.
 */
export const applyCardInsightsFromSync = async (
  parts: readonly SyncedCardInsights[]
): Promise<number> => {
  if (parts.length === 0) return 0;
  const current = await getCardBenefitsState();
  const { state, applied } = applySyncedCardInsights(current, parts);
  if (applied > 0) await saveCardBenefitsState(state);
  return applied;
};

export const clearCardBenefitsState = async (): Promise<void> => {
  await EncryptedStorage.removeItem(STORAGE_KEY);
};
