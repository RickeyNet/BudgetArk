/**
 * BudgetArk - Desktop partner sync policy tests
 * File: src/platform/__tests__/desktopSyncPolicy.test.ts
 *
 * The sync bridge can open TCP connections; these pin that it can only
 * reach a partner on the local network, and advertise only the phones'
 * fields.
 */

import {
  isLanAddress,
  isSyncPort,
  parsePublishRequest,
  toFoundService,
} from "../desktopSyncPolicy";

describe("isLanAddress", () => {
  it("accepts private and link-local literals", () => {
    for (const host of [
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.254",
      "192.168.1.20",
      "169.254.10.10",
      "fe80::1",
      "fe80::1%eth0",
      "fd12:3456::1",
    ]) {
      expect([host, isLanAddress(host)]).toEqual([host, true]);
    }
  });

  it("refuses public, loopback, names and junk", () => {
    for (const host of [
      "8.8.8.8",
      "172.32.0.1",
      "192.169.0.1",
      "127.0.0.1",
      "0.0.0.0",
      "255.255.255.255",
      "::1",
      "2001:db8::1",
      "localhost",
      "router.local",
      "api.teller.io",
      "10.0.0.256",
      "",
      42,
      null,
    ]) {
      expect([host, isLanAddress(host)]).toEqual([host, false]);
    }
  });
});

describe("isSyncPort", () => {
  it("allows only unprivileged ports", () => {
    expect(isSyncPort(1024)).toBe(true);
    expect(isSyncPort(65535)).toBe(true);
    for (const port of [0, 22, 80, 443, 1023, 65536, 1.5, "8080", NaN]) {
      expect(isSyncPort(port)).toBe(false);
    }
  });
});

describe("parsePublishRequest", () => {
  const good = {
    instance: "BudgetArk-1a2b3c4d",
    port: 40123,
    txt: { userId: "1a2b3c4d-0000-4000-8000-000000000001", syncVersion: "1" },
  };

  it("accepts the phones' advertisement as a fresh copy", () => {
    expect(parsePublishRequest(good)).toEqual(good);
    expect(parsePublishRequest(good)).not.toBe(good);
  });

  it("refuses any other shape", () => {
    for (const bad of [
      null,
      { ...good, instance: "Printer" },
      { ...good, instance: "BudgetArk-a b" },
      { ...good, port: 80 },
      { ...good, txt: { ...good.txt, extra: "x" } },
      { ...good, txt: { userId: "x y", syncVersion: "1" } },
      { ...good, txt: { userId: good.txt.userId } },
    ]) {
      expect(parsePublishRequest(bad)).toBeNull();
    }
  });
});

describe("toFoundService", () => {
  it("keeps a LAN partner in the shape discovery reads", () => {
    expect(
      toFoundService({
        host: "192.168.1.30",
        port: 51000,
        txt: { userid: "abc-123", syncversion: "1", other: "x" },
      })
    ).toEqual({ host: "192.168.1.30", port: 51000, txt: { userId: "abc-123", syncVersion: "1" } });
  });

  it("drops anything it could not or should not connect to", () => {
    expect(toFoundService({ host: "8.8.8.8", port: 51000, txt: { userid: "a" } })).toBeNull();
    expect(toFoundService({ host: "192.168.1.30", port: 80, txt: { userid: "a" } })).toBeNull();
    expect(toFoundService({ host: "192.168.1.30", port: 51000, txt: {} })).toBeNull();
    expect(toFoundService({ host: "192.168.1.30", port: 51000, txt: null })).toBeNull();
  });
});
