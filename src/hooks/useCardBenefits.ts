/**
 * BudgetArk - useCardBenefits
 * File: src/hooks/useCardBenefits.ts
 *
 * One loader for the Card Benefits tracker, shared by the Debts-tab tile
 * and the sheet it opens so both always show the same numbers. It reads
 * the stored state, turns the user's own expense entries into the "spend
 * lines" the missed-credit check needs, and exposes `apply` for edits
 * (write first, then show - a failed write leaves the screen unchanged).
 */

import { rescheduleCardFeeReminders } from "../notifications/cardFeeReminders";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BudgetEntry } from "../types";
import {
  getCardBenefitsState,
  updateCardBenefitsState,
} from "../storage/cardBenefitsStorage";
import {
  EMPTY_CARD_BENEFITS_STATE,
  buildCardInsights,
  summarizeCardBenefits,
  totalRemainingNow,
  type CardBenefitsState,
  type CardBenefitsSummary,
  type CardInsight,
  type SpendLine,
} from "../utils/cardBenefits";

export interface CardBenefitsView {
  state: CardBenefitsState;
  summaries: CardBenefitsSummary[];
  insights: CardInsight[];
  /** Dollars still usable right now across all cards. */
  remainingNow: number;
  now: Date;
  /** Persist an edit, then refresh. */
  apply: (update: (state: CardBenefitsState) => CardBenefitsState) => Promise<void>;
}

/**
 * @param entries the user's budget entries (the screen already has them)
 * @param reloadKey bump to re-read storage (tab focus, a finished sync)
 */
export const useCardBenefits = (
  entries: readonly BudgetEntry[],
  reloadKey: unknown
): CardBenefitsView => {
  const [loaded, setLoaded] = useState<{ state: CardBenefitsState; now: Date }>(
    () => ({ state: EMPTY_CARD_BENEFITS_STATE, now: new Date() })
  );

  useEffect(() => {
    let cancelled = false;
    getCardBenefitsState()
      .then((state) => {
        if (!cancelled) setLoaded({ state, now: new Date() });
      })
      .catch(() => {
        // Display-only: a storage hiccup leaves the tile on its last state.
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const apply = useCallback(
    async (update: (state: CardBenefitsState) => CardBenefitsState) => {
      const state = await updateCardBenefitsState(update);
      setLoaded({ state, now: new Date() });
    },
    []
  );

  const spend = useMemo<SpendLine[]>(
    () =>
      entries
        .filter((entry) => entry.type === "expense" && Boolean(entry.description))
        .map((entry) => ({
          date: entry.date,
          description: entry.description ?? "",
        })),
    [entries]
  );

  const view = useMemo(() => {
    const summaries = summarizeCardBenefits(loaded.state, spend, loaded.now);
    return {
      state: loaded.state,
      summaries,
      insights: buildCardInsights(summaries),
      remainingNow: totalRemainingNow(summaries),
      now: loaded.now,
      apply,
    };
  }, [loaded, spend, apply]);

  // Keep the OS's fee reminders in step with what is tracked: an edit here
  // (card type, renewal month, a dismissed fee notice) changes the plan
  // before the next launch/background pass would see it.
  useEffect(() => {
    void rescheduleCardFeeReminders();
  }, [loaded.state]);

  return view;
};
