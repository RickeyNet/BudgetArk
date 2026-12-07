#!/usr/bin/env node
/**
 * BudgetArk - Storage migration checker
 *
 * A change can be a storage migration without anyone deciding to write one:
 * renaming a key, retyping a field, tightening a validator. Data already on
 * phones, in old backups and on a partner's older build still has the old
 * shape, and nothing crashes when it stops loading - it just disappears.
 * This compares the working tree with <base> (default HEAD, i.e. your
 * uncommitted work) and reports the changes that make it a migration:
 *
 *   MISS  a "@budgetark_*" key no source file mentions any more: the data
 *         stored under it is orphaned (never read, never reset)
 *   MISS  an existing golden fixture literal edited or removed in a test:
 *         that byte format must keep decrypting - add fixtures, never edit
 *   --    a field of a stored type removed, retyped or made required
 *   --    a *_VERSION constant or PROTOCOL_VERSION changed
 *   --    lines removed or changed in recordValidators.ts (tightened?)
 *   --    a byte-format file changed (crypto, envelopes, backup encryption)
 *
 * Usage:
 *   node .claude/skills/storage-migration/check-migration.mjs [--base <git-ref>]
 *
 * Exit 1 if any MISS row.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2);
const baseIdx = args.indexOf("--base");
const base = baseIdx >= 0 ? args[baseIdx + 1] : "HEAD";

const git = (...a) => {
  try {
    return execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }).replace(/\r\n?/g, "\n");
  } catch {
    return ""; // git grep exits 1 on no match
  }
};
const read = (rel) => {
  const p = join(root, rel);
  return existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n?/g, "\n") : "";
};
const SRC_NO_TESTS = ["--", "src", "App.tsx", ":(exclude)src/**/__tests__/**", ":(exclude)**/*.test.ts", ":(exclude)**/*.test.tsx"];
const removedLines = (path) =>
  git("diff", "-U0", base, "--", path)
    .split("\n")
    .filter((l) => l.startsWith("-") && !l.startsWith("---"))
    .map((l) => l.slice(1));
const changedFiles = git("diff", "--name-only", base).split("\n").filter(Boolean);

const rows = [];
const row = (status, where, what) => rows.push({ status, where, what });

// --- 1. orphaned storage keys ----------------------------------------------
const KEY = /@budgetark_[A-Za-z0-9_]+/g;
const keysIn = (out) => new Set(out.match(KEY) ?? []);
const keysThen = keysIn(git("grep", "-h", "-o", "-E", "@budgetark_[A-Za-z0-9_]+", base, ...SRC_NO_TESTS));
const keysNow = keysIn(git("grep", "--untracked", "-h", "-o", "-E", "@budgetark_[A-Za-z0-9_]+", ...SRC_NO_TESTS));
for (const k of keysThen)
  if (!keysNow.has(k))
    row("MISS", k, "no source mentions this key any more: phones that have it keep the data, unread and never reset. Read it, move the data, remove it (see SKILL.md \"Key rename\")");

// --- 2. golden fixtures weakened --------------------------------------------
// A pinned ciphertext / hash / encoded blob is a long base64 or hex run.
const BLOB = /["'`][A-Za-z0-9+/=_.:-]{40,}["'`]/;
for (const f of changedFiles.filter((p) => /__tests__\/.*\.test\.tsx?$/.test(p))) {
  const gone = removedLines(f).filter((l) => BLOB.test(l));
  if (gone.length)
    row("MISS", f, `${gone.length} line(s) with a pinned blob edited or removed - old data in that format must keep decrypting; add a new fixture beside it instead`);
}

// --- 3. fields of stored types ---------------------------------------------
const interfaces = (src) => {
  const out = new Map();
  for (const m of src.matchAll(/export interface (\w+)[^{]*\{([\s\S]*?)\n\}/g)) {
    const fields = new Map();
    for (const l of m[2].split("\n")) {
      const f = /^  (\w+)(\?)?:\s*(.+?);?\s*$/.exec(l);
      if (f) fields.set(f[1], { optional: !!f[2], type: f[3] });
    }
    out.set(m[1], fields);
  }
  return out;
};
const storageSrc = readdirSync(join(root, "src/storage"))
  .filter((f) => f.endsWith(".ts"))
  .map((f) => read(`src/storage/${f}`))
  .join("\n") + read("src/sync/types.ts");
const stored = (name) => new RegExp(`\\b${name}\\b`).test(storageSrc);
for (const file of ["src/types/index.ts", "src/sync/types.ts"]) {
  if (!changedFiles.includes(file)) continue;
  const then = interfaces(git("show", `${base}:${file}`));
  const now = interfaces(read(file));
  for (const [name, fieldsThen] of then) {
    const fieldsNow = now.get(name);
    if (!fieldsNow || !stored(name)) continue;
    for (const [field, a] of fieldsThen) {
      const b = fieldsNow.get(field);
      const where = `${file}  ${name}.${field}`;
      if (!b) row("--", where, "removed: stored records, old backups and older peers still carry it - ignore it on read, or migrate");
      else if (a.type !== b.type) row("--", where, `retyped "${a.type}" -> "${b.type}": old values still have the old type - normalize on read, after merge and on import`);
      else if (a.optional && !b.optional) row("--", where, "now required: old records, backups and older peers lack it - backfill on read, after merge and on import, or keep it optional");
    }
  }
}

// --- 4. version constants ---------------------------------------------------
const versionDiff = git("diff", "-U0", base, ...SRC_NO_TESTS)
  .split("\n")
  .filter((l) => /^[-+](?![-+])/.test(l) && /\b[A-Z_]*VERSION\s*=\s*\d/.test(l));
for (const l of versionDiff.filter((x) => x.startsWith("+")))
  row("--", l.slice(1).trim(), /PROTOCOL_VERSION/.test(l)
    ? "partner sync protocol: an older paired phone stops syncing - keep it unless the user asked"
    : "version bumped: the reader must still accept every older version, and say what an older app does with this one");

// --- 5. validators tightened ------------------------------------------------
const validatorRemoved = removedLines("src/utils/recordValidators.ts").filter((l) => l.trim() && !/^\s*(\/\/|\*|\/\*)/.test(l));
if (validatorRemoved.length)
  row("--", "src/utils/recordValidators.ts", `${validatorRemoved.length} line(s) changed: if it now rejects a value it accepted, one old record rejects the whole sync diff or backup - keep it a superset and normalize instead`);

// --- 6. byte-format files ---------------------------------------------------
const FORMAT_FILES = {
  "src/storage/encryptedStorage.ts": "at-rest envelope (V1/V2/V3 prefixes) - fixtures in encryptedStorage.test.ts",
  "src/crypto/nativeCrypto.ts": "AES/HMAC/KDF primitives - nativeCrypto.test.ts, goldenFixturesOnDesktopCrypto.test.ts",
  "src/utils/exportEncryption.ts": "password-protected backup file - exportEncryption.test.ts golden fixtures",
  "src/utils/appLock.ts": "PIN record (forward-compat contract in its header) - appLock.test.ts",
  "src/sync/transportService.ts": "sync envelope and HMAC (PROTOCOL_VERSION) - transportService.test.ts",
};
for (const [f, what] of Object.entries(FORMAT_FILES))
  if (changedFiles.includes(f)) row("--", f, `byte format? ${what}. Format change: new version tag, old ones still read, new golden fixture`);

// --- report -----------------------------------------------------------------
console.log(`Storage-migration check against ${base}: ${changedFiles.length} changed file(s)`);
if (!rows.length) console.log("\nNo findings: nothing here changes what is already stored.");
else {
  console.log("");
  for (const r of rows.sort((a, b) => (a.status === b.status ? 0 : a.status === "MISS" ? -1 : 1)))
    console.log(`${r.status.padEnd(4)}  ${r.where}  ${r.what}`);
}
const misses = rows.filter((r) => r.status === "MISS").length;
console.log(`\n${misses} MISS, ${rows.length - misses} to judge (--)`);
process.exit(misses ? 1 : 0);
