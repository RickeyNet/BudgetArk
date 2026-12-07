/**
 * BudgetArk - Coachmarks Provider
 * File: src/onboarding/CoachmarksProvider.tsx
 *
 * State of the per-tab coachmark tours: which tabs have been seen, skip-all,
 * replay, and the guided-tour queue that chains tours tab to tab after
 * onboarding (or "Redo onboarding"). Persists via storage/coachmarksStorage.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  COACHMARK_VERSION,
  getCoachmarkState,
  resetCoachmarks,
  saveCoachmarkState,
} from "../storage/coachmarksStorage";
import type { CoachmarkTabId } from "../data/coachmarkContent";

type CoachmarksContextValue = Readonly<{
  ready: boolean;
  seenTabs: ReadonlySet<string>;
  skippedAll: boolean;
  hasSeen: (tabId: string) => boolean;
  markSeen: (tabId: string) => Promise<void>;
  skipAll: () => Promise<void>;
  replay: () => Promise<void>;
  /**
   * Set the queue of tabs to auto-navigate to after each tour completes.
   * Pass the tabs the user should walk through *next*, in order, excluding
   * the currently-focused tab (whose tour will fire on its own).
   */
  startGuidedTour: (queue: readonly CoachmarkTabId[]) => void;
  /**
   * Pop the next tab off the guided queue. Returns null when empty. Called
   * by useTabCoachmark after the last step's "Got it" so it can navigate the
   * user to the next tab.
   */
  advanceGuidedTour: () => CoachmarkTabId | null;
  /**
   * True from startGuidedTour until the chain runs out of tabs (or the user
   * skips the tour). App.tsx holds its pop-ups - the OTA "Update Ready"
   * dialog above all - until this and tourVisible are both false, so no
   * Modal presents while the tour is switching tabs (see utils/firstRunHold).
   */
  guidedTourActive: boolean;
  /** True while any tab's coachmark overlay is on screen. */
  tourVisible: boolean;
  /** useTabCoachmark reports its overlay showing / hiding through this. */
  setTourVisible: (tabId: string, visible: boolean) => void;
}>;

const CoachmarksContext = createContext<CoachmarksContextValue | null>(null);

export const CoachmarksProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [seenTabs, setSeenTabs] = useState<ReadonlySet<string>>(new Set());
  const [skippedAll, setSkippedAll] = useState(false);
  // Held in a ref because advanceGuidedTour needs to read+mutate synchronously
  // (it returns the popped value to the caller in the same tick).
  const guidedQueueRef = useRef<CoachmarkTabId[]>([]);
  const [guidedTourActive, setGuidedTourActive] = useState(false);
  const [visibleTabs, setVisibleTabs] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const state = await getCoachmarkState();
      if (cancelled) return;
      setSeenTabs(new Set(state.seenTabs));
      setSkippedAll(state.skippedAll);
      setReady(true);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (next: { seenTabs: ReadonlySet<string>; skippedAll: boolean }) => {
    await saveCoachmarkState({
      seenTabs: Array.from(next.seenTabs),
      skippedAll: next.skippedAll,
      version: COACHMARK_VERSION,
    });
  }, []);

  const markSeen = useCallback(
    async (tabId: string) => {
      // setState updaters must be pure - calling the async `persist` from
      // inside the updater meant a re-render could fire it twice and we
      // couldn't await it. Read seenTabs directly so persist runs once,
      // sequentially, with the value we just committed.
      if (seenTabs.has(tabId)) return;
      const next = new Set(seenTabs);
      next.add(tabId);
      setSeenTabs(next);
      await persist({ seenTabs: next, skippedAll });
    },
    [persist, seenTabs, skippedAll]
  );

  const skipAll = useCallback(async () => {
    setSkippedAll(true);
    guidedQueueRef.current = [];
    setGuidedTourActive(false);
    await persist({ seenTabs, skippedAll: true });
  }, [persist, seenTabs]);

  const replay = useCallback(async () => {
    await resetCoachmarks();
    setSeenTabs(new Set());
    setSkippedAll(false);
    guidedQueueRef.current = [];
    setGuidedTourActive(false);
  }, []);

  const hasSeen = useCallback((tabId: string) => seenTabs.has(tabId), [seenTabs]);

  const startGuidedTour = useCallback((queue: readonly CoachmarkTabId[]) => {
    guidedQueueRef.current = [...queue];
    setGuidedTourActive(true);
  }, []);

  const advanceGuidedTour = useCallback((): CoachmarkTabId | null => {
    const queue = guidedQueueRef.current;
    if (queue.length === 0) {
      setGuidedTourActive(false);
      return null;
    }
    const head = queue[0];
    guidedQueueRef.current = queue.slice(1);
    return head;
  }, []);

  const setTourVisible = useCallback((tabId: string, visible: boolean) => {
    setVisibleTabs((prev) => {
      if (prev.has(tabId) === visible) return prev;
      const next = new Set(prev);
      if (visible) next.add(tabId);
      else next.delete(tabId);
      return next;
    });
  }, []);

  const tourVisible = visibleTabs.size > 0;

  const value = useMemo<CoachmarksContextValue>(
    () => ({
      ready,
      seenTabs,
      skippedAll,
      hasSeen,
      markSeen,
      skipAll,
      replay,
      startGuidedTour,
      advanceGuidedTour,
      guidedTourActive,
      tourVisible,
      setTourVisible,
    }),
    [
      ready,
      seenTabs,
      skippedAll,
      hasSeen,
      markSeen,
      skipAll,
      replay,
      startGuidedTour,
      advanceGuidedTour,
      guidedTourActive,
      tourVisible,
      setTourVisible,
    ]
  );

  return <CoachmarksContext.Provider value={value}>{children}</CoachmarksContext.Provider>;
};

export const useCoachmarks = (): CoachmarksContextValue => {
  const ctx = useContext(CoachmarksContext);
  if (!ctx) throw new Error("useCoachmarks() must be used inside <CoachmarksProvider>.");
  return ctx;
};
