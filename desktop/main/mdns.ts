/**
 * BudgetArk - mDNS for partner sync
 * File: desktop/main/mdns.ts
 *
 * Advertises this computer's partner-sync server and looks for the
 * partner's, over multicast DNS on the local network (224.0.0.251:5353) -
 * the same `_budgetark._tcp` service the phones' zeroconf uses, so a phone
 * and the desktop app find each other in either direction.
 *
 * The UDP socket is open only while something is advertised or looked
 * for, and closes as soon as neither is. It shares port 5353 with the
 * system's own responder (Avahi, Windows' mDNS) via SO_REUSEADDR, as every
 * mDNS library does. Only packets that decode cleanly are read
 * (mdnsPacket.ts), only our own service is answered for, and only private
 * addresses are advertised.
 *
 * Nothing here logs: names and addresses identify a household's devices.
 */

import dgram from "dgram";
import os from "os";
import { decodeMdnsPacket, encodeMdnsQuery, encodeMdnsResponse, TYPE_PTR } from "./mdnsPacket";
import {
  SERVICE_TYPE_NAME,
  ServiceCollector,
  answersFor,
  serviceRecords,
  type FoundService,
  type PublishedService,
} from "./mdnsService";
import { isLanIpv4 } from "../../src/platform/desktopSyncPolicy";

const MDNS_ADDRESS = "224.0.0.251";
const MDNS_PORT = 5353;
/** Re-ask while browsing: soon, then every few seconds (RFC 6762 5.2). */
const QUERY_DELAYS_MS = [0, 1000, 3000];
const QUERY_INTERVAL_MS = 5000;

interface Interface {
  address: string;
  netmask: string;
}

/** This computer's private IPv4 interfaces (no loopback, no public). */
export const lanInterfaces = (): Interface[] => {
  const out: Interface[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const entry of list ?? []) {
      if (entry.family === "IPv4" && !entry.internal && isLanIpv4(entry.address)) {
        out.push({ address: entry.address, netmask: entry.netmask });
      }
    }
  }
  return out;
};

const toNumber = (ip: string): number =>
  ip.split(".").reduce((n, part) => ((n << 8) | Number(part)) >>> 0, 0);

const sameSubnet = (a: string, b: string, netmask: string): boolean => {
  const mask = toNumber(netmask);
  return (toNumber(a) & mask) === (toNumber(b) & mask);
};

/** The addresses to advertise to a device at `peer`: its subnet's, else all. */
const addressesFor = (peer: string | null): string[] => {
  const all = lanInterfaces();
  const near = peer ? all.filter((i) => sameSubnet(i.address, peer, i.netmask)) : [];
  return (near.length ? near : all).map((i) => i.address);
};

export class Mdns {
  private socket: dgram.Socket | null = null;
  private opening: Promise<dgram.Socket> | null = null;
  private published: PublishedService | null = null;
  private collector: ServiceCollector | null = null;
  private onFound: ((service: FoundService) => void) | null = null;
  private queryTimers: NodeJS.Timeout[] = [];

  /** Advertises `service`, replacing any earlier advertisement. */
  async publish(service: PublishedService): Promise<void> {
    if (this.published) await this.unpublish();
    this.published = service;
    const socket = await this.open();
    // Announce twice, a second apart (RFC 6762 8.3), on every interface
    // with that interface's own address.
    const announce = (): void => {
      if (this.published !== service) return;
      for (const iface of lanInterfaces()) {
        const records = serviceRecords(service, [iface.address]);
        this.sendOn(
          socket,
          iface.address,
          encodeMdnsResponse([records.ptr, records.srv, records.txt, ...records.a], [])
        );
      }
    };
    announce();
    setTimeout(announce, 1000).unref();
  }

  /** Withdraws the advertisement (a goodbye, TTL 0) and maybe closes. */
  async unpublish(): Promise<void> {
    const service = this.published;
    this.published = null;
    if (service && this.socket) {
      const socket = this.socket;
      for (const iface of lanInterfaces()) {
        const records = serviceRecords(service, [iface.address], 0);
        this.sendOn(socket, iface.address, encodeMdnsResponse([records.ptr, records.srv], []));
      }
    }
    this.closeIfIdle();
  }

  /** Looks for partner services; each newly complete one goes to `onFound`. */
  async browse(onFound: (service: FoundService) => void): Promise<void> {
    this.stopBrowse();
    const own = (): string | null => this.published?.instance ?? null;
    this.collector = new ServiceCollector(own);
    this.onFound = onFound;
    const socket = await this.open();
    const query = (): void => {
      if (!this.collector) return;
      const packet = encodeMdnsQuery([{ name: SERVICE_TYPE_NAME, type: TYPE_PTR }]);
      for (const iface of lanInterfaces()) this.sendOn(socket, iface.address, packet);
    };
    for (const delay of QUERY_DELAYS_MS) this.queryTimers.push(setTimeout(query, delay));
    const last = QUERY_DELAYS_MS[QUERY_DELAYS_MS.length - 1];
    this.queryTimers.push(
      setTimeout(() => {
        const repeat = setInterval(query, QUERY_INTERVAL_MS);
        this.queryTimers.push(repeat);
      }, last)
    );
  }

  stopBrowse(): void {
    for (const timer of this.queryTimers.splice(0)) {
      clearTimeout(timer);
      clearInterval(timer);
    }
    this.collector = null;
    this.onFound = null;
    this.closeIfIdle();
  }

  /** Everything off: used when the app window goes away. */
  async stop(): Promise<void> {
    this.stopBrowse();
    await this.unpublish();
  }

  private async open(): Promise<dgram.Socket> {
    if (this.socket) return this.socket;
    if (this.opening) return this.opening;
    this.opening = new Promise<dgram.Socket>((resolve, reject) => {
      const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
      socket.once("error", reject);
      socket.bind(MDNS_PORT, () => {
        socket.removeListener("error", reject);
        socket.on("error", () => {
          // A broken socket is dropped; the next publish/browse reopens it.
          if (this.socket === socket) this.socket = null;
          socket.close();
        });
        socket.setMulticastTTL(255);
        socket.setMulticastLoopback(true);
        for (const iface of lanInterfaces()) {
          try {
            socket.addMembership(MDNS_ADDRESS, iface.address);
          } catch {
            // An interface that cannot join is simply not used.
          }
        }
        socket.on("message", (message, remote) => this.onMessage(socket, message, remote));
        this.socket = socket;
        resolve(socket);
      });
    }).finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private closeIfIdle(): void {
    if (this.published || this.collector || !this.socket) return;
    const socket = this.socket;
    this.socket = null;
    try {
      socket.close();
    } catch {
      // Already closed.
    }
  }

  private sendOn(socket: dgram.Socket, ifaceAddress: string, packet: Buffer): void {
    try {
      socket.setMulticastInterface(ifaceAddress);
      socket.send(packet, MDNS_PORT, MDNS_ADDRESS);
    } catch {
      // An interface that went away; the others still get it.
    }
  }

  private onMessage(socket: dgram.Socket, message: Buffer, remote: dgram.RemoteInfo): void {
    const packet = decodeMdnsPacket(message);
    if (!packet) return;

    if (!packet.isResponse && this.published && packet.questions.length > 0) {
      const reply = answersFor(packet.questions, this.published, addressesFor(remote.address));
      if (reply) {
        if (remote.port !== MDNS_PORT) {
          // A one-shot querier (not on 5353) gets a direct legacy reply
          // that echoes its id and questions (RFC 6762 6.7).
          socket.send(
            encodeMdnsResponse(reply.answers, reply.additionals, {
              id: packet.id,
              questions: packet.questions,
            }),
            remote.port,
            remote.address
          );
        } else {
          const packetOut = encodeMdnsResponse(reply.answers, reply.additionals);
          const iface = lanInterfaces().find((i) => sameSubnet(i.address, remote.address, i.netmask));
          if (iface) this.sendOn(socket, iface.address, packetOut);
          else socket.send(packetOut, MDNS_PORT, MDNS_ADDRESS);
        }
      }
    }

    if (packet.isResponse && this.collector && this.onFound) {
      for (const service of this.collector.feed(packet, remote.address)) this.onFound(service);
    }
  }
}
