/**
 * BudgetArk - mDNS packets
 * File: desktop/main/mdnsPacket.ts
 *
 * Just enough DNS wire format for partner discovery on the LAN (RFC 1035
 * framing, RFC 6762 multicast conventions): questions, and A / PTR / SRV /
 * TXT records - what the phones' zeroconf (Android NSD, iOS Bonjour) send
 * and expect for the `_budgetark._tcp.local` service.
 *
 * Written here rather than taken from a package because the desktop shell
 * bundles no runtime dependencies, and the subset needed is small. Every
 * packet arrives from the network unauthenticated, so decoding is
 * fail-closed: any length, pointer or count that does not fit the buffer
 * makes the whole packet null (CLAUDE.md rule 15). Compression pointers
 * must point backwards and are followed a bounded number of times.
 *
 * Pure (Buffer only): unit tested on plain Node.
 */

export const TYPE_A = 1;
export const TYPE_PTR = 12;
export const TYPE_TXT = 16;
export const TYPE_AAAA = 28;
export const TYPE_SRV = 33;
export const TYPE_ANY = 255;
const CLASS_IN = 1;
/** Top bit of a question's class: "answer me by unicast" (RFC 6762 5.4). */
const UNICAST_RESPONSE_BIT = 0x8000;
/** Top bit of a record's class in a response: "replace, don't add". */
const CACHE_FLUSH_BIT = 0x8000;

const MAX_PACKET_BYTES = 9000;
const MAX_POINTER_JUMPS = 16;
const MAX_NAME_LENGTH = 255;
const MAX_RECORDS = 64;

export interface MdnsQuestion {
  /** Lower-case, without the trailing dot. */
  name: string;
  type: number;
  unicastResponse: boolean;
}

export type MdnsRecord =
  | { name: string; type: typeof TYPE_A; ttl: number; address: string }
  | { name: string; type: typeof TYPE_PTR; ttl: number; target: string }
  | {
      name: string;
      type: typeof TYPE_SRV;
      ttl: number;
      priority: number;
      weight: number;
      port: number;
      target: string;
    }
  | { name: string; type: typeof TYPE_TXT; ttl: number; txt: Record<string, string> };

export interface MdnsPacket {
  id: number;
  isResponse: boolean;
  questions: MdnsQuestion[];
  /** Answer, authority and additional sections together, known types only. */
  records: MdnsRecord[];
}

export const normalizeName = (name: string): string =>
  name.replace(/\.$/, "").toLowerCase();

/* ─── Decoding ─── */

class Reader {
  constructor(private readonly buf: Buffer, public offset = 0) {}

  fits(length: number): boolean {
    return this.offset + length <= this.buf.length;
  }

  u8(): number {
    if (!this.fits(1)) throw new RangeError();
    return this.buf[this.offset++];
  }

  u16(): number {
    if (!this.fits(2)) throw new RangeError();
    const value = this.buf.readUInt16BE(this.offset);
    this.offset += 2;
    return value;
  }

  u32(): number {
    if (!this.fits(4)) throw new RangeError();
    const value = this.buf.readUInt32BE(this.offset);
    this.offset += 4;
    return value;
  }

  bytes(length: number): Buffer {
    if (!this.fits(length)) throw new RangeError();
    const out = this.buf.subarray(this.offset, this.offset + length);
    this.offset += length;
    return out;
  }

  /** A possibly compressed name; leaves `offset` after its in-place part. */
  name(): string {
    const labels: string[] = [];
    let position = this.offset;
    let jumped = false;
    let jumps = 0;
    let length = 0;
    for (;;) {
      if (position >= this.buf.length) throw new RangeError();
      const size = this.buf[position];
      if ((size & 0xc0) === 0xc0) {
        if (position + 1 >= this.buf.length) throw new RangeError();
        const target = ((size & 0x3f) << 8) | this.buf[position + 1];
        // Only backwards, and only so many times: no loops.
        if (target >= position || ++jumps > MAX_POINTER_JUMPS) throw new RangeError();
        if (!jumped) this.offset = position + 2;
        jumped = true;
        position = target;
        continue;
      }
      if ((size & 0xc0) !== 0) throw new RangeError();
      position += 1;
      if (size === 0) break;
      if (position + size > this.buf.length) throw new RangeError();
      labels.push(this.buf.toString("utf8", position, position + size));
      length += size + 1;
      if (length > MAX_NAME_LENGTH) throw new RangeError();
      position += size;
    }
    if (!jumped) this.offset = position;
    return labels.join(".").toLowerCase();
  }
}

const decodeTxt = (data: Buffer): Record<string, string> => {
  const txt: Record<string, string> = {};
  let offset = 0;
  while (offset < data.length) {
    const size = data[offset];
    offset += 1;
    if (offset + size > data.length) throw new RangeError();
    const entry = data.toString("utf8", offset, offset + size);
    offset += size;
    const equals = entry.indexOf("=");
    const key = (equals < 0 ? entry : entry.slice(0, equals)).toLowerCase();
    // RFC 6763 6.4: the first occurrence of a key wins.
    if (key && !(key in txt)) txt[key] = equals < 0 ? "" : entry.slice(equals + 1);
  }
  return txt;
};

const decodeRecord = (reader: Reader): MdnsRecord | null => {
  const name = reader.name();
  const type = reader.u16();
  reader.u16(); // class (cache-flush bit included); IN is assumed on mDNS
  const ttl = reader.u32();
  const length = reader.u16();
  if (!reader.fits(length)) throw new RangeError();
  const end = reader.offset + length;
  let record: MdnsRecord | null = null;
  if (type === TYPE_A && length === 4) {
    const b = reader.bytes(4);
    record = { name, type, ttl, address: `${b[0]}.${b[1]}.${b[2]}.${b[3]}` };
  } else if (type === TYPE_PTR) {
    record = { name, type, ttl, target: reader.name() };
  } else if (type === TYPE_SRV && length >= 7) {
    const priority = reader.u16();
    const weight = reader.u16();
    const port = reader.u16();
    record = { name, type, ttl, priority, weight, port, target: reader.name() };
  } else if (type === TYPE_TXT) {
    record = { name, type, ttl, txt: decodeTxt(reader.bytes(length)) };
  }
  // A name inside rdata may be compressed and end early; the record's
  // declared length is what counts.
  if (reader.offset > end) throw new RangeError();
  reader.offset = end;
  return record;
};

/** Parses one packet, or null if anything about it is malformed. */
export const decodeMdnsPacket = (buf: Buffer): MdnsPacket | null => {
  if (buf.length < 12 || buf.length > MAX_PACKET_BYTES) return null;
  try {
    const reader = new Reader(buf);
    const id = reader.u16();
    const flags = reader.u16();
    const counts = [reader.u16(), reader.u16(), reader.u16(), reader.u16()];
    if (counts.reduce((a, b) => a + b, 0) > MAX_RECORDS) return null;
    const questions: MdnsQuestion[] = [];
    for (let i = 0; i < counts[0]; i++) {
      const name = reader.name();
      const type = reader.u16();
      const klass = reader.u16();
      questions.push({ name, type, unicastResponse: (klass & UNICAST_RESPONSE_BIT) !== 0 });
    }
    const records: MdnsRecord[] = [];
    for (let i = 0; i < counts[1] + counts[2] + counts[3]; i++) {
      const record = decodeRecord(reader);
      if (record) records.push(record);
    }
    return { id, isResponse: (flags & 0x8000) !== 0, questions, records };
  } catch {
    return null;
  }
};

/* ─── Encoding (no compression: our packets are small) ─── */

const encodeName = (name: string): Buffer => {
  const parts: Buffer[] = [];
  for (const label of normalizeName(name).split(".")) {
    if (!label) continue;
    const bytes = Buffer.from(label, "utf8");
    if (bytes.length > 63) throw new RangeError("Label too long");
    parts.push(Buffer.from([bytes.length]), bytes);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
};

const u16 = (value: number): Buffer => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(value, 0);
  return b;
};

const u32 = (value: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(value >>> 0, 0);
  return b;
};

const encodeRdata = (record: MdnsRecord): Buffer => {
  switch (record.type) {
    case TYPE_A:
      return Buffer.from(record.address.split(".").map((part) => Number(part)));
    case TYPE_PTR:
      return encodeName(record.target);
    case TYPE_SRV:
      return Buffer.concat([
        u16(record.priority),
        u16(record.weight),
        u16(record.port),
        encodeName(record.target),
      ]);
    case TYPE_TXT: {
      const entries = Object.entries(record.txt).map(([key, value]) => {
        const bytes = Buffer.from(`${key}=${value}`, "utf8");
        if (bytes.length > 255) throw new RangeError("TXT entry too long");
        return Buffer.concat([Buffer.from([bytes.length]), bytes]);
      });
      return entries.length ? Buffer.concat(entries) : Buffer.from([0]);
    }
  }
};

const encodeRecord = (record: MdnsRecord, cacheFlush: boolean): Buffer => {
  const rdata = encodeRdata(record);
  return Buffer.concat([
    encodeName(record.name),
    u16(record.type),
    u16(CLASS_IN | (cacheFlush ? CACHE_FLUSH_BIT : 0)),
    u32(record.ttl),
    u16(rdata.length),
    rdata,
  ]);
};

/** A query packet (id 0, as multicast queries use). */
export const encodeMdnsQuery = (
  questions: readonly { name: string; type: number }[]
): Buffer =>
  Buffer.concat([
    u16(0),
    u16(0),
    u16(questions.length),
    u16(0),
    u16(0),
    u16(0),
    ...questions.map((q) => Buffer.concat([encodeName(q.name), u16(q.type), u16(CLASS_IN)])),
  ]);

/**
 * A response packet. `echo` copies a one-shot querier's id and questions,
 * which a legacy unicast reply must carry (RFC 6762 6.7).
 */
export const encodeMdnsResponse = (
  answers: readonly MdnsRecord[],
  additionals: readonly MdnsRecord[],
  echo?: { id: number; questions: readonly MdnsQuestion[] }
): Buffer => {
  const questions = echo?.questions ?? [];
  // Shared records (PTR) never set cache-flush; unique ones (SRV/TXT/A) do,
  // except in legacy unicast replies, which must not.
  const flush = (record: MdnsRecord): boolean => !echo && record.type !== TYPE_PTR;
  return Buffer.concat([
    u16(echo?.id ?? 0),
    u16(0x8400), // response, authoritative
    u16(questions.length),
    u16(answers.length),
    u16(0),
    u16(additionals.length),
    ...questions.map((q) => Buffer.concat([encodeName(q.name), u16(q.type), u16(CLASS_IN)])),
    ...answers.map((r) => encodeRecord(r, flush(r))),
    ...additionals.map((r) => encodeRecord(r, flush(r))),
  ]);
};
