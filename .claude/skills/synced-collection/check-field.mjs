#!/usr/bin/env node
/**
 * BudgetArk - Synced field touchpoint checker
 *
 * A new field on a record that partner sync already carries rides along
 * through the generic merge, export and import paths on its own - the record
 * is spread, never rebuilt. What doesn't come for free, and fails silently
 * when missed: the validator gate (an unvalidated field reaches this phone
 * from any peer or backup unchecked), the spreadsheet columns, currency
 * conversion for money, storage patch types, and referential cleanup for an
 * id. This lists those touchpoints for one field. It matches text, so a hit
 * only means the name appears there; read the hit to confirm.
 *
 * Usage:
 *   node .claude/skills/synced-collection/check-field.mjs <Type>.<field> [--validator isFooValue]
 *   e.g. node .claude/skills/synced-collection/check-field.mjs SavingsGoal.priority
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
const target = args.find((a) => !a.startsWith("--") && a.includes("."));
const vIdx = args.indexOf("--validator");
const [type, field] = (target ?? "").split(".");
if (!type || !field || !/^\w+$/.test(type) || !/^\w+$/.test(field)) {
  console.error("usage: check-field.mjs <Type>.<field> [--validator isFooValue]");
  process.exit(2);
}

// --- the field's declaration ------------------------------------------------
const types = read("src/types/index.ts") ?? "";
const ifaceStart = types.search(new RegExp(`export interface ${esc(type)}\\b[^{]*\\{`));
const ifaceBody = ifaceStart < 0 ? "" : types.slice(ifaceStart, types.indexOf("\n}", ifaceStart));
const declLine = ifaceBody.split("\n").find((l) => new RegExp(`^  ${esc(field)}\\??:`).test(l));
const fieldType = declLine?.replace(/^[^:]*:\s*/, "").replace(/;\s*$/, "") ?? "";
const isNumber = /^number\b/.test(fieldType);
const isIdRef = /Ids?$/.test(field) && field !== "id";

// Which SyncDiff collection carries this type (directly, or via a parent).
const syncTypes = read("src/sync/types.ts") ?? "";
const sdStart = syncTypes.indexOf("export interface SyncDiff {");
const syncDiffBody = sdStart < 0 ? "" : syncTypes.slice(sdStart, syncTypes.indexOf("\n}", sdStart));
const collection = syncDiffBody
  .split("\n")
  .find((l) => new RegExp(`(DiffEntry<${esc(type)}>|:\\s*${esc(type)}\\[\\]|Record<string,\\s*${esc(type)}>)`).test(l))
  ?.match(/^\s+(\w+)\??:/)?.[1];

// --- validator --------------------------------------------------------------
const validators = read("src/utils/recordValidators.ts") ?? "";
const fnBody = (src, name) => {
  const m = new RegExp(`(?:export )?const ${esc(name)}\\b`).exec(src);
  if (!m) return null;
  const end = src.indexOf("\n};", m.index);
  return src.slice(m.index, end < 0 ? undefined : end);
};
const validatorName =
  (vIdx >= 0 ? args[vIdx + 1] : undefined) ??
  [`is${type}Item`, `is${type}Record`, `is${type}sValue`, `is${type}Value`].find((n) => fnBody(validators, n) !== null);
const validatorBody = validatorName ? fnBody(validators, validatorName) : null;
const explainerName = `explain${type}Problem`;
const explainerBody = fnBody(validators, explainerName);

const testFiles = () => {
  const out = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r);
      else if (/\.test\.tsx?$/.test(e.name)) out.push(r);
    }
  };
  walk("src");
  return out.sort((a, b) => (a.endsWith("recordValidators.test.ts") ? -1 : b.endsWith("recordValidators.test.ts") ? 1 : 0));
};

// --- storage modules that handle the type -----------------------------------
const storageFiles = readdirSync(join(root, "src/storage"))
  .filter((f) => f.endsWith(".ts"))
  .map((f) => `src/storage/${f}`)
  .filter((f) => new RegExp(`\\b${esc(type)}\\b`).test(read(f) ?? ""));

// --- rows -------------------------------------------------------------------
const pascal = field[0].toUpperCase() + field.slice(1);
const fieldRe = new RegExp(`\\b${esc(field)}\\b`);
const columnRe = new RegExp(`\\b(${esc(field)}|${esc(pascal)})\\b`);
// "BudgetEntry" appears as getBudgetEntriesIncludingDeleted: match the plural too.
const typeMentioned = (src) => new RegExp(esc(type).replace(/y$/, "(y|ies)")).test(src ?? "");
const rows = [];
const row = (mark, file, what) => rows.push({ mark, file, what });
let missing = 0;
const need = (ok, file, what) => {
  if (!ok) missing++;
  row(ok ? "ok  " : "MISS", file, what);
};
const judge = (ok, file, what) => row(ok ? "ok  " : "--  ", file, what);

need(!!declLine, "src/types/index.ts", declLine ? `declared: ${declLine.trim()}` : `${type}.${field} not found in interface ${type}`);
if (declLine)
  need(declLine.includes(`${field}?:`), "src/types/index.ts", "optional (old records, backups and older peers lack it)");

if (validatorBody) {
  need(fieldRe.test(validatorBody), "src/utils/recordValidators.ts", `${validatorName} gates it (type, bounds, length)`);
  // Any test that calls the validator and names the field (refunds.test.ts
  // tests BudgetEntry.refund, not recordValidators.test.ts).
  const testHit = testFiles().find((f) => {
    const src = read(f) ?? "";
    return src.includes(validatorName) && fieldRe.test(src);
  });
  need(!!testHit, testHit ?? "src/utils/__tests__/recordValidators.test.ts", `${validatorName} test: absent ok, bad shape rejected`);
} else {
  need(false, "src/utils/recordValidators.ts", `no validator found for ${type} - pass --validator <name> (nested types are checked by the parent's isXValue)`);
}
if (explainerBody)
  need(fieldRe.test(explainerBody), "src/utils/recordValidators.ts", `${explainerName} names it (import error message)`);

const patchy = storageFiles.filter((f) => /\bPick<|\bpatch\b/.test(read(f) ?? ""));
for (const f of patchy)
  judge(fieldRe.test(read(f)), f, "patch / Pick<> types list it (only if the UI edits it through this module)");

const sheetFiles = [
  "src/utils/spreadsheetExport.ts",
  "src/utils/spreadsheetImport.ts",
  "src/components/SpreadsheetSchemaModal.tsx",
  "docs/SPREADSHEET_SCHEMA.md",
  "src/utils/__tests__/spreadsheetRoundTrip.test.ts",
];
if (typeMentioned(read("src/utils/spreadsheetExport.ts")) || (collection && new RegExp(`\\b${esc(collection)}\\b`).test(read("src/utils/spreadsheetExport.ts") ?? "")))
  for (const f of sheetFiles) judge(columnRe.test(read(f) ?? ""), f, "spreadsheet column (if user-visible)");

if (isNumber && typeMentioned(read("src/utils/currencyMigration.ts")))
  judge(fieldRe.test(read("src/utils/currencyMigration.ts")), "src/utils/currencyMigration.ts", "converted (if it is money)");

if (isIdRef) {
  judge(fieldRe.test(read("src/storage/__tests__/referentialCleanup.test.ts") ?? ""),
    "src/storage/__tests__/referentialCleanup.test.ts", "cleared when the target is deleted (or document tolerating a dangling id)");
  judge(fieldRe.test(read("src/storage/collectionRepair.ts") ?? ""), "src/storage/collectionRepair.ts", "corrupt-reference repair (if any)");
}

// --- report -----------------------------------------------------------------
console.log(
  `Field: ${type}.${field}  type: ${fieldType || "?"}  synced as: ${collection ?? "? (not a SyncDiff element - nested?)"}  validator: ${validatorName ?? "?"}\n`
);
for (const r of rows) console.log(`${r.mark} ${r.file}  ${r.what}`);
console.log(
  `\n${missing} required touchpoint(s) missing. "--" rows are judgment calls: decide and say which you skipped and why.\n` +
    "Not checkable here: updatedAt bumped on every edit, a device-only field kept out of SyncDiff and export, " +
    "and code that rebuilds the record field by field (it drops the new field)."
);
process.exit(missing > 0 ? 1 : 0);
