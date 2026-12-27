/**
 * BudgetArk - Bridge Layout Storage
 * File: src/storage/bridgeLayoutStorage.ts
 *
 * Which Bridge cards the user has hidden (Bridge -> Customize). Stores the
 * hidden ones, not the shown ones, so a card added in a later version is
 * visible by default. Per-device and cosmetic: not synced, not exported, and
 * kept by Reset All Data like the theme. To make another card hideable, add
 * its id here and its label to bridge.screen.customize.cards.
 */

import * as EncryptedStorage from "./encryptedStorage";

const LAYOUT_KEY = "@budgetark_bridge_hidden_cards" as const;

export const HIDEABLE_BRIDGE_CARDS = ["thisMonth"] as const;
export type BridgeCardId = (typeof HIDEABLE_BRIDGE_CARDS)[number];

/** Unknown ids and unreadable values are dropped: the card is then shown. */
export const getHiddenBridgeCards = async (): Promise<BridgeCardId[]> => {
  const raw = await EncryptedStorage.getItem(LAYOUT_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? HIDEABLE_BRIDGE_CARDS.filter((id) => parsed.includes(id))
      : [];
  } catch {
    return [];
  }
};

export const setBridgeCardHidden = async (
  id: BridgeCardId,
  hidden: boolean
): Promise<BridgeCardId[]> => {
  const current = await getHiddenBridgeCards();
  const next = HIDEABLE_BRIDGE_CARDS.filter((card) =>
    card === id ? hidden : current.includes(card)
  );
  await EncryptedStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
  return next;
};
