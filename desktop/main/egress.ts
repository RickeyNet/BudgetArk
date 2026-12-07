/**
 * BudgetArk - Desktop Egress
 * File: desktop/main/egress.ts
 *
 * The only code in the desktop app that opens an outbound connection. The
 * page cannot (its CSP forbids it), so it asks here, and this class sends
 * a request only when desktopEgressPolicy.ts recognises it as one of the
 * destinations the phone apps already use: the quotes proxy, the exchange
 * rate table, the user's SimpleFIN bridge, and Teller.
 *
 * What is sent is the policy's rebuilt copy of the request, never the
 * page's original. Cookies and cached responses are not used, redirects
 * are refused (a redirect would let an allowlisted host forward the
 * request somewhere that is not), and response size and time are capped.
 *
 * Nothing here logs. URLs and headers can carry bank credentials.
 *
 * The fetch and TLS functions are injected so the class is unit tested on
 * plain Node without Electron or a network.
 */

import tls from "tls";
import type {
  DesktopNetResponse,
  DesktopTellerReply,
} from "../../src/platform/desktopBridge";
import {
  EGRESS_TIMEOUT_MS,
  MAX_EGRESS_RESPONSE_BYTES,
  TELLER_HOST,
  TELLER_PORT,
  classifyEgress,
  classifyTellerExchange,
} from "../../src/platform/desktopEgressPolicy";

export class EgressRefusedError extends Error {
  constructor() {
    super("Request is not on the egress allowlist");
    this.name = "EgressRefusedError";
  }
}

export class EgressFailedError extends Error {
  constructor() {
    // Deliberately carries no URL, status or cause.
    super("Network request failed");
    this.name = "EgressFailedError";
  }
}

export type EgressFetch = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    redirect: "error";
    credentials: "omit";
    cache: "no-store";
    signal: AbortSignal;
  }
) => Promise<Response>;

/** The parts of a TLS socket this class uses. */
export interface TlsSocketLike {
  on(event: "secureConnect" | "end" | "close", listener: () => void): unknown;
  on(event: "data", listener: (chunk: Buffer) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  write(data: string): unknown;
  destroy(): unknown;
}

export type TlsConnect = (options: tls.ConnectionOptions) => TlsSocketLike;

/** Socket errors that mean "could not reach Teller", not "Teller said no". */
const NETWORK_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EPIPE",
]);

const readCapped = async (response: Response): Promise<string> => {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_EGRESS_RESPONSE_BYTES) {
      await reader.cancel();
      throw new EgressFailedError();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
};

export class Egress {
  constructor(
    private readonly fetchImpl: EgressFetch,
    private readonly connectTls: TlsConnect = (options) => tls.connect(options),
    private readonly timeoutMs: number = EGRESS_TIMEOUT_MS
  ) {}

  async request(raw: unknown): Promise<DesktopNetResponse> {
    const allowed = classifyEgress(raw);
    if (!allowed) throw new EgressRefusedError();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(allowed.url, {
        method: allowed.method,
        headers: allowed.headers,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await readCapped(response);
      return {
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        body,
      };
    } catch {
      throw new EgressFailedError();
    } finally {
      clearTimeout(timer);
    }
  }

  tellerExchange(raw: unknown): Promise<DesktopTellerReply> {
    const allowed = classifyTellerExchange(raw);
    if (!allowed) return Promise.reject(new EgressRefusedError());

    return new Promise((resolve) => {
      let settled = false;
      let socket: TlsSocketLike | null = null;
      const chunks: Buffer[] = [];
      let total = 0;

      const finish = (reply: DesktopTellerReply): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket?.destroy();
        } catch {
          // already closed
        }
        resolve(reply);
      };
      const timer = setTimeout(
        () => finish({ ok: false, reason: "network" }),
        this.timeoutMs
      );

      try {
        // The host is fixed here, whatever the page asked for. Node checks
        // both the certificate chain and that it was issued for this name.
        socket = this.connectTls({
          host: TELLER_HOST,
          port: TELLER_PORT,
          servername: TELLER_HOST,
          cert: allowed.certificatePem,
          key: allowed.privateKeyPem,
          rejectUnauthorized: true,
          minVersion: "TLSv1.2",
          ALPNProtocols: ["http/1.1"],
        });
      } catch {
        // An unreadable certificate or key throws before any connection.
        finish({ ok: false, reason: "tls" });
        return;
      }

      const done = (): void =>
        finish({ ok: true, base64: Buffer.concat(chunks).toString("base64") });

      socket.on("secureConnect", () => {
        if (!settled) socket?.write(allowed.request);
      });
      socket.on("data", (chunk) => {
        total += chunk.length;
        if (total > MAX_EGRESS_RESPONSE_BYTES) {
          finish({ ok: false, reason: "network" });
          return;
        }
        chunks.push(chunk);
      });
      socket.on("error", (error) => {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        finish({ ok: false, reason: NETWORK_ERROR_CODES.has(code) ? "network" : "tls" });
      });
      socket.on("end", done);
      socket.on("close", done);
    });
  }
}
