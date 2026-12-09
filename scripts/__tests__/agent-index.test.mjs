// BudgetArk - Agent index regression tests
// Pin the distinctions that affect whether the maps lead to the right source,
// runnable suite, or privacy decision. Run from the repo root with node --test.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { analyzeModule, resolveRelative, testCommand } from "../agent-index-modules.mjs";
import { symbolReferences } from "../agent-index-references.mjs";
import { copyLookup } from "../agent-index-copy.mjs";
import { backupFieldsByKey, restoreDestinations } from "../agent-index-backup.mjs";
import { workflowCommands } from "../agent-index-workflows.mjs";

test("re-exports, type aliases and a memo-wrapped default retain their public names", () => {
  const info = analyzeModule("view.tsx", `
    export { t, type Options as ViewOptions } from "./translate";
    export default React.memo(View);
    // import "./old";
    const lazy = () => import("./lazy");
  `);
  assert.deepEqual(info.exports, ["t", "ViewOptions", "View (default)"]);
  assert.deepEqual([...info.imports], ["./translate", "./lazy"]);
});

test("symbol lookup follows aliases across a re-export without matching shadowed or unrelated names", () => {
  const sources = new Map([
    ["src/model.ts", "export class RecordType {};\nexport const other = 1;"],
    ["src/barrel.ts", "export { RecordType as Renamed } from './model';"],
    ["src/consumer.ts", [
      "import { Renamed as Local } from './barrel';",
      "const make = (): Local => new Local();",
      "function shadow(Local: number) { return Local; }",
    ].join("\n")],
    ["src/other.ts", "import { other } from './model'; const RecordType = other;"],
  ]);
  const def = { path: "src/model.ts", exports: ["RecordType", "other"] };
  const { references } = symbolReferences(sources, [def], "RecordType", "native").get(def.path);
  assert.deepEqual([...references].sort(), [
    "src/barrel.ts:1 (runtime)", "src/consumer.ts:2 (runtime)", "src/consumer.ts:2 (type)",
  ]);
});

test("symbol lookup still binds through export-star barrels and chained renames", () => {
  const sources = new Map([
    ["src/model.ts", "export interface Plan { id: string }"],
    ["src/star.ts", "export * from './model';"],
    ["src/rename.ts", "import { Plan as Step } from './star';\nexport { Step as Stage };"],
    ["src/use.ts", "import { Stage } from './rename';\nexport const s: Stage = { id: 'x' };"],
    ["src/unrelated.ts", "export const z = 1;"],
  ]);
  const def = { path: "src/model.ts", exports: ["Plan"] };
  const { references } = symbolReferences(sources, [def], "Plan", "native").get(def.path);
  assert.deepEqual([...references].sort(), ["src/rename.ts:2 (type)", "src/use.ts:2 (type)"]);
});

test("copy lookup preserves duplicate labels, follows locale assembly and separates dynamic calls", () => {
  const sources = new Map([
    ["src/i18n/locales/en/index.ts", `import { inbox as fragment } from "./inbox";
      export const en = { budget: { inbox: fragment }, common: { skip: "Skip all" } } as const;`],
    ["src/i18n/locales/en/inbox.ts", 'export const inbox = {skip: "Skip all", days_other: "{{count}} days"} as const;'],
    ["src/View.tsx", 't("budget.inbox.skip");\nt(key);\nt("budget.inbox.days", { count });'],
  ]);
  const result = copyLookup(sources, "Skip all").join("\n");
  assert.match(result, /budget\.inbox\.skip = "Skip all"/);
  assert.match(result, /common\.skip = "Skip all"/);
  assert.match(result, /src\/View.tsx:1/);
  assert.doesNotMatch(result, /src\/View.tsx:2/);
  assert.match(copyLookup(sources, "--dynamic").join("\n"), /src\/View.tsx:2 +key/);
  assert.match(copyLookup(sources, "budget.inbox.days").join("\n"), /src\/View.tsx:3/);
});

test("copy lookup matches template keys by pattern, apart from literal sites", () => {
  const sources = new Map([
    ["src/i18n/locales/en/index.ts", `export const en = { cadence: { weekly: { label: "Weekly" } }, other: { weekly: "Weekly" } } as const;`],
    ["src/View.tsx", "t(`cadence.${c}.label`);\nt(`${ns}.${k}`);\nt(`budget.${c}`);\nt(`${ns}.weekly`);"],
  ]);
  const result = copyLookup(sources, "Weekly").join("\n");
  assert.match(result, /cadence\.weekly\.label = "Weekly"[\s\S]*Possible template call sites \(1[\s\S]*src\/View.tsx:1/);
  // No namespace to anchor on (2, 4), or another namespace (3).
  assert.doesNotMatch(result, /src\/View.tsx:[234]/);
  assert.match(result, /4 non-literal calls: 0 resolved by branch or key table, 2 templates checked by key pattern, 2 unresolved/);
});

test("copy lookup counts each literal branch of ?:, ?? and || as a call site", () => {
  const sources = new Map([
    ["src/i18n/locales/en/index.ts", `export const en = { a: { on: "On", off: "Off", fallback: "Default" } } as const;`],
    ["src/View.tsx", 't(open ? "a.on" : ("a.off"));\nt(MAP[k] ?? "a.fallback");'],
  ]);
  assert.match(copyLookup(sources, "a.off").join("\n"), /Literal call sites \(1\):\n {4}src\/View.tsx:1/);
  const fallback = copyLookup(sources, "Default").join("\n");
  assert.match(fallback, /src\/View.tsx:2/);
  // The map lookup is still opaque, so the call stays unresolved.
  assert.match(fallback, /2 non-literal calls: 1 resolved by branch or key table, 0 templates checked by key pattern, 1 unresolved/);
});

test("copy lookup follows same-file key tables and one-expression key helpers", () => {
  const sources = new Map([
    ["src/i18n/locales/en/index.ts", `export const en = { e: { name: "Name?", apy: "APY?" }, k: { own: "Yours", joint: "Ours" } } as const;`],
    ["src/View.tsx", [
      'const KEYS = { name: "e.name", apy: "e.apy" } as const satisfies Record<string, string>;',
      'const kicker = (o) => (o === "joint" ? ("k.joint" as const) : ("k.own" as const));',
      "t(KEYS[field]);",
      "t(KEYS.name);",
      "t(kicker(owner));",
      "t(other[field]);",
    ].join("\n")],
  ]);
  const apy = copyLookup(sources, "e.apy").join("\n");
  assert.match(apy, /Literal call sites \(1\):\n {4}src\/View.tsx:3 \(via KEYS\)/);
  assert.match(copyLookup(sources, "e.name").join("\n"), /src\/View.tsx:3 \(via KEYS\)\n {4}src\/View.tsx:4 \(via KEYS\)/);
  assert.match(copyLookup(sources, "Ours").join("\n"), /src\/View.tsx:5 \(via kicker\(\)\)/);
  assert.match(apy, /4 non-literal calls: 3 resolved by branch or key table, 0 templates checked by key pattern, 1 unresolved/);
});

test("copy lookup follows a callback's field over same-file option rows", () => {
  const sources = new Map([
    ["src/i18n/locales/en/index.ts", `export const en = { m: { a: "Alpha", b: "Beta", c: "Gamma" } } as const;`],
    ["src/View.tsx", [
      'const ROWS = { one: [{ id: "a", title: "m.a" }], two: [{ id: "b", title: "m.b" }, { id: "x" }] } as const;',
      "function View({ menu }) {",
      "  const rows = menu ? ROWS[menu] : [];",
      "  return rows.map((row) => t(row.title));",
      "}",
      "function Other({ row }) { return t(row.title); }",
      "const dup = 1;",
      "{ const dup = [{ title: \"m.c\" }]; dup.map((r) => t(r.title)); }",
    ].join("\n")],
  ]);
  assert.match(copyLookup(sources, "Beta").join("\n"), /Literal call sites \(1\):\n {4}src\/View.tsx:4 \(via rows\[\]\.title\)/);
  // Not a callback parameter (6); a const name declared twice (8).
  assert.match(copyLookup(sources, "Gamma").join("\n"), /Literal call sites \(0\)/);
  assert.match(copyLookup(sources, "Alpha").join("\n"), /3 non-literal calls: 1 resolved by branch or key table, 0 templates checked by key pattern, 2 unresolved/);
});

test("copy lookup splices a const template into a template key before matching", () => {
  const sources = new Map([
    ["src/i18n/locales/en/index.ts", `export const en = { p: { dense: { name: "Dense" } }, q: { name: "Q name" } } as const;`],
    ["src/View.tsx", [
      "function View({ id }) {",
      "  const base = `p.${id}` as \"p.dense\";",
      "  return t(`${base}.name`);",
      "}",
      "t(`${unknown}.name`);",
    ].join("\n")],
  ]);
  const dense = copyLookup(sources, "Dense").join("\n");
  assert.match(dense, /Possible template call sites \(1[\s\S]*src\/View.tsx:3/);
  // base names namespace p, so q.name is not a possible site; line 5 has no namespace.
  assert.doesNotMatch(copyLookup(sources, "Q name").join("\n"), /src\/View.tsx:[35]/);
  assert.match(dense, /2 non-literal calls: 0 resolved by branch or key table, 1 templates checked by key pattern, 1 unresolved/);
});

test("backup fields and real restore writes are independent", () => {
  const keys = new Set(["@budgetark_user", "@budgetark_card_benefits", "@budgetark_people"]);
  const exported = backupFieldsByKey(keys, "const exportPayload = {user: {id: user.id}, cardInsights: cardInsightsForBackup(state)};");
  assert.deepEqual(exported.get("@budgetark_user"), ["`user` (only id)"]);
  assert.match(exported.get("@budgetark_card_benefits")[0], /excludes bank links/);
  const restores = restoreDestinations(`
    const KEYS = { USER: "@budgetark_user", CARD: "@budgetark_card_benefits", PEOPLE: "@budgetark_people" } as const;
    if (user && mode === "replace") tempWrites.push([KEYS.USER + TEMP_SUFFIX, user]);
    tempWrites.push([KEYS.PEOPLE + TEMP_SUFFIX, people]);
  `);
  assert.equal(restores.get("@budgetark_user"), "replace only");
  assert.equal(restores.get("@budgetark_people"), "yes");
  assert.equal(restores.has("@budgetark_card_benefits"), false);
  assert.equal(exported.has("@budgetark_people"), false);
});

test("workflow references follow step directories, matrix scripts and nested npm scripts", () => {
  const steps = `jobs:
  build:
    strategy:
      matrix:
        include: [{script: dist}]
    steps:
      - working-directory: desktop
        run: npm run \${{ matrix.script }}
      - run: |
          # node scripts/no.mjs
          node --no-warnings scripts/yes.mjs
`;
  const packages = new Map([["desktop/package.json", { dist: "npm run build", build: "node build.mjs" }]]);
  const files = new Set(["desktop/build.mjs", "scripts/yes.mjs", "scripts/no.mjs"]);
  const actual = workflowCommands(steps, packages, files).filter((s) => s.target);
  assert.deepEqual(actual.map((s) => s.label), [
    "desktop/package.json#dist → desktop/package.json#build → desktop/build.mjs", "scripts/yes.mjs",
  ]);
});

test("storage area lists scanning contracts separately from direct suite commands", () => {
  const map = fs.readFileSync(new URL("../../docs/agents/map/storage.md", import.meta.url), "utf8");
  assert.match(map, /Also checked by.*--runTestsByPath src\/storage\/__tests__\/resetCoverage\.test\.ts/);
});

test("an extensionless app import can have distinct native and web implementations", () => {
  const files = new Set(["src/Tip.tsx", "src/Tip.web.tsx"]);
  assert.deepEqual(resolveRelative("src/Profile.tsx", "./Tip", files), [
    { path: "src/Tip.web.tsx", platform: "web" }, { path: "src/Tip.tsx", platform: "native" },
  ]);
  assert.deepEqual(resolveRelative("src/Profile.tsx", "./Tip.web", files), [{ path: "src/Tip.web.tsx" }]);
});

test("test routes distinguish fixtures, root Jest, and the Worker project", () => {
  assert.equal(testCommand("src/__tests__/fixtures.ts"), null);
  assert.equal(testCommand("desktop/__tests__/store.test.ts"), "npm test -- --runTestsByPath desktop/__tests__/store.test.ts");
  assert.equal(testCommand("worker/quotes-proxy/src/index.test.ts"), "npm --prefix worker/quotes-proxy test -- src/index.test.ts");
});

test("the storage map distinguishes shared balances and snapshots from the local prompt", () => {
  const map = fs.readFileSync(new URL("../../docs/agents/map/storage-keys.md", import.meta.url), "utf8");
  for (const [key, field] of [
    ["month_balance_prompt", "not sent"],
    ["month_start_balances", "`monthStartBalances`"],
    ["net_worth_snapshots", "`netWorthSnapshots`"],
    ["connection_ingest_ledger", "`dismissedTransactions` (dismissals only)"],
  ]) {
    const row = map.split("\n").find((line) => line.startsWith(`| \`@budgetark_${key}\` |`));
    assert.ok(row?.endsWith(`| ${field} |`), `Unexpected sync status: ${key}`);
  }
});
