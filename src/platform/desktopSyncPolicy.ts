/**
 * BudgetArk - Desktop Partner Sync Policy
 * File: src/platform/desktopSyncPolicy.ts
 *
 * Partner sync runs over the local network: mDNS to find the partner, a
 * plain TCP connection to exchange HMAC-authenticated, encrypted frames
 * (src/sync/transportService.ts). The page cannot open sockets, so the
 * desktop main process does it (desktop/main/lanSync.ts), and these are
 * the rules it holds the page's requests to. LAN partner sync is on the
 * egress allowlist (CLAUDE.md rule 4); the point here is that the bridge
 * can be used for nothing else:
 *
 *  - outbound connections go only to a private-network IP literal (no host
 *    names, so no DNS lookup; no loopback, no public address) on a port
 *    of 1024 or above (sync servers take an OS-assigned port, so router
 *    admin pages, printers and the like on well-known ports are out);
 *  - an advertisement carries exactly the phones' fields: instance
 *    "BudgetArk-<id>", the port, and TXT userId + syncVersion;
 *  - what is found on the network is passed on only in that same shape.
 *
 * Pure, so Jest tests it and the main process bundles it.
 */

import type { DesktopSyncFound, DesktopSyncPublishRequest } from "./desktopBridge";

/** One sync frame is at most 16 MB + its 4-byte header; base64 is 4/3 of it. */
export const MAX_SYNC_WRITE_BASE64 = Math.ceil(((16 * 1024 * 1024 + 4) * 4) / 3) + 4;

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const USER_ID = /^[A-Za-z0-9-]{1,64}$/;
const SYNC_VERSION = /^\d{1,3}$/;
const INSTANCE = /^BudgetArk-[A-Za-z0-9-]{1,32}$/i;

const ipv4Octets = (host: string): number[] | null => {
  const match = IPV4.exec(host);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  return octets.every((o) => o <= 255) ? octets : null;
};

/** A private or link-local IPv4 literal (RFC 1918, RFC 3927). */
export const isLanIpv4 = (host: string): boolean => {
  const o = ipv4Octets(host);
  if (!o) return false;
  return (
    o[0] === 10 ||
    (o[0] === 172 && o[1] >= 16 && o[1] <= 31) ||
    (o[0] === 192 && o[1] === 168) ||
    (o[0] === 169 && o[1] === 254)
  );
};

/** A unique-local or link-local IPv6 literal (fc00::/7, fe80::/10). */
export const isLanIpv6 = (host: string): boolean => {
  const bare = host.replace(/%[A-Za-z0-9_.-]+$/, "").toLowerCase();
  if (!/^[0-9a-f:]+$/.test(bare) || !bare.includes(":")) return false;
  return /^f[cd][0-9a-f]{0,2}:/.test(bare) || /^fe[89ab][0-9a-f]?:/.test(bare);
};

export const isLanAddress = (host: unknown): host is string =>
  typeof host === "string" && host.length <= 64 && (isLanIpv4(host) || isLanIpv6(host));

/** A port a partner's sync server can be on. */
export const isSyncPort = (port: unknown): port is number =>
  typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535;

/** A fresh, plain advertisement, or null when anything about it is off. */
export const parsePublishRequest = (input: unknown): DesktopSyncPublishRequest | null => {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const { instance, port, txt } = input as Record<string, unknown>;
  if (typeof instance !== "string" || !INSTANCE.test(instance)) return null;
  if (!isSyncPort(port)) return null;
  if (typeof txt !== "object" || txt === null || Array.isArray(txt)) return null;
  const { userId, syncVersion, ...rest } = txt as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if (typeof userId !== "string" || !USER_ID.test(userId)) return null;
  if (typeof syncVersion !== "string" || !SYNC_VERSION.test(syncVersion)) return null;
  return { instance, port, txt: { userId, syncVersion } };
};

/**
 * A service found on the network, reduced to what discovery reads, or null
 * when it is not a BudgetArk partner the bridge could connect to.
 */
export const toFoundService = (service: {
  host: unknown;
  port: unknown;
  txt: unknown;
}): DesktopSyncFound | null => {
  if (!isLanAddress(service.host) || !isSyncPort(service.port)) return null;
  const txt = service.txt;
  if (typeof txt !== "object" || txt === null) return null;
  const record = txt as Record<string, unknown>;
  // TXT keys arrive lower-cased (DNS-SD keys are case-insensitive).
  const userId = record.userid ?? record.userId;
  if (typeof userId !== "string" || !USER_ID.test(userId)) return null;
  const syncVersion = record.syncversion ?? record.syncVersion;
  return {
    host: service.host,
    port: service.port,
    txt: {
      userId,
      ...(typeof syncVersion === "string" && SYNC_VERSION.test(syncVersion)
        ? { syncVersion }
        : {}),
    },
  };
};
