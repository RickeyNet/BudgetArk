/**
 * BudgetArk - Card insights over partner sync (pure)
 * File: src/utils/cardInsightsSync.ts
 *
 * Card insights is one blob per device, tied to that device's bank
 * connections. To share it with a partner it is cut into PARTS, each
 * belonging to one Debts-tab card (debts already sync, so both phones
 * agree on the id) and each with its own "last changed" stamp:
 *
 *   card      the card type, its benefit history and a hand-made product
 *   interest  the interest recorded for the card
 *   offers    intro-rate end and welcome bonus
 *   closed    "deleted from the Debts tab, insights kept"
 *
 * Parts merge last-write-wins, like every other synced collection. The
 * split is what keeps that fair: one partner typing a month's interest
 * must not overwrite the card type the other just set. An EMPTY part is
 * a real message - it is how a removal or a purge reaches the partner.
 *
 * What never travels: the bank-account pointer (`accountKey`, `label`)
 * and "do not re-add" markers. Connection ids are per-device and
 * credential-adjacent (security rule 5); a received card keeps whatever
 * account this phone had attached to it.
 *
 * Facts read from a bank (detected credits, bank-reported interest,
 * bonus spend per day) are unioned in on receipt and never dropped by
 * the partner's copy: only one of the two phones may be connected to the
 * card's bank, and the other must not erase what it cannot see.
 */

import {
  isCustomProductId,
  type CardBenefitsState,
  type CardOffers,
  type TrackedCard,
} from "./cardBenefits";
import { parseCardBenefitsState } from "./cardInsightsBackup";

export const CARD_INSIGHT_PARTS = ["card", "interest", "offers", "closed"] as const;
export type CardInsightPart = (typeof CARD_INSIGHT_PARTS)[number];

/** One part of one card's insights, as it goes over the wire. */
export interface SyncedCardInsights {
  debtId: string;
  part: CardInsightPart;
  /** ISO time the part last changed on the sending side. */
  updatedAt: string;
  /** Only this part's fields, for this card; all-empty means "removed". */
  state: CardBenefitsState;
}

/** A hostile or corrupt peer must not be able to bloat storage. */
export const MAX_SYNCED_CARD_PARTS = 2000;

const EPOCH = "1970-01-01T00:00:00.000Z";

const touchKey = (part: CardInsightPart, debtId: string): string =>
  `${part}|${debtId}`;

const withoutBankLink = (card: TrackedCard): TrackedCard => {
  const { accountKey: _accountKey, label: _label, ...rest } = card;
  return rest;
};

const customIdFor = (debtId: string): string => `custom:${debtId}`;

/** This part of this card, in wire shape (no bank pointers). */
const partOf = (
  state: CardBenefitsState,
  part: CardInsightPart,
  debtId: string
): CardBenefitsState => {
  if (part === "card") {
    const cards = state.cards
      .filter((card) => card.debtId === debtId && !card.removedAt)
      .map(withoutBankLink);
    const ids = new Set(cards.map((card) => card.id));
    return {
      cards,
      usage: state.usage.filter((record) => ids.has(record.cardId)),
      customProducts: (state.customProducts ?? []).filter(
        (product) =>
          product.id === customIdFor(debtId) &&
          cards.some((card) => card.productId === product.id)
      ),
    };
  }
  if (part === "interest") {
    return {
      cards: [],
      usage: [],
      interest: (state.interest ?? []).filter((record) => record.debtId === debtId),
    };
  }
  if (part === "offers") {
    const offers = state.offers?.[debtId];
    return { cards: [], usage: [], offers: offers ? { [debtId]: offers } : {} };
  }
  return {
    cards: [],
    usage: [],
    closedCards: (state.closedCards ?? []).filter((card) => card.debtId === debtId),
  };
};

const isEmptyPart = (state: CardBenefitsState): boolean =>
  state.cards.length === 0 &&
  state.usage.length === 0 &&
  (state.customProducts ?? []).length === 0 &&
  (state.interest ?? []).length === 0 &&
  Object.keys(state.offers ?? {}).length === 0 &&
  (state.closedCards ?? []).length === 0;

/**
 * What a part looks like for "did it change?". A card's own `updatedAt`
 * is left out: attaching a bank account bumps it, and that is a
 * device-local event the partner has no use for.
 */
const fingerprint = (state: CardBenefitsState): string =>
  JSON.stringify({
    ...state,
    cards: state.cards.map(({ updatedAt: _updatedAt, ...card }) => card),
  });

/** Every Debts-tab card id the state says anything about. */
const debtIdsIn = (state: CardBenefitsState): Set<string> => {
  const ids = new Set<string>();
  for (const card of state.cards) {
    if (card.debtId && !card.removedAt) ids.add(card.debtId);
  }
  for (const record of state.interest ?? []) ids.add(record.debtId);
  for (const debtId of Object.keys(state.offers ?? {})) ids.add(debtId);
  for (const card of state.closedCards ?? []) ids.add(card.debtId);
  return ids;
};

/**
 * Stamp every part that differs between two states. Run by storage on
 * each local write, so no edit path has to remember to do it. Returns
 * `after` itself when nothing shareable changed.
 */
export const stampCardInsightsTouched = (
  before: CardBenefitsState,
  after: CardBenefitsState,
  nowISO: string
): CardBenefitsState => {
  const ids = new Set([...debtIdsIn(before), ...debtIdsIn(after)]);
  let touched: Record<string, string> | null = null;
  for (const debtId of ids) {
    for (const part of CARD_INSIGHT_PARTS) {
      if (
        fingerprint(partOf(before, part, debtId)) !==
        fingerprint(partOf(after, part, debtId))
      ) {
        touched = touched ?? { ...(after.touched ?? {}) };
        touched[touchKey(part, debtId)] = nowISO;
      }
    }
  }
  return touched ? { ...after, touched } : after;
};

const timeOf = (iso: string | undefined): number => {
  const ms = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * The parts to send: those changed after `sinceMs`, or everything on a
 * full send (`sinceMs` null). Parts that have data but were never
 * stamped (written before stamping existed, or restored from a backup)
 * go out on full sends only, dated at the epoch so they can fill a gap
 * on the partner's phone but never overwrite anything there.
 */
export const cardInsightsPartsToSend = (
  state: CardBenefitsState,
  sinceMs: number | null
): SyncedCardInsights[] => {
  const out: SyncedCardInsights[] = [];
  const seen = new Set<string>();
  const push = (part: CardInsightPart, debtId: string) => {
    const key = touchKey(part, debtId);
    if (seen.has(key)) return;
    seen.add(key);
    const stamp = state.touched?.[key];
    const data = partOf(state, part, debtId);
    if (!stamp && isEmptyPart(data)) return;
    if (sinceMs !== null && !(stamp && timeOf(stamp) > sinceMs)) return;
    out.push({ debtId, part, updatedAt: stamp ?? EPOCH, state: data });
  };
  for (const key of Object.keys(state.touched ?? {})) {
    const at = key.indexOf("|");
    const part = key.slice(0, at) as CardInsightPart;
    if (at > 0 && CARD_INSIGHT_PARTS.includes(part)) push(part, key.slice(at + 1));
  }
  for (const debtId of debtIdsIn(state)) {
    for (const part of CARD_INSIGHT_PARTS) push(part, debtId);
  }
  return out;
};

/**
 * Validate parts from a partner, fail closed. Returns null when the
 * value is not a well-formed list at all (the caller rejects the diff);
 * inside a well-formed part, anything that does not belong to that card
 * and that part is dropped, and bank pointers are stripped even though a
 * correct sender never includes them.
 */
export const sanitizeSyncedCardInsights = (
  value: unknown
): SyncedCardInsights[] | null => {
  if (!Array.isArray(value) || value.length > MAX_SYNCED_CARD_PARTS) return null;
  const out: SyncedCardInsights[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const raw = entry as Record<string, unknown>;
    const { debtId, part, updatedAt } = raw;
    if (
      typeof debtId !== "string" ||
      debtId.length === 0 ||
      debtId.includes("|") ||
      typeof part !== "string" ||
      !CARD_INSIGHT_PARTS.includes(part as CardInsightPart) ||
      typeof updatedAt !== "string" ||
      !Number.isFinite(new Date(updatedAt).getTime())
    ) {
      return null;
    }
    const parsed = parseCardBenefitsState(raw.state);
    if (!parsed) return null;
    const owned: CardBenefitsState = {
      ...parsed,
      touched: undefined,
      cards: parsed.cards
        .filter((card) => card.debtId === debtId && !card.removedAt)
        .map(withoutBankLink),
      customProducts: (parsed.customProducts ?? []).filter(
        (product) => isCustomProductId(product.id) && product.id === customIdFor(debtId)
      ),
    };
    out.push({
      debtId,
      part: part as CardInsightPart,
      updatedAt,
      state: partOf(owned, part as CardInsightPart, debtId),
    });
  }
  return out;
};

/** Per-day bonus spend is a bank fact: keep the larger figure for a day. */
const mergeOffers = (
  incoming: CardOffers | undefined,
  local: CardOffers | undefined
): CardOffers | undefined => {
  if (!incoming?.bonus || !local?.bonus) return incoming;
  if (
    incoming.bonus.start !== local.bonus.start ||
    incoming.bonus.deadline !== local.bonus.deadline
  ) {
    return incoming;
  }
  const spendByDay = { ...(incoming.bonus.spendByDay ?? {}) };
  for (const [day, amount] of Object.entries(local.bonus.spendByDay ?? {})) {
    if (amount > (spendByDay[day] ?? 0)) spendByDay[day] = amount;
  }
  return { ...incoming, bonus: { ...incoming.bonus, spendByDay } };
};

const applyPart = (
  state: CardBenefitsState,
  incoming: SyncedCardInsights
): CardBenefitsState => {
  const { debtId, part } = incoming;
  const theirs = incoming.state;

  if (part === "interest") {
    const ids = new Set((theirs.interest ?? []).map((record) => record.id));
    const mine = (state.interest ?? []).filter((record) => record.debtId === debtId);
    const merged = [
      ...(theirs.interest ?? []),
      ...mine.filter((record) => record.source === "bank" && !ids.has(record.id)),
    ];
    const bankMonths = new Set(
      merged
        .filter((record) => record.source === "bank")
        .map((record) => record.date.slice(0, 7))
    );
    return {
      ...state,
      interest: [
        ...(state.interest ?? []).filter((record) => record.debtId !== debtId),
        // The bank's figure for a month replaces a typed one, never adds to it.
        ...merged.filter(
          (record) =>
            record.source === "bank" || !bankMonths.has(record.date.slice(0, 7))
        ),
      ],
    };
  }

  if (part === "offers") {
    const offers = { ...(state.offers ?? {}) };
    const merged = mergeOffers(theirs.offers?.[debtId], offers[debtId]);
    if (merged) offers[debtId] = merged;
    else delete offers[debtId];
    return { ...state, offers };
  }

  if (part === "closed") {
    return {
      ...state,
      closedCards: [
        ...(state.closedCards ?? []).filter((card) => card.debtId !== debtId),
        ...(theirs.closedCards ?? []),
      ],
    };
  }

  // part === "card"
  const localCards = state.cards.filter((card) => card.debtId === debtId);
  const localIds = new Set(localCards.map((card) => card.id));
  const localLive = localCards.find((card) => !card.removedAt);
  const linked = localCards.find((card) => card.accountKey);
  const others = state.cards.filter((card) => card.debtId !== debtId);
  const otherUsage = state.usage.filter((record) => !localIds.has(record.cardId));
  const otherProducts = (state.customProducts ?? []).filter(
    (product) => product.id !== customIdFor(debtId)
  );

  if (theirs.cards.length === 0) {
    // Removed on the partner's side. A card this phone has wired to a
    // bank account leaves its marker, so the next sync does not re-add it.
    return {
      ...state,
      cards: linked
        ? [
            ...others,
            { ...linked, removedAt: linked.removedAt ?? incoming.updatedAt },
          ]
        : others,
      usage: otherUsage,
      customProducts: otherProducts,
    };
  }

  // Their card(s), keeping this phone's own bank pointer on the first.
  const cards = theirs.cards.map((card, index) =>
    index === 0 && linked
      ? { ...card, accountKey: linked.accountKey, label: linked.label }
      : card
  );
  const primary = cards[0];
  const theirIds = new Set(theirs.usage.map((record) => record.id));
  const ignored = new Set(primary.ignoredUsageIds ?? []);
  // Credits this phone detected stay, when it is still the same product
  // (a different product's benefits are different benefits).
  const keptLocal =
    localLive && localLive.productId === primary.productId
      ? state.usage
          .filter(
            (record) =>
              record.cardId === localLive.id &&
              record.source === "credit" &&
              !theirIds.has(record.id) &&
              !ignored.has(record.id)
          )
          .map((record) => ({ ...record, cardId: primary.id }))
      : [];
  return {
    ...state,
    cards: [...others, ...cards],
    usage: [...otherUsage, ...theirs.usage, ...keptLocal],
    customProducts: [...otherProducts, ...(theirs.customProducts ?? [])],
  };
};

/**
 * Merge a partner's parts into the local state. A part is applied only
 * when it is strictly newer than what this phone has for it (or this
 * phone has nothing). The local stamp becomes the partner's, so the part
 * is not echoed back - unless unioning in local bank facts left this
 * phone with MORE than it was sent, in which case the stamp is nudged
 * one millisecond later and the partner receives the fuller part next.
 */
export const applySyncedCardInsights = (
  state: CardBenefitsState,
  parts: readonly SyncedCardInsights[]
): { state: CardBenefitsState; applied: number } => {
  let next = state;
  let applied = 0;
  for (const incoming of parts) {
    const key = touchKey(incoming.part, incoming.debtId);
    const localStamp = next.touched?.[key];
    const localData = partOf(next, incoming.part, incoming.debtId);
    const localTime = localStamp ? timeOf(localStamp) : isEmptyPart(localData) ? -1 : 0;
    const incomingTime = timeOf(incoming.updatedAt);
    if (!(incomingTime > localTime)) continue;

    const merged = applyPart(next, incoming);
    const mergedData = partOf(merged, incoming.part, incoming.debtId);
    const grew = fingerprint(mergedData) !== fingerprint(incoming.state);
    next = {
      ...merged,
      touched: {
        ...(merged.touched ?? {}),
        [key]: grew ? new Date(incomingTime + 1).toISOString() : incoming.updatedAt,
      },
    };
    applied += 1;
  }
  return { state: next, applied };
};
