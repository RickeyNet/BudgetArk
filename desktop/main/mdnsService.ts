/**
 * BudgetArk - mDNS service rules
 * File: desktop/main/mdnsService.ts
 *
 * The partner-sync service as DNS-SD records (RFC 6763), in the shape the
 * phones' zeroconf publishes and browses: instance "BudgetArk-xxxxxxxx" of
 * type `_budgetark._tcp.local`, an SRV with the listening port, a TXT with
 * `userId` and `syncVersion`, and A records for this computer's address.
 *
 *  - answersFor: what to reply to a question about our service, if any;
 *  - ServiceCollector: pieces responses from other devices (PTR, SRV, TXT
 *    and A records, possibly spread over packets and sections) back into
 *    services, and reports each complete one once.
 *
 * Pure, like mdnsPacket.ts; mdns.ts does the sockets.
 */

import {
  TYPE_A,
  TYPE_ANY,
  TYPE_PTR,
  TYPE_SRV,
  TYPE_TXT,
  normalizeName,
  type MdnsPacket,
  type MdnsQuestion,
  type MdnsRecord,
} from "./mdnsPacket";

export const SERVICE_TYPE_NAME = "_budgetark._tcp.local";
/** Record lifetime for what we publish (RFC 6762 suggests 120 s / 75 min). */
const HOST_TTL = 120;
const SERVICE_TTL = 4500;
/** Most services one browse keeps track of. */
const MAX_TRACKED = 32;

export interface PublishedService {
  /** Instance label, e.g. "BudgetArk-1a2b3c4d". */
  instance: string;
  port: number;
  txt: Record<string, string>;
}

export interface FoundService {
  instance: string;
  /** IPv4 address to connect to. */
  host: string;
  port: number;
  txt: Record<string, string>;
}

export const instanceName = (instance: string): string =>
  `${instance.toLowerCase()}.${SERVICE_TYPE_NAME}`;

/** This computer's name for the service's SRV target. */
export const hostName = (instance: string): string => `${instance.toLowerCase()}.local`;

/** Every record of a published service, with `addresses` as its A records. */
export const serviceRecords = (
  service: PublishedService,
  addresses: readonly string[],
  ttlOverride?: number
): { ptr: MdnsRecord; srv: MdnsRecord; txt: MdnsRecord; a: MdnsRecord[] } => {
  const full = instanceName(service.instance);
  const host = hostName(service.instance);
  const ttl = (normal: number): number => ttlOverride ?? normal;
  return {
    ptr: { name: SERVICE_TYPE_NAME, type: TYPE_PTR, ttl: ttl(SERVICE_TTL), target: full },
    srv: {
      name: full,
      type: TYPE_SRV,
      ttl: ttl(HOST_TTL),
      priority: 0,
      weight: 0,
      port: service.port,
      target: host,
    },
    txt: { name: full, type: TYPE_TXT, ttl: ttl(SERVICE_TTL), txt: service.txt },
    a: addresses.map((address) => ({
      name: host,
      type: TYPE_A,
      ttl: ttl(HOST_TTL),
      address,
    })),
  };
};

const asks = (question: MdnsQuestion, name: string, ...types: number[]): boolean =>
  question.name === name && (question.type === TYPE_ANY || types.includes(question.type));

/**
 * The reply to `questions` about our service, or null when none concerns
 * it. Answers go in the answer section; what the asker will need next
 * (SRV, TXT, A after a PTR) rides along as additional records, which is
 * what lets a phone resolve us from one packet.
 */
export const answersFor = (
  questions: readonly MdnsQuestion[],
  service: PublishedService,
  addresses: readonly string[]
): { answers: MdnsRecord[]; additionals: MdnsRecord[] } | null => {
  const records = serviceRecords(service, addresses);
  const full = instanceName(service.instance);
  const host = hostName(service.instance);
  const answers = new Set<MdnsRecord>();
  const additionals = new Set<MdnsRecord>();
  for (const question of questions) {
    if (asks(question, SERVICE_TYPE_NAME, TYPE_PTR)) {
      answers.add(records.ptr);
      [records.srv, records.txt, ...records.a].forEach((r) => additionals.add(r));
    }
    if (asks(question, full, TYPE_SRV)) {
      answers.add(records.srv);
      records.a.forEach((r) => additionals.add(r));
    }
    if (asks(question, full, TYPE_TXT)) answers.add(records.txt);
    if (asks(question, host, TYPE_A)) records.a.forEach((r) => answers.add(r));
  }
  if (answers.size === 0) return null;
  for (const record of answers) additionals.delete(record);
  return { answers: [...answers], additionals: [...additionals] };
};

type Partial = {
  port?: number;
  target?: string;
  txt?: Record<string, string>;
  source?: string;
};

/**
 * Collects other devices' service records during one browse. Feed it every
 * response packet; it returns the services that became complete (port,
 * TXT and an address known) for the first time.
 */
export class ServiceCollector {
  private readonly instances = new Map<string, Partial>();
  private readonly hostAddresses = new Map<string, string[]>();
  private readonly reported = new Set<string>();

  constructor(private readonly ownInstance: () => string | null = () => null) {}

  feed(packet: MdnsPacket, sourceAddress: string): FoundService[] {
    if (!packet.isResponse) return [];
    const suffix = `.${SERVICE_TYPE_NAME}`;
    const track = (name: string): Partial | null => {
      if (!name.endsWith(suffix) || name.length === suffix.length) return null;
      const own = this.ownInstance();
      if (own && name === instanceName(own)) return null;
      let entry = this.instances.get(name);
      if (!entry) {
        if (this.instances.size >= MAX_TRACKED) return null;
        entry = {};
        this.instances.set(name, entry);
      }
      if (!entry.source) entry.source = sourceAddress;
      return entry;
    };

    for (const record of packet.records) {
      if (record.ttl === 0) {
        // A goodbye: forget it, and let it be reported again if it returns.
        if (record.type === TYPE_PTR) {
          this.instances.delete(record.target);
          this.reported.delete(record.target);
        }
        continue;
      }
      if (record.type === TYPE_PTR && record.name === SERVICE_TYPE_NAME) {
        track(record.target);
      } else if (record.type === TYPE_SRV) {
        const entry = track(record.name);
        if (entry) {
          entry.port = record.port;
          entry.target = record.target;
        }
      } else if (record.type === TYPE_TXT) {
        const entry = track(record.name);
        if (entry) entry.txt = record.txt;
      } else if (record.type === TYPE_A) {
        const list = this.hostAddresses.get(record.name) ?? [];
        if (!list.includes(record.address) && list.length < 8) list.push(record.address);
        if (this.hostAddresses.size < MAX_TRACKED || this.hostAddresses.has(record.name)) {
          this.hostAddresses.set(record.name, list);
        }
      }
    }

    const found: FoundService[] = [];
    for (const [name, entry] of this.instances) {
      if (this.reported.has(name)) continue;
      if (!entry.port || !entry.txt || !entry.target) continue;
      const announced = this.hostAddresses.get(normalizeName(entry.target)) ?? [];
      // The address the device announced for itself, else the one its
      // packet came from (some responders leave the A record out).
      const host = announced.includes(entry.source ?? "")
        ? (entry.source as string)
        : announced[0] ?? entry.source;
      if (!host) continue;
      this.reported.add(name);
      found.push({
        instance: name.slice(0, name.length - SERVICE_TYPE_NAME.length - 1),
        host,
        port: entry.port,
        txt: entry.txt,
      });
    }
    return found;
  }
}
