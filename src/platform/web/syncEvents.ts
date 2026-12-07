/**
 * BudgetArk - Partner sync event hub (desktop / web)
 * File: src/platform/web/syncEvents.ts
 *
 * The desktop main process holds partner sync's sockets and mDNS
 * (desktop/main/lanSync.ts) and reports what happens on them as one stream
 * of events. The TCP and zeroconf stand-ins (tcpSocket.ts, zeroconf.ts)
 * each care about a few ids; this subscribes to the stream once and hands
 * every event to whoever registered for its id.
 *
 * Bytes for a socket nobody has registered yet are held briefly (a
 * connection's first data can race the code that wires it up) and dropped
 * after a short time or past a small cap, so an unclaimed socket cannot
 * pile up memory.
 */

import type { DesktopSyncEvent, DesktopSyncFound } from "../desktopBridge";
import { getDesktopBridge } from "../desktopBridge";

export interface SocketHandlers {
  data: (base64: string) => void;
  closed: (error: boolean) => void;
}

const HOLD_MS = 10_000;
const HOLD_MAX_EVENTS = 256;

type Held = { event: DesktopSyncEvent; at: number };

const sockets = new Map<number, SocketHandlers>();
const servers = new Map<
  number,
  { connection: (socketId: number) => void; closed: () => void }
>();
const finders = new Set<(service: DesktopSyncFound) => void>();
const held: Held[] = [];
let subscribed = false;

const prune = (now: number): void => {
  while (held.length > 0 && (now - held[0].at > HOLD_MS || held.length > HOLD_MAX_EVENTS)) {
    held.shift();
  }
};

const socketIdOf = (event: DesktopSyncEvent): number | null =>
  event.kind === "data" || event.kind === "socketClosed" ? event.socketId : null;

const deliverToSocket = (handlers: SocketHandlers, event: DesktopSyncEvent): void => {
  if (event.kind === "data") handlers.data(event.base64);
  else if (event.kind === "socketClosed") handlers.closed(event.error);
};

const dispatch = (event: DesktopSyncEvent): void => {
  switch (event.kind) {
    case "connection":
      servers.get(event.serverId)?.connection(event.socketId);
      return;
    case "serverClosed": {
      const server = servers.get(event.serverId);
      servers.delete(event.serverId);
      server?.closed();
      return;
    }
    case "found":
      for (const finder of finders) finder(event.service);
      return;
    case "data":
    case "socketClosed": {
      const handlers = sockets.get(event.socketId);
      if (handlers) {
        if (event.kind === "socketClosed") sockets.delete(event.socketId);
        deliverToSocket(handlers, event);
      } else {
        const now = Date.now();
        held.push({ event, at: now });
        prune(now);
      }
    }
  }
};

const ensureSubscribed = (): void => {
  if (subscribed) return;
  const bridge = getDesktopBridge();
  if (!bridge) return;
  bridge.sync.onEvent(dispatch);
  subscribed = true;
};

/** Registers a socket's handlers and replays anything held for it. */
export const onSocket = (socketId: number, handlers: SocketHandlers): void => {
  ensureSubscribed();
  sockets.set(socketId, handlers);
  prune(Date.now());
  for (let i = 0; i < held.length; ) {
    const event = held[i].event;
    if (socketIdOf(event) === socketId) {
      held.splice(i, 1);
      if (event.kind === "socketClosed") sockets.delete(socketId);
      deliverToSocket(handlers, event);
    } else {
      i += 1;
    }
  }
};

export const offSocket = (socketId: number): void => {
  sockets.delete(socketId);
};

export const onServer = (
  serverId: number,
  handlers: { connection: (socketId: number) => void; closed: () => void }
): void => {
  ensureSubscribed();
  servers.set(serverId, handlers);
};

/** Subscribes to found services; returns the unsubscribe. */
export const onFound = (finder: (service: DesktopSyncFound) => void): (() => void) => {
  ensureSubscribed();
  finders.add(finder);
  return () => {
    finders.delete(finder);
  };
};

/** Must be called before the first listen/connect so no event is missed. */
export const prepareSyncEvents = ensureSubscribed;
