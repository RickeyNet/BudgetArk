/**
 * BudgetArk - LAN partner sync sockets
 * File: desktop/main/lanSync.ts
 *
 * The phones sync with a partner over the local network: one of them
 * listens on an OS-assigned TCP port and advertises it over mDNS, the other
 * finds it and connects, and the two exchange encrypted, HMAC-signed frames
 * (src/sync/transportService.ts). The desktop page cannot open sockets, so
 * this class holds them for it and relays raw bytes both ways. It never
 * reads or changes the frames: authentication, encryption and framing stay
 * in the page, byte-for-byte the phones' protocol.
 *
 * Bounds, so the bridge is good for sync and nothing else:
 *  - outbound connections only to a private-network IP literal on a port
 *    >= 1024 (desktopSyncPolicy.ts), with a connect timeout;
 *  - at most a few servers and sockets at once, and each server closes
 *    itself after SERVER_LIFETIME_MS (pairing and sync take seconds);
 *  - the advertisement is validated to the phones' exact fields;
 *  - everything closes when the app page that opened it goes away.
 *
 * Accepting connections on all interfaces while a server is open is how
 * the phones work too, and is deliberate (docs/security.md): anyone on the
 * LAN can connect, but only the partner holding the shared key gets a
 * frame accepted.
 *
 * Nothing here logs: addresses and traffic are a household's business.
 */

import net from "net";
import type { WebContents } from "electron";
import {
  DESKTOP_IPC,
  type DesktopSyncEvent,
} from "../../src/platform/desktopBridge";
import {
  MAX_SYNC_WRITE_BASE64,
  isLanAddress,
  isSyncPort,
  parsePublishRequest,
  toFoundService,
} from "../../src/platform/desktopSyncPolicy";
import { Mdns, lanInterfaces } from "./mdns";

const MAX_SERVERS = 2;
const MAX_SOCKETS = 16;
const CONNECT_TIMEOUT_MS = 15_000;
/** Longest a server stays open; pairing waits 60 s at most. */
const SERVER_LIFETIME_MS = 10 * 60 * 1000;

const isId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

export class LanSync {
  private nextId = 1;
  private readonly servers = new Map<number, net.Server>();
  private readonly sockets = new Map<number, net.Socket>();
  private readonly mdns = new Mdns();
  private page: WebContents | null = null;

  /** Ties everything to the page that uses it; closes all when it goes. */
  attach(page: WebContents): void {
    if (this.page === page) return;
    this.closeAll();
    this.page = page;
    const reset = (): void => {
      if (this.page === page) this.closeAll();
    };
    page.once("destroyed", () => {
      reset();
      if (this.page === page) this.page = null;
    });
    page.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) reset();
    });
  }

  async listen(): Promise<{ serverId: number; port: number }> {
    if (this.servers.size >= MAX_SERVERS) throw new Error("Too many sync servers");
    const serverId = this.nextId++;
    const server = net.createServer({ noDelay: true }, (socket) => {
      if (this.sockets.size >= MAX_SOCKETS) {
        socket.destroy();
        return;
      }
      const socketId = this.track(socket);
      this.emit({ kind: "connection", serverId, socketId });
    });
    const lifetime = setTimeout(() => server.close(), SERVER_LIFETIME_MS);
    lifetime.unref();
    server.on("close", () => {
      clearTimeout(lifetime);
      this.servers.delete(serverId);
      this.emit({ kind: "serverClosed", serverId });
    });
    server.on("error", () => server.close());
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      // All interfaces, OS-assigned port: what the phones do.
      server.listen({ port: 0, host: "0.0.0.0" }, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    this.servers.set(serverId, server);
    const address = server.address();
    return { serverId, port: typeof address === "object" && address ? address.port : 0 };
  }

  closeServer(serverId: unknown): void {
    if (!isId(serverId)) throw new Error("Invalid server");
    this.servers.get(serverId)?.close();
  }

  async connect(host: unknown, port: unknown): Promise<number> {
    if (!isLanAddress(host) || !isSyncPort(port)) {
      throw new Error("Not a local-network sync address");
    }
    if (this.sockets.size >= MAX_SOCKETS) throw new Error("Too many sync connections");
    const socket = net.createConnection({ host, port, noDelay: true });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error("Connection timed out"));
      }, CONNECT_TIMEOUT_MS);
      socket.once("connect", () => {
        clearTimeout(timer);
        socket.removeListener("error", fail);
        resolve();
      });
      const fail = (): void => {
        clearTimeout(timer);
        socket.destroy();
        reject(new Error("Could not connect"));
      };
      socket.once("error", fail);
    });
    return this.track(socket);
  }

  write(socketId: unknown, base64: unknown): void {
    if (!isId(socketId)) throw new Error("Invalid socket");
    if (typeof base64 !== "string" || base64.length > MAX_SYNC_WRITE_BASE64) {
      throw new Error("Invalid data");
    }
    const socket = this.sockets.get(socketId);
    if (!socket || socket.destroyed) throw new Error("Socket closed");
    socket.write(Buffer.from(base64, "base64"));
  }

  destroy(socketId: unknown): void {
    if (!isId(socketId)) throw new Error("Invalid socket");
    this.sockets.get(socketId)?.destroy();
  }

  async publish(request: unknown): Promise<void> {
    const parsed = parsePublishRequest(request);
    if (!parsed) throw new Error("Invalid advertisement");
    await this.mdns.publish({ instance: parsed.instance, port: parsed.port, txt: parsed.txt });
  }

  async unpublish(): Promise<void> {
    await this.mdns.unpublish();
  }

  async browse(): Promise<void> {
    await this.mdns.browse((service) => {
      const found = toFoundService(service);
      if (found) this.emit({ kind: "found", service: found });
    });
  }

  stopBrowse(): void {
    this.mdns.stopBrowse();
  }

  /** The first private IPv4 address, shown to the user for manual pairing. */
  localAddress(): string | null {
    return lanInterfaces()[0]?.address ?? null;
  }

  private track(socket: net.Socket): number {
    const socketId = this.nextId++;
    this.sockets.set(socketId, socket);
    socket.setKeepAlive(true, 30_000);
    let failed = false;
    socket.on("data", (chunk: Buffer) => {
      this.emit({ kind: "data", socketId, base64: chunk.toString("base64") });
    });
    socket.on("error", () => {
      failed = true;
    });
    socket.on("close", () => {
      this.sockets.delete(socketId);
      this.emit({ kind: "socketClosed", socketId, error: failed });
    });
    return socketId;
  }

  private emit(event: DesktopSyncEvent): void {
    const page = this.page;
    if (page && !page.isDestroyed()) page.send(DESKTOP_IPC.syncEvent, event);
  }

  private closeAll(): void {
    for (const socket of this.sockets.values()) socket.destroy();
    for (const server of this.servers.values()) server.close();
    void this.mdns.stop().catch(() => {});
  }
}
