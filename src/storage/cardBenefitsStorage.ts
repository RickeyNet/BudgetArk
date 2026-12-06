/**
 * BudgetArk - Card Benefits Storage
 * File: src/storage/cardBenefitsStorage.ts
 *
 * Card insights state: which cards are tracked, the credits seen (or
 * hand-marked) on each, hand-described cards, perk values and interest.
 * PER-DEVICE and never partner-synced: a tracked card points at a bank
 * connection's account id, which means nothing on a partner's phone.
 * It IS included in backups (see utils/cardInsightsBackup.ts), with the
 * connection pointers stripped, because typed interest, perk values and
 * hand-described cards cannot be rebuilt from a bank sync.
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
  const next = update(current);
  if (next !== current) await saveCardBenefitsState(next);
  return next;
};

export const clearCardBenefitsState = async (): Promise<void> => {
  await EncryptedStorage.removeItem(STORAGE_KEY);
};
