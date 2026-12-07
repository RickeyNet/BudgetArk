#!/usr/bin/env node
/**
 * BudgetArk - Synced collection touchpoint checker
 *
 * A synced collection has to be wired into a dozen files, and missing one
 * fails silently: nothing crashes, the data just doesn't sync, back up,
 * reset or validate. This lists every touchpoint and says which ones never
 * mention the collection. It matches text, so a hit only means the name
 * appears there; read the hit to confirm it's real wiring.
 *
 * Usage:
 *   node .claude/skills/synced-collection/check-collection.mjs <syncDiffField> [--key @budgetark_x]
 *   e.g. node .claude/skills/synced-collection/check-collection.mjs people
 *
 * Exit 1 if any REQUIRED touchpoint is missing.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (rel) => {
  const p = join(root, rel);
  return existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n?/g, "\n") : null;
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const args = process.argv.slice(2);
const field = args.find((a) => !a.startsWith("--"));
const keyIdx = args.indexOf("--key");
let storageKey = keyIdx >= 0 ? args[keyIdx + 1] : undefined;
if (!field || !/^[A-Za-z_$][\w$]*$/.test(field)) {
  console.error("usage: check-collection.mjs <syncDiffField> [--key @budgetark_x]");
  process.exit(2);
}

// --- what we know about the collection ------------------------------------
const types = read("src/sync/types.ts") ?? "";
const diffBody = (() => {
  const s = types.indexOf("export interface SyncDiff {");
  return s < 0 ? "" : types.slice(s, types.indexOf("\n}", s));
})();
const fieldLine = diffBody.split("\n").find((l) => new RegExp(`^  ${esc(field)}\\??:`).test(l));
// Element type: `people?: DiffEntry<Person>[]` -> Person; `x?: Foo[]` -> Foo.
const elementType =
  fieldLine?.match(/DiffEntry<(\w+)>/)?.[1] ??
  fieldLine?.match(/:\s*(\w+)\[\]/)?.[1] ??
  fieldLine?.match(/Record<string,\s*(\w+)>/)?.[1];

const snake = field.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
if (!storageKey) {
  const keysBlock = read("src/utils/importData.ts") ?? "";
  storageKey = keysBlock.match(new RegExp(`\\b${snake.toUpperCase()}:\\s*"(@budgetark_[\\w]+)"`))?.[1];
}
if (!storageKey) {
  const want = `"@budgetark_${snake}"`;
  for (const f of readdirSync(join(root, "src/storage"))) {
    if (f.endsWith(".ts") && (read(`src/storage/${f}`) ?? "").includes(want)) {
      storageKey = want.slice(1, -1);
      break;
    }
  }
}

// --- touchpoints -----------------------------------------------------------
const word = (s) => new RegExp(`\\b${esc(s)}\\b`);
const quoted = (s) => new RegExp(`["'\`]${esc(s)}["'\`]`);
const resetKeysBlock = (src) => {
  const s = src.indexOf("const RESET_KEYS");
  return s < 0 ? "" : src.slice(s, src.indexOf("] as const", s));
};

// Validators are named is<Type>Item (records) or is<Type>Record (maps).
const validatorRe = elementType ? new RegExp(`\\bis${esc(elementType)}(Item|Record)\\b`) : null;

/** level: required | conditional (judgment: only if it applies) */
const checks = [
  { step: 3, file: "src/sync/types.ts", what: "optional field on SyncDiff", level: "required",
    test: () => !!fieldLine && fieldLine.includes(`${field}?:`) },
  { step: 3, file: "src/sync/__tests__/syncDiffContract.test.ts", what: "listed in OPTIONAL_FIELDS", level: "required", re: quoted(field) },
  { step: 4, file: "src/sync/diffEngine.ts", what: "compute + apply diff", level: "required", re: word(field) },
  { step: 5, file: "src/sync/syncPreferences.ts", what: "filterDiffByGroups group", level: "required", re: word(field) },
  { step: 6, file: "src/sync/syncActivity.ts", what: "SYNC_ACTIVITY_COLLECTIONS", level: "required", re: quoted(field) },
  { step: 2, file: "src/storage/debtStorage.ts", what: `RESET_KEYS has ${storageKey ?? "<storage key>"}`, level: "required",
    test: (src) => !!storageKey && resetKeysBlock(src).includes(`"${storageKey}"`) },
  { step: 7, file: "src/utils/recordValidators.ts", what: `is${elementType ?? "<Type>"}Item validator`, level: "required",
    re: validatorRe },
  { step: 8, file: "src/utils/exportData.ts", what: "exported (tombstones included)", level: "required", re: word(field) },
  { step: 8, file: "src/utils/importData.ts", what: `KEYS + merge for ${storageKey ?? "<storage key>"}`, level: "required",
    re: storageKey ? new RegExp(esc(storageKey) + "\\b") : null },
  { step: 1, file: "src/__tests__/fixtures.ts", what: `make${elementType ?? "<Type>"} fixture`, level: "conditional",
    re: elementType ? word(`make${elementType}`) : null },
  { step: 9, file: "src/utils/spreadsheetExport.ts", what: "spreadsheet export (if user-visible)", level: "conditional", re: word(field) },
  { step: 9, file: "src/utils/spreadsheetImport.ts", what: "spreadsheet import (if user-visible)", level: "conditional", re: word(field) },
  { step: 9, file: "src/components/SpreadsheetSchemaModal.tsx", what: "schema modal (if user-visible)", level: "conditional", re: word(field) },
  { step: 9, file: "docs/SPREADSHEET_SCHEMA.md", what: "schema doc (if user-visible)", level: "conditional", re: new RegExp(esc(field), "i") },
  { step: 10, file: "src/utils/currencyMigration.ts", what: "converts money fields (if any)", level: "conditional",
    re: elementType ? word(elementType) : word(field) },
  { step: 13, file: "src/sync/__tests__/diffEngine.collections.test.ts", alt: "src/sync/__tests__/diffEngine.test.ts",
    what: "diff engine test", level: "required", re: word(field) },
  { step: 13, file: "src/utils/__tests__/exportData.test.ts", what: "export test", level: "required", re: word(field) },
  { step: 13, file: "src/utils/__tests__/importData.test.ts", alt: "src/utils/__tests__/importData.merge.test.ts",
    what: "import test", level: "required", re: word(field) },
  { step: 13, file: "src/utils/__tests__/recordValidators.test.ts", what: "validator test", level: "required",
    re: validatorRe },
];

let missingRequired = 0;
console.log(`Collection: ${field}  type: ${elementType ?? "?"}  storage key: ${storageKey ?? "? (pass --key)"}\n`);
for (const c of checks) {
  const files = [c.file, c.alt].filter(Boolean);
  let hit = false;
  for (const f of files) {
    const src = read(f);
    if (src === null) continue;
    if (c.test ? c.test(src) : c.re ? c.re.test(src) : false) { hit = true; break; }
  }
  const mark = hit ? "ok  " : c.level === "required" ? "MISS" : "--  ";
  if (!hit && c.level === "required") missingRequired++;
  console.log(`${mark} [step ${String(c.step).padStart(2)}] ${c.file}  ${c.what}`);
}
console.log(
  `\n${missingRequired} required touchpoint(s) missing. "--" rows are judgment calls: ` +
    "decide and say which you skipped and why. Steps 11-12 (referential cleanup, reactive UI) aren't checkable here."
);
process.exit(missingRequired > 0 ? 1 : 0);
