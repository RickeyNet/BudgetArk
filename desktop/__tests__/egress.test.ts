/**
 * The main-process egress class: only allowlisted requests reach the
 * network function, they are sent without cookies, cache or redirects, and
 * failures carry no detail back. The network and TLS layers are faked.
 */
import { EventEmitter } from "events";
import { QUOTES_APP_KEY, QUOTES_PROXY_URL } from "../../src/config/quotesConfig";
import { buildHttpRequest } from "../../src/services/connections/http1";
import {
  EXCHANGE_RATES_URL,
  MAX_EGRESS_RESPONSE_BYTES,
  TELLER_HOST,
} from "../../src/platform/desktopEgressPolicy";
import {
  Egress,
  EgressFailedError,
  EgressRefusedError,
  type EgressFetch,
  type TlsConnect,
} from "../main/egress";

type FetchCall = { url: string; init: Parameters<EgressFetch>[1] };

const makeFetch = (respond: () => Promise<Response> | Response) => {
  const calls: FetchCall[] = [];
  const fetchImpl: EgressFetch = async (url, init) => {
    calls.push({ url, init });
    return respond();
  };
  return { calls, fetchImpl };
};

describe("Egress.request", () => {
  it("sends an allowlisted request with no cookies, cache or redirects", async () => {
    const { calls, fetchImpl } = makeFetch(
      () =>
        new Response('{"result":"success"}', {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );
    const reply = await new Egress(fetchImpl).request({
      url: EXCHANGE_RATES_URL,
      method: "GET",
      headers: {},
    });
    expect(reply).toEqual({
      status: 200,
      contentType: "application/json",
      body: '{"result":"success"}',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(EXCHANGE_RATES_URL);
    expect(calls[0].init).toMatchObject({
      method: "GET",
      headers: {},
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
    });
  });

  it("sends the policy's rebuilt headers, not the page's", async () => {
    const { calls, fetchImpl } = makeFetch(() => new Response("{}", { status: 200 }));
    await new Egress(fetchImpl).request({
      url: `${QUOTES_PROXY_URL}/quotes?symbols=AAPL`,
      method: "GET",
      headers: { "X-App-Key": QUOTES_APP_KEY },
    });
    expect(calls[0].init.headers).toEqual({ "x-app-key": QUOTES_APP_KEY });
  });

  it("passes error statuses through for the caller to interpret", async () => {
    const { fetchImpl } = makeFetch(() => new Response("slow down", { status: 429 }));
    const reply = await new Egress(fetchImpl).request({
      url: EXCHANGE_RATES_URL,
      method: "GET",
    });
    expect(reply.status).toBe(429);
  });

  it("refuses anything off the allowlist without touching the network", async () => {
    const { calls, fetchImpl } = makeFetch(() => new Response("x"));
    const egress = new Egress(fetchImpl);
    await expect(
      egress.request({ url: "https://example.com/collect?balance=5123", method: "GET" })
    ).rejects.toBeInstanceOf(EgressRefusedError);
    await expect(egress.request(null)).rejects.toBeInstanceOf(EgressRefusedError);
    expect(calls).toHaveLength(0);
  });

  it("reports a network failure with no detail", async () => {
    const { fetchImpl } = makeFetch(() => {
      throw new Error("getaddrinfo ENOTFOUND bridge.example.com user:pass");
    });
    const failure = await new Egress(fetchImpl)
      .request({ url: EXCHANGE_RATES_URL, method: "GET" })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EgressFailedError);
    expect((failure as Error).message).toBe("Network request failed");
    expect((failure as Error).cause).toBeUndefined();
  });

  it("rejects a response larger than the cap", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += chunk.byteLength;
        controller.enqueue(chunk);
        if (sent > MAX_EGRESS_RESPONSE_BYTES + chunk.byteLength * 4) controller.close();
      },
    });
    const { fetchImpl } = makeFetch(() => new Response(body, { status: 200 }));
    await expect(
      new Egress(fetchImpl).request({ url: EXCHANGE_RATES_URL, method: "GET" })
    ).rejects.toBeInstanceOf(EgressFailedError);
    expect(sent).toBeLessThanOrEqual(MAX_EGRESS_RESPONSE_BYTES + chunk.byteLength * 2);
  });

  it("aborts a request that outlives the timeout", async () => {
    const fetchImpl: EgressFetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    await expect(
      new Egress(fetchImpl, undefined, 20).request({ url: EXCHANGE_RATES_URL, method: "GET" })
    ).rejects.toBeInstanceOf(EgressFailedError);
  });
});

describe("Egress.tellerExchange", () => {
  const PEM = "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n";
  const KEY = "-----BEGIN PRIVATE KEY-----\nBBBB\n-----END PRIVATE KEY-----\n";
  const REQUEST = buildHttpRequest({
    method: "GET",
    path: "/accounts",
    host: TELLER_HOST,
    headers: { Authorization: "Basic dG9rZW46", "User-Agent": "BudgetArk" },
  });
  const exchange = (overrides: Record<string, unknown> = {}) => ({
    host: TELLER_HOST,
    port: 443,
    certificatePem: PEM,
    privateKeyPem: KEY,
    request: REQUEST,
    ...overrides,
  });

  class FakeSocket extends EventEmitter {
    written: string[] = [];
    destroyed = false;
    write(data: string): void {
      this.written.push(data);
    }
    destroy(): void {
      this.destroyed = true;
    }
  }

  const makeTls = () => {
    const socket = new FakeSocket();
    const options: Parameters<TlsConnect>[0][] = [];
    const connect: TlsConnect = (opts) => {
      options.push(opts);
      return socket;
    };
    return { socket, options, connect };
  };
  const neverFetch: EgressFetch = () => Promise.reject(new Error("unused"));

  it("dials Teller with the client certificate and returns the raw response", async () => {
    const { socket, options, connect } = makeTls();
    const pending = new Egress(neverFetch, connect).tellerExchange(exchange());
    expect(options[0]).toMatchObject({
      host: TELLER_HOST,
      port: 443,
      servername: TELLER_HOST,
      cert: PEM,
      key: KEY,
      rejectUnauthorized: true,
    });
    // Nothing is written before the handshake has verified the server.
    expect(socket.written).toEqual([]);
    socket.emit("secureConnect");
    expect(socket.written).toEqual([REQUEST]);
    socket.emit("data", Buffer.from("HTTP/1.1 200 OK\r\n\r\n"));
    socket.emit("data", Buffer.from("[]"));
    socket.emit("end");
    socket.emit("close");
    expect(await pending).toEqual({
      ok: true,
      base64: Buffer.from("HTTP/1.1 200 OK\r\n\r\n[]").toString("base64"),
    });
    expect(socket.destroyed).toBe(true);
  });

  it("refuses another host or request without connecting", async () => {
    const { options, connect } = makeTls();
    const egress = new Egress(neverFetch, connect);
    await expect(
      egress.tellerExchange(exchange({ host: "evil.example" }))
    ).rejects.toBeInstanceOf(EgressRefusedError);
    await expect(
      egress.tellerExchange(exchange({ request: REQUEST.replace("/accounts", "/identity") }))
    ).rejects.toBeInstanceOf(EgressRefusedError);
    expect(options).toHaveLength(0);
  });

  it("reports an unreachable host as network and a handshake failure as tls", async () => {
    const first = makeTls();
    const unreachable = new Egress(neverFetch, first.connect).tellerExchange(exchange());
    first.socket.emit("error", Object.assign(new Error("x"), { code: "ENOTFOUND" }));
    expect(await unreachable).toEqual({ ok: false, reason: "network" });

    const second = makeTls();
    const refused = new Egress(neverFetch, second.connect).tellerExchange(exchange());
    second.socket.emit(
      "error",
      Object.assign(new Error("x"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" })
    );
    expect(await refused).toEqual({ ok: false, reason: "tls" });
    expect(second.socket.written).toEqual([]);
  });

  it("reports an unreadable certificate as tls", async () => {
    const connect: TlsConnect = () => {
      throw new Error("PEM routines::no start line");
    };
    expect(await new Egress(neverFetch, connect).tellerExchange(exchange())).toEqual({
      ok: false,
      reason: "tls",
    });
  });

  it("gives up after the timeout", async () => {
    const { socket, connect } = makeTls();
    const reply = await new Egress(neverFetch, connect, 20).tellerExchange(exchange());
    expect(reply).toEqual({ ok: false, reason: "network" });
    expect(socket.destroyed).toBe(true);
  });
});
