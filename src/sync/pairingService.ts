/**
 * BudgetArk - Pairing Service
 * File: src/sync/pairingService.ts
 *
 * Handles the one-time pairing flow between two devices.
 * Uses a 6-digit code for mutual authentication and establishes
 * a shared secret for all future sync communication.
 */

import { Platform, PermissionsAndroid } from "react-native";
import CryptoJS from "crypto-js";
import NetInfo from "@react-native-community/netinfo";
import { configureNetInfo } from "./netInfoConfig";
import { getOrCreateUser } from "../storage/userStorage";
import { getDesktopBridge } from "../platform/desktopBridge";
import { savePairingState } from "./pairingStorage";
import { sanitizeTextInput } from "../utils/sanitize";
import * as Discovery from "./discoveryService";
import * as Transport from "./transportService";
import type { PairingState, PairOfferPayload, PairAcceptPayload } from "./types";

// Ensure SSID fetching is enabled before any NetInfo.fetch() call
configureNetInfo();

/** Get this device's LAN IP address */
const getLocalIp = async (): Promise<string | null> => {
  if (Platform.OS === "web") {
    // Desktop app: the page cannot see network interfaces; the main process
    // reports this computer's private LAN address.
    const bridge = getDesktopBridge();
    return bridge ? bridge.sync.localAddress().catch(() => null) : null;
  }
  // On Android, location permission may be needed for WiFi details (especially GrapheneOS)
  if (Platform.OS === "android") {
    try {
      const granted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );
      if (!granted) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: "Network Permission",
            message:
              "BudgetArk needs this permission to display your device's IP address for pairing.",
            buttonPositive: "Allow",
            buttonNegative: "Deny",
          }
        );
        if (result !== PermissionsAndroid.RESULTS.GRANTED) {
          return null;
        }
      }
    } catch {
      // Fall through - try NetInfo anyway
    }
  }

  const state = await NetInfo.fetch();
  if (state.type === "wifi" && state.isConnected) {
    return (state.details as any)?.ipAddress ?? null;
  }
  return null;
};

/**
 * Crockford base32 alphabet - 32 unambiguous chars (no I, L, O, U).
 * Codes are normalized before use so users typing "I" / "L" / "O" still
 * land on the canonical "1" / "1" / "0" sibling characters.
 */
const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const CODE_RAW_LENGTH = 8; // 8 chars × 5 bits = 40 bits of entropy
const FINGERPRINT_RAW_LENGTH = 6; // 6 chars × 5 bits = 30 bits, ~1-in-1B coincidence

const wordArrayToCrockford = (random: CryptoJS.lib.WordArray, chars: number): string => {
  const hex = random.toString(CryptoJS.enc.Hex);
  let bits = "";
  for (let i = 0; i < chars; i++) {
    // 5 bits per char → need ceil(chars * 5 / 4) hex digits
    bits += parseInt(hex[i], 16).toString(2).padStart(4, "0");
  }
  // Pull additional hex if needed to cover the bit budget
  const neededHex = Math.ceil((chars * 5) / 4);
  for (let i = chars; i < neededHex; i++) {
    bits += parseInt(hex[i], 16).toString(2).padStart(4, "0");
  }
  let out = "";
  for (let i = 0; i < chars * 5; i += 5) {
    out += CROCKFORD_ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  }
  return out;
};

/**
 * Generate a random pairing code. Format: `XXXX-XXXX` (8 Crockford
 * base32 chars, ~40 bits of entropy). Earlier versions used a 6-digit
 * numeric code (~20 bits), which a passive LAN observer who captured
 * the encrypted PAIR_OFFER could brute-force offline against the
 * fixed-salt PBKDF2 in roughly a day on a single GPU. 40 bits raises
 * that to centuries on the same hardware.
 */
export const generatePairingCode = (): string => {
  const random = CryptoJS.lib.WordArray.random(5); // 40 bits raw
  const raw = wordArrayToCrockford(random, CODE_RAW_LENGTH);
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
};

/**
 * Normalize a user-typed pairing code: uppercase, strip whitespace and
 * dashes, fold Crockford-confusable characters (I/L → 1, O → 0).
 * Returns the canonical 8-char form (or shorter if the user hasn't
 * finished typing).
 */
export const normalizePairingCode = (input: string): string => {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0")
    .slice(0, CODE_RAW_LENGTH);
};

/**
 * Compute the short fingerprint of an established sharedSecret. Both
 * devices display this after the key exchange so the user can verify
 * the secrets match - if a wrong code or a MITM produced two different
 * `sharedSecret` values, the fingerprints will differ and the user
 * cancels before the pairing is committed to storage.
 *
 * Format: `XXX-XXX` (6 Crockford chars = 30 bits).
 */
export const computeFingerprint = (sharedSecret: string): string => {
  const hash = CryptoJS.SHA256(sharedSecret);
  const raw = wordArrayToCrockford(hash, FINGERPRINT_RAW_LENGTH);
  return `${raw.slice(0, 3)}-${raw.slice(3, 6)}`;
};

/**
 * Derive a temporary key from the pairing code using PBKDF2.
 * The salt label is bumped to v2 so any captured v1 (6-digit) frames
 * cannot be replayed against a v2 handshake - different keys, different
 * HMACs, validation rejects.
 */
const deriveKeyFromCode = (code: string): string => {
  const normalized = normalizePairingCode(code);
  const key = CryptoJS.PBKDF2(normalized, "budgetark-pairing-v2", {
    keySize: 256 / 32,
    iterations: 100_000,
  });
  return key.toString(CryptoJS.enc.Hex);
};

/** Generate a 256-bit shared secret for future sync encryption */
const generateSharedSecret = (): string => {
  return CryptoJS.lib.WordArray.random(32).toString(CryptoJS.enc.Hex);
};

const PAIRING_TIMEOUT_MS = 60_000;

/* ─── Handshake payload validation ─── */

/**
 * The pairing handshake is the one place a semi-trusted peer hands us data
 * that gets persisted for the lifetime of the pairing - most critically
 * `sharedSecret`, which keys every future sync HMAC. Parse fail-closed
 * (rule 15): a payload that doesn't match the expected shape is dropped,
 * never guessed at. Without this, a buggy or hostile peer that knows the
 * pairing code could deliver `sharedSecret: ""` (or a number) and the
 * garbage would be committed as the permanent PairingState.
 */

/** 256-bit hex string - exactly what generateSharedSecret produces. */
const SHARED_SECRET_RE = /^[0-9a-f]{64}$/;

const MAX_PARTNER_NAME_LENGTH = 60;

/** Sanitized, non-empty, length-capped peer display name - or null. */
const cleanPeerName = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = sanitizeTextInput(value).trim().slice(0, MAX_PARTNER_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
};

const parsePairOffer = (payload: string): PairOfferPayload | null => {
  let parsed: Partial<PairOfferPayload>;
  try {
    parsed = JSON.parse(payload) as Partial<PairOfferPayload>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const displayName = cleanPeerName(parsed.displayName);
  if (
    typeof parsed.userId !== "string" ||
    parsed.userId.trim().length === 0 ||
    displayName === null ||
    typeof parsed.sharedSecret !== "string" ||
    !SHARED_SECRET_RE.test(parsed.sharedSecret)
  ) {
    return null;
  }
  return {
    userId: parsed.userId,
    displayName,
    sharedSecret: parsed.sharedSecret,
  };
};

const parsePairAccept = (payload: string): PairAcceptPayload | null => {
  let parsed: Partial<PairAcceptPayload>;
  try {
    parsed = JSON.parse(payload) as Partial<PairAcceptPayload>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const displayName = cleanPeerName(parsed.displayName);
  if (
    typeof parsed.userId !== "string" ||
    parsed.userId.trim().length === 0 ||
    displayName === null ||
    // The payload type pins `confirmed: true` - an "accept" that doesn't
    // confirm is malformed, not a softer kind of acceptance.
    parsed.confirmed !== true
  ) {
    return null;
  }
  return {
    userId: parsed.userId,
    displayName,
    confirmed: true,
  };
};

/**
 * Result of a successful key exchange. The pairing is *not* yet persisted -
 * the UI must show the fingerprint to the user, ask them to confirm it
 * matches the partner device, and then call `commit()`. If the user reports
 * a mismatch (or just dismisses), the caller drops the result and nothing
 * is written to storage.
 */
export interface PendingPairing {
  pairingState: PairingState;
  /** 6-char Crockford fingerprint, formatted `XXX-XXX`, displayed on both devices */
  fingerprint: string;
  /** Persist the pairing to encrypted storage */
  commit: () => Promise<void>;
}

/**
 * Initiator flow: generate code, advertise, wait for partner to connect.
 * Resolves with a PendingPairing once the key exchange completes; the
 * caller must call `commit()` after the user confirms the fingerprint.
 */
export const startPairingAsInitiator = async (
  code: string,
  onTimeout?: () => void,
  onServerReady?: (ip: string | null, port: number, closeServer: (() => void) | null) => void
): Promise<PendingPairing> => {
  // Awaited OUTSIDE the Promise executor below. Inside a
  // `new Promise(async ...)` executor a throw here would be swallowed by
  // the async wrapper BEFORE the timeout timer was armed - the returned
  // promise would never settle and the pairing UI would spin forever.
  const user = await getOrCreateUser();
  const tempKey = deriveKeyFromCode(code);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        Discovery.stop();
        onTimeout?.();
        reject(new Error("Pairing timed out"));
      }
    }, PAIRING_TIMEOUT_MS);

    const run = async (): Promise<void> => {
      // Start TCP server - onListening fires as soon as the port is assigned,
      // BEFORE any client connects, so we can advertise and show the address.
      const { connection } = await Transport.startServer(
        user.id,
        "", // We don't know the partner ID yet during pairing
        tempKey,
        async (listenPort, closeServer) => {
          // Advertise via Zeroconf immediately
          Discovery.publish(user.id, listenPort);
          // Show IP:port to user
          const localIp = await getLocalIp();
          onServerReady?.(localIp, listenPort, closeServer);
        }
      );

      // Wait for PAIR_OFFER from joiner
      connection.onMessage((msg, decryptedPayload) => {
        if (settled) return;
        if (msg.type !== "PAIR_OFFER") return;

        // Fail closed on a malformed offer: drop it and keep waiting for a
        // valid one (or the timeout). Never persist unvalidated peer data.
        const offer = parsePairOffer(decryptedPayload);
        if (!offer) return;

        // Send PAIR_ACCEPT
        const accept: PairAcceptPayload = {
          userId: user.id,
          displayName: user.displayName,
          confirmed: true,
        };
        connection.send("PAIR_ACCEPT", accept);

        // Build the pending pairing - caller must call commit()
        // after the user confirms the fingerprint matches.
        const pairingState: PairingState = {
          partnerId: offer.userId,
          partnerName: offer.displayName,
          sharedSecret: offer.sharedSecret,
          pairedAt: new Date().toISOString(),
          autoSyncEnabled: false,
        };

        clearTimeout(timer);
        settled = true;

        // Cleanup after a short delay to let the ACK send
        setTimeout(() => {
          connection.close();
          Discovery.stop();
        }, 500);

        resolve({
          pairingState,
          fingerprint: computeFingerprint(offer.sharedSecret),
          commit: () => savePairingState(pairingState),
        });
      });
    };

    run().catch((err) => {
      if (!settled) {
        clearTimeout(timer);
        settled = true;
        Discovery.stop();
        reject(err);
      }
    });
  });
};

/**
 * Joiner flow: enter code, discover partner, connect and exchange keys.
 * Resolves with a PendingPairing; caller must call `commit()` after the
 * user confirms the fingerprint matches.
 */
export const joinPairing = async (
  code: string,
  manualAddress?: { host: string; port: number }
): Promise<PendingPairing> => {
  const user = await getOrCreateUser();
  const tempKey = deriveKeyFromCode(code);
  const sharedSecret = generateSharedSecret();

  let host: string;
  let port: number;

  if (manualAddress) {
    // Manual IP:port provided - skip mDNS discovery
    host = manualAddress.host;
    port = manualAddress.port;
  } else {
    // Discover the initiator on the LAN via mDNS
    const peer = await Discovery.discoverPartner("", PAIRING_TIMEOUT_MS);

    if (!peer) {
      throw new Error("Could not find partner on the network. Make sure both devices are on the same WiFi, or use manual IP.");
    }
    host = peer.host;
    port = peer.port;
  }

  // Connect via TCP
  const connection = await Transport.connectToHost(
    host,
    port,
    user.id,
    "", // Don't know partner ID yet
    tempKey
  );

  // Send PAIR_OFFER
  const offer: PairOfferPayload = {
    userId: user.id,
    displayName: user.displayName,
    sharedSecret,
  };
  connection.send("PAIR_OFFER", offer);

  // Wait for PAIR_ACCEPT
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      connection.close();
      reject(new Error("Pairing response timed out"));
    }, 15_000);

    connection.onMessage((msg, decryptedPayload) => {
      if (msg.type === "PAIR_ACCEPT") {
        clearTimeout(timer);

        // Fail closed: a response that isn't the expected shape is an error,
        // not something to guess at. (We generated sharedSecret ourselves,
        // so only the partner's identity fields need validating here.)
        const accept = parsePairAccept(decryptedPayload);
        if (!accept) {
          connection.close();
          reject(new Error("Invalid pairing response"));
          return;
        }

        const pairingState: PairingState = {
          partnerId: accept.userId,
          partnerName: accept.displayName,
          sharedSecret,
          pairedAt: new Date().toISOString(),
          autoSyncEnabled: false,
        };

        setTimeout(() => connection.close(), 500);
        resolve({
          pairingState,
          fingerprint: computeFingerprint(sharedSecret),
          commit: () => savePairingState(pairingState),
        });
      }
    });
  });
};
