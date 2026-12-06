/**
 * Byte-compatibility tests for the desktop crypto stand-in.
 *
 * Phones run react-native-quick-crypto (OpenSSL); desktop runs
 * quickCryptoWebShim (crypto-js + WebCrypto). A backup or storage value
 * written by one must open on the other, so every assertion here pits the
 * shim against Node's OpenSSL-backed `crypto` on the same inputs. If one
 * fails, fix the shim - never the expectation.
 */
import nodeCrypto from "crypto";
import shim from "../quickCryptoWebShim";

const TEXTS = [
  "",
  "a",
  "exactly sixteen!",
  '{"debts":[{"id":"d1","balance":1234.56}]}',
  "unicode: åäö → 你好 🎉 emoji and ﬁ ligatures",
  "x".repeat(4097),
];

const bytes = (n: number): Uint8Array => new Uint8Array(nodeCrypto.randomBytes(n));

const nodeEncrypt = (text: string, key: Uint8Array, iv: Uint8Array): string => {
  const c = nodeCrypto.createCipheriv("aes-256-cbc", key, iv);
  return c.update(text, "utf8", "base64") + c.final("base64");
};

const shimEncrypt = (text: string, key: Uint8Array, iv: Uint8Array): string => {
  const c = shim.createCipheriv("aes-256-cbc", key, iv);
  return c.update(text, "utf8", "base64") + c.final("base64");
};

const shimDecrypt = (
  data: string,
  encoding: "base64" | "hex",
  key: Uint8Array,
  iv: Uint8Array
): string => {
  const d = shim.createDecipheriv("aes-256-cbc", key, iv);
  return d.update(data, encoding, "utf8") + d.final("utf8");
};

describe("quickCryptoWebShim vs node crypto", () => {
  it("AES-256-CBC encrypts to identical base64", () => {
    for (const text of TEXTS) {
      const key = bytes(32);
      const iv = bytes(16);
      expect(shimEncrypt(text, key, iv)).toBe(nodeEncrypt(text, key, iv));
    }
  });

  it("decrypts node ciphertext from base64 and from hex", () => {
    for (const text of TEXTS) {
      const key = bytes(32);
      const iv = bytes(16);
      const b64 = nodeEncrypt(text, key, iv);
      const hex = Buffer.from(b64, "base64").toString("hex");
      expect(shimDecrypt(b64, "base64", key, iv)).toBe(text);
      expect(shimDecrypt(hex, "hex", key, iv)).toBe(text);
    }
  });

  it("node decrypts shim ciphertext", () => {
    for (const text of TEXTS) {
      const key = bytes(32);
      const iv = bytes(16);
      const d = nodeCrypto.createDecipheriv("aes-256-cbc", key, iv);
      const out = d.update(shimEncrypt(text, key, iv), "base64", "utf8") + d.final("utf8");
      expect(out).toBe(text);
    }
  });

  it("throws on a wrong key instead of returning garbage", () => {
    // Bad padding is how a wrong key or password surfaces upstream. A random
    // wrong key can pass the padding check about 1 time in 256, so assert
    // across many keys that throwing is the overwhelming outcome and that a
    // non-throwing result is never the plaintext.
    const key = bytes(32);
    const iv = bytes(16);
    const b64 = nodeEncrypt("a secret worth more than one block of text", key, iv);
    let threw = 0;
    for (let i = 0; i < 200; i++) {
      try {
        const out = shimDecrypt(b64, "base64", bytes(32), iv);
        expect(out).not.toContain("secret");
      } catch {
        threw++;
      }
    }
    expect(threw).toBeGreaterThan(180);
  });

  it("matches node's verdict on every possible final padding byte", () => {
    // Forge the last plaintext byte through the IV of a single block, so
    // each of the 256 padding values is tried against both implementations.
    const key = bytes(32);
    const iv = bytes(16);
    const b64 = nodeEncrypt("fifteen chars!!", key, iv); // one block, pad 0x01
    for (let delta = 0; delta < 256; delta++) {
      const forged = new Uint8Array(iv);
      forged[15] ^= delta;
      let nodeOk = true;
      try {
        const d = nodeCrypto.createDecipheriv("aes-256-cbc", key, forged);
        d.update(b64, "base64");
        d.final();
      } catch {
        nodeOk = false;
      }
      let shimOk = true;
      try {
        shimDecrypt(b64, "base64", key, forged);
      } catch {
        shimOk = false;
      }
      expect(shimOk).toBe(nodeOk);
    }
  });

  it("rejects truncated and empty ciphertext", () => {
    const key = bytes(32);
    const iv = bytes(16);
    expect(() => shimDecrypt("", "base64", key, iv)).toThrow();
    expect(() => shimDecrypt("AAAAAAAA", "base64", key, iv)).toThrow();
  });

  it("refuses other ciphers, key sizes, hashes and digests", () => {
    expect(() => shim.createCipheriv("aes-128-cbc", bytes(32), bytes(16))).toThrow();
    expect(() => shim.createCipheriv("aes-256-cbc", bytes(16), bytes(16))).toThrow();
    expect(() => shim.createDecipheriv("aes-256-cbc", bytes(32), bytes(8))).toThrow();
    expect(() => shim.createHash("sha1")).toThrow();
    expect(() => shim.createHmac("sha1", "k")).toThrow();
  });

  it("HMAC-SHA256 matches for string keys and byte keys", () => {
    for (const text of TEXTS) {
      const stringKey = nodeCrypto.randomBytes(32).toString("hex");
      expect(shim.createHmac("sha256", stringKey).update(text, "utf8").digest("hex")).toBe(
        nodeCrypto.createHmac("sha256", stringKey).update(text, "utf8").digest("hex")
      );
      // Includes a key longer than the 64-byte block (hashed first by HMAC).
      for (const len of [1, 32, 64, 65, 100]) {
        const byteKey = bytes(len);
        expect(shim.createHmac("sha256", byteKey).update(text, "utf8").digest("hex")).toBe(
          nodeCrypto.createHmac("sha256", byteKey).update(text, "utf8").digest("hex")
        );
      }
    }
  });

  it("SHA-256 and MD5 digests match, including multi-part byte updates", () => {
    for (const text of TEXTS) {
      expect(Array.from(shim.createHash("sha256").update(text, "utf8").digest())).toEqual(
        Array.from(nodeCrypto.createHash("sha256").update(text, "utf8").digest())
      );
    }
    for (const lens of [[0, 5], [3, 7, 1], [16, 16], [33, 0, 2]]) {
      const parts = lens.map((n) => bytes(n));
      const a = shim.createHash("md5");
      const b = nodeCrypto.createHash("md5");
      for (const p of parts) {
        a.update(p);
        b.update(p);
      }
      expect(Array.from(a.digest())).toEqual(Array.from(b.digest()));
    }
  });

  it("PBKDF2-SHA256 derives the same key", async () => {
    const salt = bytes(16);
    for (const password of ["pw", "pässwörd 你好 🎉", ""]) {
      const derived = await new Promise<Uint8Array>((resolve, reject) => {
        shim.pbkdf2(password, salt, 1000, 64, "sha256", (err, out) =>
          err || !out ? reject(err) : resolve(out)
        );
      });
      const expected = nodeCrypto.pbkdf2Sync(password, salt, 1000, 64, "sha256");
      expect(Buffer.from(derived).toString("hex")).toBe(expected.toString("hex"));
    }
  });

  it("PBKDF2 reports an unsupported digest through the callback", (done) => {
    shim.pbkdf2("pw", bytes(8), 1, 32, "sha1", (err) => {
      expect(err).toBeInstanceOf(Error);
      done();
    });
  });

  it("randomBytes returns the requested length and varies", () => {
    const a = shim.randomBytes(32);
    const b = shim.randomBytes(32);
    expect(a).toHaveLength(32);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});
