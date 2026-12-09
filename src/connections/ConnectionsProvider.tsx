/**
 * BudgetArk - Bank Connections Provider
 * File: src/connections/ConnectionsProvider.tsx
 *
 * Global context owning the connections list, the Review Inbox count, and
 * sync-in-progress state so the Profile section, Budget inbox badge, and tab
 * badge all read one reactive source. Mirrors CustomCategoriesProvider's
 * shape. Data itself stays in the per-device storage modules; this is a
 * read-through cache with explicit refresh points.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  BankConnection,
  PendingTransaction,
  SkippedTransaction,
} from "../types";
import { getConnections } from "../storage/connectionsStorage";
import {
  getPendingTransactions,
  getSkippedTransactions,
} from "../storage/reviewInboxStorage";
import { subscribeDataChanged } from "../storage/dataChangeNotifier";
import {
  startConnectionsMonitoring,
  syncConnections,
  type ConnectionSyncResult,
} from "../services/connections/connectionsSyncService";
import { connectionNeedsAttention } from "../services/connections/connectionAttention";

interface ConnectionsContextValue {
  connections: BankConnection[];
  pendingTransactions: PendingTransaction[];
  pendingCount: number;
  /** "Recently skipped" rows (newest first) - see reviewInboxStorage. */
  skippedTransactions: SkippedTransaction[];
  /** True when any connection needs re-auth or errored on its last sync. */
  needsAttention: boolean;
  isSyncing: boolean;
  isReady: boolean;
  /** Reload connections + inbox from storage (after wizard/approve/dismiss). */
  refresh: () => Promise<void>;
  /**
   * Run a manual sync (all connections, or one), then refresh.
   * `backfillDays` = the manager's "Re-import the last N days".
   */
  syncNow: (
    connectionId?: string,
    opts?: { backfillDays?: number },
  ) => Promise<ConnectionSyncResult[]>;
}

const ConnectionsContext = createContext<ConnectionsContextValue | null>(null);

export const ConnectionsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [pendingTransactions, setPendingTransactions] = useState<
    PendingTransaction[]
  >([]);
  const [skippedTransactions, setSkippedTransactions] = useState<
    SkippedTransaction[]
  >([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isReady, setIsReady] = useState(false);

  // Promise-chain form purely to satisfy react-hooks/set-state-in-effect,
  // whose syntactic analysis flags any setState-containing local function
  // called from an effect - even when every setState sits behind an await
  // (post-await code always runs in a microtask, never synchronously in the
  // effect body). Callbacks passed to .then/.finally are recognized as
  // async, so this shape lints clean. Behaviorally identical to async/await.
  const refresh = useCallback(
    (): Promise<void> =>
      Promise.all([
        getConnections(),
        getPendingTransactions(),
        getSkippedTransactions(),
      ])
        .then(([nextConnections, nextPending, nextSkipped]) => {
          setConnections(nextConnections);
          setPendingTransactions(nextPending);
          setSkippedTransactions(nextSkipped);
        })
        .catch((error) => {
          if (__DEV__) console.warn("Connections load failed:", error);
        })
        .finally(() => {
          setIsReady(true);
        }),
    [],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Foreground auto-sync trigger for bank connections (startup pass +
  // background->active). Registered HERE, on the always-mounted provider,
  // deliberately: it used to live in the Profile tab's Connections section,
  // and bottom tabs mount lazily, so a launch that never visited Profile
  // never synced - balances went stale for days. Idempotent; the service
  // enforces the per-connection cooldowns, so this is cheap.
  useEffect(() => {
    startConnectionsMonitoring();
  }, []);

  // A partner sync (or an import) can retire Review Inbox rows behind this
  // cache's back - the partner's entries and dismissals reconcile the
  // inbox inside applyIncomingDiff - so the badge counts must re-read.
  useEffect(() => subscribeDataChanged(() => void refresh()), [refresh]);

  const syncNow = useCallback(
    async (
      connectionId?: string,
      opts?: { backfillDays?: number },
    ): Promise<ConnectionSyncResult[]> => {
      setIsSyncing(true);
      try {
        const results = await syncConnections({
          manual: true,
          connectionId,
          backfillDays: opts?.backfillDays,
        });
        await refresh();
        return results;
      } finally {
        setIsSyncing(false);
      }
    },
    [refresh],
  );

  // Re-auth / errors, or a bank behind a healthy bridge asking for a fresh
  // login (providerWarnings) - both need the user, not another sync. Same
  // rule that puts those connections first in the manager's list.
  const needsAttention = useMemo(
    () => connections.some(connectionNeedsAttention),
    [connections],
  );

  const value = useMemo<ConnectionsContextValue>(
    () => ({
      connections,
      pendingTransactions,
      pendingCount: pendingTransactions.length,
      skippedTransactions,
      needsAttention,
      isSyncing,
      isReady,
      refresh,
      syncNow,
    }),
    [
      connections,
      pendingTransactions,
      skippedTransactions,
      needsAttention,
      isSyncing,
      isReady,
      refresh,
      syncNow,
    ],
  );

  return (
    <ConnectionsContext.Provider value={value}>
      {children}
    </ConnectionsContext.Provider>
  );
};

export const useConnections = (): ConnectionsContextValue => {
  const ctx = useContext(ConnectionsContext);
  if (!ctx) {
    throw new Error("useConnections must be used within ConnectionsProvider");
  }
  return ctx;
};
