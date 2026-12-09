/**
 * BudgetArk - Connection Attention
 * File: src/services/connections/connectionAttention.ts
 *
 * The one rule for "this bank connection needs the user, not another sync":
 * enabled, and either its auth is not ok (re-auth needed, last sync failed)
 * or the SimpleFIN Bridge reports a bank behind it that wants a fresh login
 * (`providerWarnings`). A paused connection never counts - the user turned
 * it off. ConnectionsProvider's `needsAttention` (the Bridge/Budget banner)
 * and the Connections manager's list order both read it here, so the banner
 * can't point at a problem the list doesn't put on top.
 *
 * Pure so it's tested without React.
 */

import type { BankConnection } from "../../types";

type AttentionFields = Pick<BankConnection, "enabled" | "authStatus" | "providerWarnings">;

export const connectionNeedsAttention = (connection: AttentionFields): boolean =>
  connection.enabled &&
  (connection.authStatus !== "ok" || (connection.providerWarnings?.length ?? 0) > 0);

/**
 * Connections needing attention first, the rest after, each group in stored
 * order (stable). Never mutates `connections`.
 */
export const orderConnectionsByAttention = <T extends AttentionFields>(
  connections: readonly T[],
): T[] => [
  ...connections.filter(connectionNeedsAttention),
  ...connections.filter((connection) => !connectionNeedsAttention(connection)),
];
