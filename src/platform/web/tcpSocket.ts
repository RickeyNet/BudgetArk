/**
 * BudgetArk - TCP socket stand-in (desktop / web)
 * File: src/platform/web/tcpSocket.ts
 *
 * Stands in for `react-native-tcp-socket`. A browser page cannot open raw
 * sockets, so:
 *
 *   - `connectTLS` covers the one thing the app uses it for: a single
 *     request/response with Teller over mutual TLS (tellerMtlsClient.ts).
 *     The request text is handed to the desktop main process, which checks
 *     it, dials api.teller.io itself and returns the raw response. This
 *     object only replays that as the `data` / `close` events the caller
 *     expects. It is not a general socket.
 *   - `createServer` / `createConnection` cover partner sync over the LAN
 *     (transportService.ts): the main process holds the real sockets
 *     (desktop/main/lanSync.ts) and relays raw bytes; these objects give
 *     the sync code the same events and methods react-native-tcp-socket
 *     does, so the protocol code runs unchanged. Outbound connections are
 *     limited to local-network addresses by the main process.
 *   - `connect` (plain sockets for anything else) does not exist here.
 */

import { Buffer } from "buffer";
import { getDesktopBridge } from "../desktopBridge";
import { offSocket, onServer, onSocket, prepareSyncEvents } from "./syncEvents";

export class DesktopSocketsUnavailableError extends Error {
  constructor() {
    super("Network sockets are not available in this build yet");
    this.name = "DesktopSocketsUnavailableError";
  }
}

const unavailable = (): never => {
  throw new DesktopSocketsUnavailableError();
};

interface TlsOptions {
  host?: unknown;
  port?: unknown;
  cert?: unknown;
  key?: unknown;
}

type Listener = (payload?: unknown) => void;

class OneExchangeTlsSocket {
  private readonly listeners = new Map<string, Listener[]>();
  private destroyed = false;
  private written = false;

  constructor(private readonly options: TlsOptions) {}

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  private emit(event: string, payload?: unknown): void {
    if (this.destroyed) return;
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }

  /** The main process verifies the peer; the page never sees a certificate. */
  getPeerCertificate(): null {
    return null;
  }

  write(data: string | Uint8Array): void {
    // One request per socket, matching the caller's `Connection: close`.
    if (this.destroyed || this.written) return;
    this.written = true;
    const bridge = getDesktopBridge();
    if (!bridge || typeof data !== "string") {
      this.emit("error", new DesktopSocketsUnavailableError());
      return;
    }
    const { host, port, cert, key } = this.options;
    bridge.net
      .tellerExchange({
        host: String(host),
        port: Number(port),
        certificatePem: String(cert),
        privateKeyPem: String(key),
        request: data,
      })
      .then((reply) => {
        if (reply && reply.ok === true && typeof reply.base64 === "string") {
          if (reply.base64) this.emit("data", Buffer.from(reply.base64, "base64"));
          this.emit("close");
        } else if (reply && reply.ok === false && reply.reason === "network") {
          // Closing with nothing received is what "unreachable" looks like.
          this.emit("close");
        } else {
          this.emit("error", new Error("TLS exchange failed"));
        }
      })
      .catch(() => this.emit("error", new Error("TLS exchange failed")));
  }

  destroy(): void {
    this.destroyed = true;
  }
}

const connectTLS = (options: TlsOptions, onConnect?: () => void): OneExchangeTlsSocket => {
  const socket = new OneExchangeTlsSocket(options);
  // Asynchronous like the real module: the caller assigns the returned
  // socket before its connect callback runs.
  if (onConnect) setTimeout(onConnect, 0);
  return socket;
};

/* ─── Partner sync: TCP over the main process ─── */

type Emitter = { emit: (event: string, payload?: unknown) => void };

class ListenerSet implements Emitter {
  private readonly listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  emit(event: string, payload?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }
}

/** One relayed TCP connection, shaped like react-native-tcp-socket's. */
class RelayedSocket extends ListenerSet {
  private socketId: number | null = null;
  private closed = false;
  /** Writes made before the id is known (client side, while connecting). */
  private queued: string[] = [];

  /** Binds to the main process's socket and starts delivering its data. */
  bind(socketId: number): void {
    this.socketId = socketId;
    if (this.closed) {
      void getDesktopBridge()?.sync.destroy(socketId).catch(() => {});
      return;
    }
    onSocket(socketId, {
      data: (base64) => {
        if (!this.closed) this.emit("data", Buffer.from(base64, "base64"));
      },
      closed: (error) => this.finish(error),
    });
    for (const base64 of this.queued.splice(0)) this.send(base64);
  }

  write(data: string | Uint8Array): void {
    if (this.closed) return;
    const base64 = Buffer.from(typeof data === "string" ? Buffer.from(data, "utf-8") : data).toString(
      "base64"
    );
    if (this.socketId === null) this.queued.push(base64);
    else this.send(base64);
  }

  destroy(): void {
    if (this.closed) return;
    const socketId = this.socketId;
    this.finish(false);
    if (socketId !== null) void getDesktopBridge()?.sync.destroy(socketId).catch(() => {});
  }

  /** The peer or the network ended it (or we did). Fires once. */
  finish(error: boolean): void {
    if (this.closed) return;
    this.closed = true;
    this.queued = [];
    if (this.socketId !== null) offSocket(this.socketId);
    if (error) this.emit("error", new Error("Connection lost"));
    this.emit("close");
  }

  private send(base64: string): void {
    const bridge = getDesktopBridge();
    if (!bridge || this.socketId === null) return;
    bridge.sync.write(this.socketId, base64).catch(() => this.destroy());
  }
}

/** A listening server, shaped like react-native-tcp-socket's. */
class RelayedServer extends ListenerSet {
  private serverId: number | null = null;
  private port = 0;
  private closed = false;

  constructor(private readonly onConnection: (socket: RelayedSocket) => void) {
    super();
  }

  listen(_options: { port?: number; host?: string }, onListening?: () => void): this {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setTimeout(() => this.emit("error", new DesktopSocketsUnavailableError()), 0);
      return this;
    }
    prepareSyncEvents();
    // Port 0 on all interfaces is the only form the sync code uses, and the
    // only one the main process offers.
    bridge.sync
      .listen()
      .then(({ serverId, port }) => {
        this.serverId = serverId;
        this.port = port;
        onServer(serverId, {
          connection: (socketId) => {
            const socket = new RelayedSocket();
            socket.bind(socketId);
            this.onConnection(socket);
          },
          closed: () => this.markClosed(),
        });
        if (this.closed) {
          void bridge.sync.closeServer(serverId).catch(() => {});
          return;
        }
        onListening?.();
      })
      .catch(() => this.emit("error", new DesktopSocketsUnavailableError()));
    return this;
  }

  address(): { port: number } | null {
    return this.serverId === null ? null : { port: this.port };
  }

  close(): void {
    if (this.closed) return;
    if (this.serverId === null) {
      this.markClosed();
      return;
    }
    void getDesktopBridge()?.sync.closeServer(this.serverId).catch(() => this.markClosed());
  }

  private markClosed(): void {
    if (this.closed) return;
    this.closed = true;
    this.emit("close");
  }
}

const createServer = (onConnection: (socket: RelayedSocket) => void): RelayedServer =>
  new RelayedServer(onConnection);

const createConnection = (
  options: { host?: unknown; port?: unknown },
  onConnect?: () => void
): RelayedSocket => {
  const socket = new RelayedSocket();
  const bridge = getDesktopBridge();
  if (!bridge) {
    setTimeout(() => socket.finish(true), 0);
    return socket;
  }
  prepareSyncEvents();
  bridge.sync
    .connect(String(options.host), Number(options.port))
    .then((socketId) => {
      socket.bind(socketId);
      onConnect?.();
    })
    .catch(() => socket.finish(true));
  return socket;
};

const TcpSocket = {
  createServer,
  createConnection,
  connectTLS,
  connect: unavailable,
};

export default TcpSocket;
