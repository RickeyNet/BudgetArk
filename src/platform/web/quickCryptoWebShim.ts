/**
 * BudgetArk - quick-crypto stand-in (desktop / web)
 * File: src/platform/web/quickCryptoWebShim.ts
 *
 * Metro resolves `react-native-quick-crypto` to this file on the web
 * platform. It implements exactly the slice of the node `crypto` API that
 * src/crypto/nativeCrypto.ts calls, so nativeCrypto - and with it the
 * encryptedStorage and backup envelopes - runs unmodified on desktop.
 *
 * Why not Node's crypto over IPC: Electron's renderer is sandboxed and
 * nativeCrypto's cipher/HMAC calls are synchronous, so that route means a
 * blocking IPC round trip carrying plaintext for every storage read and
 * write. Doing the math in the renderer keeps plaintext in one process.
 *
 * COMPATIBILITY IS THE CONTRACT, same as nativeCrypto. AES-256-CBC,
 * HMAC-SHA256, SHA-256 and MD5 come from crypto-js - the library that
 * produced every legacy ciphertext in the first place and that partner
 * sync still uses - and PBKDF2 comes from WebCrypto (async, off the main
 * thread). All are deterministic standards, and
 * __tests__/quickCryptoWebShim.test.ts checks this file byte-for-byte
 * against Node's OpenSSL crypto. A backup written on a phone must open on
 * desktop and the reverse; never "improve" an output here.
 *
 * Unsupported algorithms and encodings throw. Nothing falls back.
 */

import CryptoJS from "crypto-js";

type WordArray = CryptoJS.lib.WordArray;
type Bytes = Uint8Array;
type InputEncoding = "utf8" | "base64" | "hex";
type OutputEncoding = "utf8" | "base64" | "hex";

const toWordArray = (bytes: Bytes): WordArray => {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    words[i >>> 2] |= bytes[i] << (24 - (i % 4) * 8);
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
};

const toBytes = (wordArray: WordArray): Bytes => {
  const { words, sigBytes } = wordArray;
  const out = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i++) {
    out[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return out;
};

const decodeInput = (
  data: string | Bytes,
  encoding: InputEncoding | undefined
): WordArray => {
  if (typeof data !== "string") return toWordArray(data);
  switch (encoding ?? "utf8") {
    case "utf8":
      return toWordArray(new TextEncoder().encode(data));
    case "base64":
      return CryptoJS.enc.Base64.parse(data);
    case "hex":
      return CryptoJS.enc.Hex.parse(data);
    default:
      throw new Error(`Unsupported input encoding: ${String(encoding)}`);
  }
};

const encodeOutput = (wordArray: WordArray, encoding: OutputEncoding): string => {
  switch (encoding) {
    case "base64":
      return CryptoJS.enc.Base64.stringify(wordArray);
    case "hex":
      return CryptoJS.enc.Hex.stringify(wordArray);
    case "utf8":
      // Non-fatal decode, matching node: invalid sequences become U+FFFD
      // rather than throwing (crypto-js's own Utf8 encoder throws).
      return new TextDecoder("utf-8").decode(toBytes(wordArray));
    default:
      throw new Error(`Unsupported output encoding: ${String(encoding)}`);
  }
};

const concat = (parts: WordArray[]): WordArray => {
  const all = CryptoJS.lib.WordArray.create([], 0);
  for (const part of parts) all.concat(part);
  return all;
};

const requireAes256Cbc = (algorithm: string, key: Bytes, iv: Bytes): void => {
  if (algorithm !== "aes-256-cbc") {
    throw new Error(`Unsupported cipher: ${algorithm}`);
  }
  if (key.length !== 32) throw new Error("Invalid key length");
  if (iv.length !== 16) throw new Error("Invalid initialization vector");
};

/**
 * Buffers every update() and does the work in final(); update() returns "".
 * nativeCrypto always concatenates update() + final(), so the combined
 * string equals node's streamed output.
 */
class Cipher {
  private parts: WordArray[] = [];
  private done = false;

  constructor(
    private readonly key: WordArray,
    private readonly iv: WordArray
  ) {}

  update(
    data: string | Bytes,
    inputEncoding?: InputEncoding,
    _outputEncoding?: OutputEncoding
  ): string {
    if (this.done) throw new Error("Cipher already finalized");
    this.parts.push(decodeInput(data, inputEncoding));
    return "";
  }

  final(outputEncoding: OutputEncoding): string {
    if (this.done) throw new Error("Cipher already finalized");
    this.done = true;
    const encrypted = CryptoJS.AES.encrypt(concat(this.parts), this.key, {
      iv: this.iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });
    return encodeOutput(encrypted.ciphertext, outputEncoding);
  }
}

class Decipher {
  private parts: WordArray[] = [];
  private done = false;

  constructor(
    private readonly key: WordArray,
    private readonly iv: WordArray
  ) {}

  update(
    data: string | Bytes,
    inputEncoding?: InputEncoding,
    _outputEncoding?: OutputEncoding
  ): string {
    if (this.done) throw new Error("Decipher already finalized");
    this.parts.push(decodeInput(data, inputEncoding));
    return "";
  }

  final(outputEncoding: OutputEncoding): string {
    if (this.done) throw new Error("Decipher already finalized");
    this.done = true;
    const ciphertext = concat(this.parts);
    if (ciphertext.sigBytes === 0 || ciphertext.sigBytes % 16 !== 0) {
      throw new Error("wrong final block length");
    }
    // Decrypt WITHOUT crypto-js's padding handling and strip PKCS7 by hand:
    // crypto-js silently returns garbage on bad padding, whereas node throws
    // - and that throw is how a wrong key or password is detected upstream.
    const raw = toBytes(
      CryptoJS.AES.decrypt(
        CryptoJS.lib.CipherParams.create({ ciphertext }),
        this.key,
        { iv: this.iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.NoPadding }
      )
    );
    const pad = raw[raw.length - 1];
    let bad = pad < 1 || pad > 16 ? 1 : 0;
    const start = raw.length - (bad ? 16 : pad);
    for (let i = start; i < raw.length; i++) bad |= raw[i] ^ pad;
    if (bad !== 0) throw new Error("bad decrypt");
    return encodeOutput(toWordArray(raw.subarray(0, raw.length - pad)), outputEncoding);
  }
}

type HashAlgorithm = "sha256" | "md5";

class Hash {
  private parts: WordArray[] = [];

  constructor(private readonly algorithm: HashAlgorithm) {}

  update(data: string | Bytes, inputEncoding?: InputEncoding): this {
    this.parts.push(decodeInput(data, inputEncoding));
    return this;
  }

  digest(): Bytes;
  digest(encoding: "hex" | "base64"): string;
  digest(encoding?: "hex" | "base64"): Bytes | string {
    const input = concat(this.parts);
    const out =
      this.algorithm === "sha256" ? CryptoJS.SHA256(input) : CryptoJS.MD5(input);
    return encoding ? encodeOutput(out, encoding) : toBytes(out);
  }
}

class Hmac {
  private parts: WordArray[] = [];

  constructor(private readonly key: WordArray) {}

  update(data: string | Bytes, inputEncoding?: InputEncoding): this {
    this.parts.push(decodeInput(data, inputEncoding));
    return this;
  }

  digest(): Bytes;
  digest(encoding: "hex" | "base64"): string;
  digest(encoding?: "hex" | "base64"): Bytes | string {
    const out = CryptoJS.HmacSHA256(concat(this.parts), this.key);
    return encoding ? encodeOutput(out, encoding) : toBytes(out);
  }
}

const randomBytes = (byteLength: number): Bytes => {
  const out = new Uint8Array(byteLength);
  // The platform CSPRNG. Never Math.random and never crypto-js's generator.
  globalThis.crypto.getRandomValues(out);
  return out;
};

const pbkdf2 = (
  password: string,
  salt: Bytes,
  iterations: number,
  keyLength: number,
  digest: string,
  callback: (err: Error | null, derived?: Bytes) => void
): void => {
  if (digest !== "sha256") {
    callback(new Error(`Unsupported PBKDF2 digest: ${digest}`));
    return;
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    // Only reachable outside a secure context (plain http on a non-local
    // host). Refuse rather than fall back to a slow, blocking JS KDF.
    callback(new Error("WebCrypto is unavailable in this context"));
    return;
  }
  const passwordBytes = new TextEncoder().encode(password);
  subtle
    .importKey("raw", passwordBytes, "PBKDF2", false, ["deriveBits"])
    .then((baseKey) =>
      subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(salt), iterations },
        baseKey,
        keyLength * 8
      )
    )
    .then(
      (bits) => callback(null, new Uint8Array(bits)),
      (error: unknown) =>
        callback(error instanceof Error ? error : new Error("PBKDF2 failed"))
    );
};

const createCipheriv = (algorithm: string, key: Bytes, iv: Bytes): Cipher => {
  requireAes256Cbc(algorithm, key, iv);
  return new Cipher(toWordArray(key), toWordArray(iv));
};

const createDecipheriv = (algorithm: string, key: Bytes, iv: Bytes): Decipher => {
  requireAes256Cbc(algorithm, key, iv);
  return new Decipher(toWordArray(key), toWordArray(iv));
};

const createHash = (algorithm: string): Hash => {
  if (algorithm !== "sha256" && algorithm !== "md5") {
    throw new Error(`Unsupported hash: ${algorithm}`);
  }
  return new Hash(algorithm);
};

const createHmac = (algorithm: string, key: string | Bytes): Hmac => {
  if (algorithm !== "sha256") throw new Error(`Unsupported HMAC: ${algorithm}`);
  return new Hmac(decodeInput(key, "utf8"));
};

const QuickCryptoWebShim = {
  randomBytes,
  pbkdf2,
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
};

export default QuickCryptoWebShim;
