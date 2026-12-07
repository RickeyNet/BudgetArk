/**
 * BudgetArk - Sync Orchestrator
 * File: src/sync/syncOrchestrator.ts
 *
 * Coordinates the full P2P sync flow:
 * 1. Discover partner via Zeroconf
 * 2. Connect via TCP
 * 3. Exchange encrypted diffs
 * 4. Apply changes and update sync metadata
 */

import { getOrCreateUser } from "../storage/userStorage";
import {
  getPairingState,
  getPeerSyncGroups,
  getSyncMetadata,
  getSyncPreferences,
  resetSyncWatermark,
  savePeerSyncGroups,
  updateSyncMetadata,
} from "./pairingStorage";
import {
  enabledSyncGroups,
  filterDiffByGroups,
  syncGroupsGained,
} from "./syncPreferences";
import * as Discovery from "./discoveryService";
import * as Transport from "./transportService";
import {
  computeOutgoingDiff,
  applyIncomingDiff,
  markBackfillSyncDone,
  peerSupportsDismissals,
} from "./diffEngine";
import type { SyncResult, SyncStatus, SyncDiff } from "./types";
import { summarizeIncomingDiff } from "./syncActivity";
import { t } from "../i18n/translate";

export type SyncStatusCallback = (status: SyncStatus) => void;

interface ServerSyncHandle {
  result: Promise<SyncResult>;
  cancel: () => void;
}

/**
 * Runs a full sync cycle as the server (waits for partner to connect).
 * Used when this device is discovered first.
 *
 * Returns a handle so the caller can cancel a pending server-mode sync -
 * e.g. when the fallback path in `syncNow` discovers the partner mid-wait
 * and switches to client mode. Cancelling tears down the TCP server and
 * stops Zeroconf advertising so they don't leak.
 */
/**
 * How long the server side waits for the partner to connect before giving
 * up. Both devices scan for ~18 s first, so a partner that pressed Sync Now
 * at roughly the same time is well inside this.
 */
export const PARTNER_WAIT_MS = 60_000;

const syncAsServer = (onStatus: SyncStatusCallback): ServerSyncHandle => {
  let cancelHandler: () => void = () => {
    Discovery.stop();
  };
  let cancelled = false;

  const result = (async (): Promise<SyncResult> => {
    const pairing = await getPairingState();
    if (!pairing) throw new Error("Not paired");

    const user = await getOrCreateUser();
    const syncMeta = await getSyncMetadata();

    onStatus("connecting");

    // Start TCP server - publish via Zeroconf as soon as the port is assigned
    // (before any client connects) so the partner can discover us. If no
    // partner turns up within PARTNER_WAIT_MS, close the server and say so,
    // instead of showing "Connecting..." until the app is closed.
    let waitTimer: ReturnType<typeof setTimeout> | null = null;
    let gaveUp = false;
    let connection: Transport.TransportConnection;
    try {
      ({ connection } = await Transport.startServer(
        user.id,
        pairing.partnerId,
        pairing.sharedSecret,
        (listenPort, closeServer) => {
          // While we're waiting for a partner, cancel = close the listening
          // server (which rejects the startServer promise) and stop discovery.
          cancelHandler = () => {
            if (waitTimer) clearTimeout(waitTimer);
            closeServer();
            Discovery.stop();
          };
          if (cancelled) {
            cancelHandler();
            return;
          }
          waitTimer = setTimeout(() => {
            gaveUp = true;
            closeServer();
          }, PARTNER_WAIT_MS);
          Discovery.publish(user.id, listenPort);
        }
      ));
    } catch (err) {
      if (gaveUp) throw new Error(t("helpers.misc.sync.partnerNotFound"));
      throw err;
    } finally {
      if (waitTimer) clearTimeout(waitTimer);
    }

    // After a partner has connected, cancel = tear down the live connection
    // (which also closes the underlying server) and stop discovery.
    cancelHandler = () => {
      connection.close();
      Discovery.stop();
    };

    return new Promise<SyncResult>((resolve, reject) => {
      const timeout = setTimeout(() => {
        connection.close();
        Discovery.stop();
        reject(new Error("Sync timed out waiting for partner"));
      }, 30_000);

      connection.onMessage(async (msg, payload) => {
        try {
          if (msg.type === "SYNC_REQUEST") {
            // Received partner's diff
            const partnerDiff = JSON.parse(payload) as SyncDiff;

            onStatus("syncing");

            // Apply incoming diff
            const received = await applyIncomingDiff(partnerDiff);

            // Compute and send our diff
            // The partner just switched a group back on: everything
            // changed here while it was off predates our watermark, so
            // send in full this once (last-write-wins keeps it harmless).
            const peerGained = syncGroupsGained(
              await getPeerSyncGroups(),
              partnerDiff.syncGroups
            );
            const ourDiff = await computeOutgoingDiff(
              peerGained ? null : syncMeta.lastSyncTimestamp
            );
            connection.send("SYNC_RESPONSE", ourDiff);

            // Wait for ACK
            connection.onMessage(async (ackMsg) => {
              if (ackMsg.type === "SYNC_ACK") {
                clearTimeout(timeout);

                // Persist the watermark captured before ourDiff's reads, not
                // "now": records edited while the sync was in flight must
                // stay newer than lastSyncTimestamp so the next diff re-sends
                // them (see computeOutgoingDiff).
                await updateSyncMetadata(ourDiff.syncTimestamp);
                await savePeerSyncGroups(partnerDiff.syncGroups);
                const now = new Date().toISOString();
                // Full-history backlog (net worth, categories) has been
                // delivered - future diffs can go back to incremental. The
                // dismissals backlog only counts as delivered when the peer
                // proved it understands the field (see markBackfillSyncDone).
                await markBackfillSyncDone(peerSupportsDismissals(partnerDiff));

                connection.close();
                Discovery.stop();
                Transport.resetReplayProtection();

                onStatus("complete");
                resolve({
                  success: true,
                  recordsSent: countDiffEntries(ourDiff),
                  recordsReceived: received,
                  timestamp: now,
                  receivedCounts: summarizeIncomingDiff(await acceptedPart(partnerDiff)),
                });
              }
            });
          }
        } catch (err) {
          clearTimeout(timeout);
          connection.close();
          Discovery.stop();
          reject(err);
        }
      });
    });
  })();

  return {
    result,
    cancel: () => {
      cancelled = true;
      cancelHandler();
    },
  };
};

/**
 * Runs a full sync cycle as the client (connects to partner's server).
 */
const syncAsClient = async (
  partnerHost: string,
  partnerPort: number,
  onStatus: SyncStatusCallback
): Promise<SyncResult> => {
  const pairing = await getPairingState();
  if (!pairing) throw new Error("Not paired");

  const user = await getOrCreateUser();
  const syncMeta = await getSyncMetadata();

  onStatus("connecting");

  const connection = await Transport.connectToHost(
    partnerHost,
    partnerPort,
    user.id,
    pairing.partnerId,
    pairing.sharedSecret
  );

  onStatus("syncing");

  // Compute and send our diff
  const ourDiff = await computeOutgoingDiff(syncMeta.lastSyncTimestamp);
  connection.send("SYNC_REQUEST", ourDiff);

  // Wait for partner's diff
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      connection.close();
      reject(new Error("Sync timed out waiting for response"));
    }, 30_000);

    connection.onMessage(async (msg, payload) => {
      try {
        if (msg.type === "SYNC_RESPONSE") {
          const partnerDiff = JSON.parse(payload) as SyncDiff;

          // Apply incoming diff
          const received = await applyIncomingDiff(partnerDiff);

          // Send ACK
          connection.send("SYNC_ACK", { ok: true });

          clearTimeout(timeout);

          // Same early-watermark rule as the server path (see
          // computeOutgoingDiff): mid-sync edits must outlive the stamp.
          await updateSyncMetadata(ourDiff.syncTimestamp);
          // As the client our diff went out before the partner's groups
          // were known. If the partner just switched a group back on, the
          // watermark is cleared again so the NEXT sync sends in full.
          if (
            syncGroupsGained(await getPeerSyncGroups(), partnerDiff.syncGroups)
          ) {
            await resetSyncWatermark();
          }
          await savePeerSyncGroups(partnerDiff.syncGroups);
          const now = new Date().toISOString();
          // Same backlog stamp as the server path.
          await markBackfillSyncDone(peerSupportsDismissals(partnerDiff));

          setTimeout(() => connection.close(), 500);
          Transport.resetReplayProtection();

          onStatus("complete");
          resolve({
            success: true,
            recordsSent: countDiffEntries(ourDiff),
            recordsReceived: received,
            timestamp: now,
            receivedCounts: summarizeIncomingDiff(await acceptedPart(partnerDiff)),
          });
        }
      } catch (err) {
        clearTimeout(timeout);
        connection.close();
        reject(err);
      }
    });
  });
};

/**
 * Main entry point: discover partner and sync.
 * Tries to find the partner first (act as client), otherwise
 * advertises and waits (act as server).
 */
export const syncNow = async (
  onStatus: SyncStatusCallback = () => {}
): Promise<SyncResult> => {
  const pairing = await getPairingState();
  if (!pairing) {
    return {
      success: false,
      recordsSent: 0,
      recordsReceived: 0,
      timestamp: new Date().toISOString(),
      error: t("helpers.misc.sync.notPaired"),
    };
  }

  try {
    onStatus("discovering");

    // Try to find partner's service first (we become the client)
    let peer = await Discovery.discoverPartner(pairing.partnerId, 10_000);

    if (peer) {
      return await syncAsClient(peer.host, peer.port, onStatus);
    }

    // Partner not found - start server and advertise, but also keep
    // scanning in case the partner starts their server around the same time.
    // This avoids the deadlock where both devices become servers.
    const serverHandle = syncAsServer(onStatus);

    // Scan again - if partner also started a server we'll find them.
    const retryPeer = await Discovery.discoverPartner(pairing.partnerId, 8_000);
    if (retryPeer) {
      // Found partner's server - tear down our own server + advertising
      // before switching to client mode, so we don't leak a listening TCP
      // socket and a stale Zeroconf publish.
      serverHandle.cancel();
      serverHandle.result.catch(() => {});
      return await syncAsClient(retryPeer.host, retryPeer.port, onStatus);
    }

    // No luck - wait for partner to connect to our server
    return await serverHandle.result;
  } catch (err) {
    onStatus("error");
    // A frame from the partner with a missing/different protocol version
    // means "their app is on an incompatible version", not a network
    // problem - say so instead of the generic timeout it surfaces as.
    // (Read before `finally` runs resetReplayProtection, which clears it.)
    const versionMismatch = Transport.wasProtocolMismatchSeen();
    return {
      success: false,
      recordsSent: 0,
      recordsReceived: 0,
      timestamp: new Date().toISOString(),
      error: versionMismatch
        ? "Your partner's device is on an incompatible app version. Update BudgetArk on both devices, then sync again."
        : err instanceof Error
          ? err.message
          : "Sync failed",
    };
  } finally {
    // Always tear down discovery + the replay-protection nonce set so the
    // next sync starts from a clean slate. Inner happy paths also call
    // these - calling twice is idempotent. The finally form covers timeout
    // closures and other internal failures that don't bubble through the
    // outer catch.
    Discovery.stop();
    Transport.resetReplayProtection();
  }
};

/** Count total diff entries for reporting */
/**
 * The partner's diff as this phone took it: groups the user switched
 * off were dropped before the merge, so the activity log must not count
 * them as received.
 */
const acceptedPart = async (diff: SyncDiff): Promise<SyncDiff> =>
  filterDiffByGroups(diff, enabledSyncGroups(await getSyncPreferences()));

const countDiffEntries = (diff: SyncDiff): number => {
  return (
    diff.debts.length +
    diff.payments.length +
    diff.budgetEntries.length +
    diff.savingsGoals.length +
    (diff.assetAccounts?.length ?? 0) +
    (diff.holdings?.length ?? 0) +
    diff.budgetLimits.length +
    // Optional-chained like assetAccounts: these fields were added after
    // launch, so a diff built by an older peer may omit them entirely.
    (diff.businesses?.length ?? 0) +
    (diff.people?.length ?? 0) +
    (diff.customCategories?.length ?? 0) +
    Object.keys(diff.categoryBucketOverrides ?? {}).length +
    Object.keys(diff.monthStartBalances ?? {}).length +
    (diff.netWorthSnapshots?.length ?? 0) +
    (diff.debtMilestonePlan ? 1 : 0) +
    (diff.payoffStrategy ? 1 : 0) +
    (diff.cardInsights?.length ?? 0)
  );
};
