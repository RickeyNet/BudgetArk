/**
 * BudgetArk - mDNS packet and service tests
 * File: desktop/__tests__/mdns.test.ts
 *
 * Discovery packets come off the network unauthenticated, so decoding must
 * fail closed on anything malformed; and what we publish must read back as
 * the phones' service (instance, SRV port, TXT userId/syncVersion, A).
 */

import {
  TYPE_A,
  TYPE_PTR,
  TYPE_SRV,
  TYPE_TXT,
  decodeMdnsPacket,
  encodeMdnsQuery,
  encodeMdnsResponse,
} from "../main/mdnsPacket";
import {
  SERVICE_TYPE_NAME,
  ServiceCollector,
  answersFor,
  serviceRecords,
} from "../main/mdnsService";

const service = {
  instance: "BudgetArk-1a2b3c4d",
  port: 40123,
  txt: { userId: "1a2b3c4d-0000-4000-8000-000000000001", syncVersion: "1" },
};

describe("mdns packets", () => {
  it("round-trips a query", () => {
    const packet = decodeMdnsPacket(encodeMdnsQuery([{ name: SERVICE_TYPE_NAME, type: TYPE_PTR }]));
    expect(packet).toEqual({
      id: 0,
      isResponse: false,
      questions: [{ name: SERVICE_TYPE_NAME, type: TYPE_PTR, unicastResponse: false }],
      records: [],
    });
  });

  it("round-trips a response, keeping TXT key case", () => {
    const r = serviceRecords(service, ["192.168.1.20"]);
    const packet = decodeMdnsPacket(encodeMdnsResponse([r.ptr], [r.srv, r.txt, ...r.a]));
    expect(packet?.isResponse).toBe(true);
    const byType = (type: number) => packet?.records.filter((x) => x.type === type);
    expect(byType(TYPE_PTR)).toEqual([
      expect.objectContaining({ target: "budgetark-1a2b3c4d._budgetark._tcp.local" }),
    ]);
    expect(byType(TYPE_SRV)).toEqual([
      expect.objectContaining({ port: 40123, target: "budgetark-1a2b3c4d.local" }),
    ]);
    // Decoding lower-cases keys; the encoder writes them as given, which is
    // what the phones read (txt.userId).
    expect(byType(TYPE_TXT)).toEqual([
      expect.objectContaining({ txt: { userid: service.txt.userId, syncversion: "1" } }),
    ]);
    expect(encodeMdnsResponse([r.txt], []).toString("latin1")).toContain("userId=");
    expect(byType(TYPE_A)).toEqual([expect.objectContaining({ address: "192.168.1.20" })]);
  });

  it("follows backward compression pointers", () => {
    // Header (1 question) + "_x._tcp.local" + a question pointing back at it.
    const name = Buffer.from([2, 95, 120, 4, 95, 116, 99, 112, 5, 108, 111, 99, 97, 108, 0]);
    const header = Buffer.from([0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0]);
    const q1 = Buffer.concat([name, Buffer.from([0, 12, 0, 1])]);
    const q2 = Buffer.from([0xc0, 12, 0, 12, 0x80, 1]);
    const packet = decodeMdnsPacket(Buffer.concat([header, q1, q2]));
    expect(packet?.questions).toEqual([
      { name: "_x._tcp.local", type: 12, unicastResponse: false },
      { name: "_x._tcp.local", type: 12, unicastResponse: true },
    ]);
  });

  it("refuses malformed packets", () => {
    const header = (qd: number, an = 0) => Buffer.from([0, 0, 0x84, 0, 0, qd, 0, an, 0, 0, 0, 0]);
    const cases: Buffer[] = [
      Buffer.alloc(5),
      // A pointer to itself (loop) and forwards.
      Buffer.concat([header(1), Buffer.from([0xc0, 12, 0, 1, 0, 1])]),
      Buffer.concat([header(1), Buffer.from([0xc0, 40, 0, 1, 0, 1])]),
      // A label longer than the packet.
      Buffer.concat([header(1), Buffer.from([30, 97, 98, 0])]),
      // A record whose rdata length runs past the end.
      Buffer.concat([header(0, 1), Buffer.from([0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 200, 1, 2])]),
      // Absurd record counts.
      Buffer.from([0, 0, 0x84, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0]),
      Buffer.alloc(10_000),
    ];
    for (const bytes of cases) expect(decodeMdnsPacket(bytes)).toBeNull();
  });
});

describe("answersFor", () => {
  const q = (name: string, type: number) => ({ name, type, unicastResponse: false });

  it("answers a browse for the service with everything needed to connect", () => {
    const reply = answersFor([q(SERVICE_TYPE_NAME, TYPE_PTR)], service, ["10.0.0.5"]);
    expect(reply?.answers.map((r) => r.type)).toEqual([TYPE_PTR]);
    expect(reply?.additionals.map((r) => r.type).sort()).toEqual([TYPE_A, TYPE_TXT, TYPE_SRV].sort());
  });

  it("answers SRV/TXT/A questions for its own names", () => {
    const full = "budgetark-1a2b3c4d._budgetark._tcp.local";
    expect(answersFor([q(full, TYPE_SRV)], service, ["10.0.0.5"])?.answers[0].type).toBe(TYPE_SRV);
    expect(answersFor([q(full, TYPE_TXT)], service, ["10.0.0.5"])?.answers[0].type).toBe(TYPE_TXT);
    expect(
      answersFor([q("budgetark-1a2b3c4d.local", TYPE_A)], service, ["10.0.0.5"])?.answers[0]
    ).toEqual(expect.objectContaining({ address: "10.0.0.5" }));
  });

  it("stays quiet about anything else", () => {
    expect(answersFor([q("_http._tcp.local", TYPE_PTR)], service, ["10.0.0.5"])).toBeNull();
    expect(answersFor([q("other.local", TYPE_A)], service, ["10.0.0.5"])).toBeNull();
  });
});

describe("ServiceCollector", () => {
  const phone = {
    instance: "BudgetArk-99887766",
    port: 51000,
    txt: { userId: "99887766-0000-4000-8000-000000000002", syncVersion: "1" },
  };

  it("assembles a service spread over two packets, once", () => {
    const r = serviceRecords(phone, ["192.168.1.30"]);
    const collector = new ServiceCollector();
    const first = decodeMdnsPacket(encodeMdnsResponse([r.ptr], []))!;
    expect(collector.feed(first, "192.168.1.30")).toEqual([]);
    const second = decodeMdnsPacket(encodeMdnsResponse([r.srv, r.txt, ...r.a], []))!;
    const found = collector.feed(second, "192.168.1.30");
    expect(found).toEqual([
      {
        instance: "budgetark-99887766",
        host: "192.168.1.30",
        port: 51000,
        txt: { userid: phone.txt.userId, syncversion: "1" },
      },
    ]);
    expect(collector.feed(second, "192.168.1.30")).toEqual([]);
  });

  it("uses the sender's address when no A record came", () => {
    const r = serviceRecords(phone, []);
    const collector = new ServiceCollector();
    const packet = decodeMdnsPacket(encodeMdnsResponse([r.ptr], [r.srv, r.txt]))!;
    expect(collector.feed(packet, "192.168.1.31")[0]?.host).toBe("192.168.1.31");
  });

  it("ignores its own advertisement and queries", () => {
    const r = serviceRecords(service, ["10.0.0.5"]);
    const collector = new ServiceCollector(() => service.instance);
    const packet = decodeMdnsPacket(encodeMdnsResponse([r.ptr], [r.srv, r.txt, ...r.a]))!;
    expect(collector.feed(packet, "10.0.0.5")).toEqual([]);
    const query = decodeMdnsPacket(encodeMdnsQuery([{ name: SERVICE_TYPE_NAME, type: TYPE_PTR }]))!;
    expect(collector.feed(query, "10.0.0.9")).toEqual([]);
  });
});
