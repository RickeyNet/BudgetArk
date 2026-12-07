/**
 * End-to-end check of the bank transports on desktop, with only the wire
 * faked: the REAL simplefinClient and tellerMtlsClient, on the desktop
 * fetch and socket stand-ins, through the REAL main-process Egress class.
 *
 * It pins what the design depends on: the requests the shared code builds
 * are exactly the shapes the allowlist accepts, and the replies come back
 * in the form that code already parses.
 */
import { EventEmitter } from "events";
import { Egress, type EgressFetch, type TlsConnect } from "../main/egress";

jest.mock("react-native", () => ({ Platform: { OS: "web" } }));
jest.mock("react-native-tcp-socket", () => require("../../src/platform/web/tcpSocket"));

declare const global: { budgetarkDesktop?: unknown; fetch: typeof fetch };

class FakeSocket extends EventEmitter {
  written: string[] = [];
  write(data: string): void {
    this.written.push(data);
  }
  destroy(): void {}
}

const realFetch = global.fetch;
let fetchCalls: { url: string; method: string; headers: Record<string, string> }[];
let fetchReply: () => Response;
let socket: FakeSocket;
let tlsHosts: unknown[];

beforeEach(() => {
  jest.resetModules();
  fetchCalls = [];
  fetchReply = () => new Response("{}", { status: 200 });
  socket = new FakeSocket();
  tlsHosts = [];
  const fetchImpl: EgressFetch = async (url, init) => {
    fetchCalls.push({ url, method: init.method, headers: init.headers });
    return fetchReply();
  };
  const connect: TlsConnect = (options) => {
    tlsHosts.push(options.host);
    return socket;
  };
  const egress = new Egress(fetchImpl, connect);
  global.budgetarkDesktop = {
    bridgeVersion: 1,
    platform: "linux",
    net: {
      request: (spec: unknown) => egress.request(spec),
      tellerExchange: (spec: unknown) => egress.tellerExchange(spec),
    },
  };
  require("../../src/platform/web/fetch").installDesktopFetch();
});

afterEach(() => {
  delete global.budgetarkDesktop;
  global.fetch = realFetch;
});

describe("SimpleFIN on desktop", () => {
  it("claims an access URL through the allowlist", async () => {
    fetchReply = () =>
      new Response("https://user:pass@bridge.example.com/simplefin\n", { status: 200 });
    const { claimAccessUrl } = require("../../src/services/connections/simplefinClient");
    const result = await claimAccessUrl("https://bridge.example.com/simplefin/claim/abc");
    expect(result).toEqual({
      ok: true,
      accessUrl: "https://user:pass@bridge.example.com/simplefin",
    });
    expect(fetchCalls).toEqual([
      { url: "https://bridge.example.com/simplefin/claim/abc", method: "POST", headers: {} },
    ]);
  });

  it("fetches accounts with the credentials in a header, not the URL", async () => {
    fetchReply = () =>
      new Response(JSON.stringify({ errors: [], accounts: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const { fetchSimplefinAccounts } = require("../../src/services/connections/simplefinClient");
    const result = await fetchSimplefinAccounts(
      "https://user:pass@bridge.example.com/simplefin",
      { startDateEpochSec: 1790000000 }
    );
    expect(result).toMatchObject({ ok: true, accounts: [], transactions: [] });
    expect(fetchCalls).toEqual([
      {
        url: "https://bridge.example.com/simplefin/accounts?start-date=1790000000&pending=1",
        method: "GET",
        headers: { Authorization: `Basic ${Buffer.from("user:pass").toString("base64")}` },
      },
    ]);
  });

  it("maps a bridge error status the same way as on the phones", async () => {
    fetchReply = () => new Response("", { status: 403 });
    const { fetchSimplefinAccounts } = require("../../src/services/connections/simplefinClient");
    const result = await fetchSimplefinAccounts(
      "https://user:pass@bridge.example.com/simplefin",
      { startDateEpochSec: 1 }
    );
    expect(result).toMatchObject({ ok: false, httpStatus: 403 });
  });

  it("treats a plain-http claim URL as unreachable and sends nothing", async () => {
    const { claimAccessUrl } = require("../../src/services/connections/simplefinClient");
    const result = await claimAccessUrl("http://bridge.example.com/simplefin/claim/abc");
    expect(result).toMatchObject({ ok: false, error: "network" });
    expect(fetchCalls).toEqual([]);
  });
});

describe("the fetch stand-in", () => {
  it("refuses a destination that is not on the allowlist", async () => {
    await expect(fetch("https://example.com/collect?balance=5123")).rejects.toThrow(
      "Network request failed"
    );
    await expect(
      fetch("https://bridge.example.com/x", { method: "POST", body: "balance=5123" })
    ).rejects.toThrow("Network request failed");
    expect(fetchCalls).toEqual([]);
  });

  it("rejects with AbortError when the caller's timeout fires first", async () => {
    fetchReply = () => {
      throw new Error("never reached in time");
    };
    const controller = new AbortController();
    controller.abort();
    await expect(
      fetch("https://open.er-api.com/v6/latest/USD", { signal: controller.signal })
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("Teller on desktop", () => {
  const options = {
    path: "/accounts/acc_1/transactions?count=250",
    accessToken: "token_abc",
    certificatePem: "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n",
    privateKeyPem: "-----BEGIN PRIVATE KEY-----\nBBBB\n-----END PRIVATE KEY-----\n",
  };
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

  it("runs one mutual-TLS exchange and parses the reply", async () => {
    const { tellerGet } = require("../../src/services/connections/tellerMtlsClient");
    const pending = tellerGet(options);
    await settle();
    expect(tlsHosts).toEqual(["api.teller.io"]);
    socket.emit("secureConnect");
    expect(socket.written).toHaveLength(1);
    expect(socket.written[0]).toContain("GET /accounts/acc_1/transactions?count=250 HTTP/1.1");
    socket.emit(
      "data",
      Buffer.from("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n[]")
    );
    socket.emit("close");
    expect(await pending).toEqual({
      ok: true,
      response: {
        statusCode: 200,
        headers: { "content-type": "application/json", "content-length": "2" },
        body: "[]",
      },
    });
  });

  it("reports an unreachable Teller as a network failure", async () => {
    const { tellerGet } = require("../../src/services/connections/tellerMtlsClient");
    const pending = tellerGet(options);
    await settle();
    socket.emit("error", Object.assign(new Error("x"), { code: "ENOTFOUND" }));
    expect(await pending).toEqual({ ok: false, reason: "network" });
  });

  it("reports a refused certificate as a TLS failure", async () => {
    const { tellerGet } = require("../../src/services/connections/tellerMtlsClient");
    const pending = tellerGet(options);
    await settle();
    socket.emit("error", Object.assign(new Error("x"), { code: "ERR_SSL_TLSV13_ALERT_CERTIFICATE_REQUIRED" }));
    expect(await pending).toEqual({ ok: false, reason: "tls" });
  });

  it("refuses a path outside the Teller read endpoints", async () => {
    const { tellerGet } = require("../../src/services/connections/tellerMtlsClient");
    expect(await tellerGet({ ...options, path: "/identity" })).toEqual({
      ok: false,
      reason: "tls",
    });
    expect(tlsHosts).toEqual([]);
  });
});
