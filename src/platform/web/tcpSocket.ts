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
 *   - plain TCP (partner sync over the LAN) is not built yet. Those entry
 *     points throw a recognisable error; callers already treat a failed
 *     connect as "sync unavailable".
 */

import { Buffer } from "buffer";
import { getDesktopBridge } from "../desktopBridge";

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

const TcpSocket = {
  createServer: unavailable,
  createConnection: unavailable,
  connectTLS,
  connect: unavailable,
};

export default TcpSocket;
