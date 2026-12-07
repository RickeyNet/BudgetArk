#!/usr/bin/env node
// BudgetArk - Agent Index Generator
//
// Builds docs/agents/map/*.md: a per-area file map for coding agents (and
// humans) so they can find the right file - and see what it exports, how big
// it is, what tests it, and who imports it - without opening dozens of files
// first. Every source file's `BudgetArk - <Name>` header comment is the
// summary source, so keeping headers accurate keeps the index accurate.
//
// Output is deterministic (sorted, no timestamps) so `--check` can fail CI
// when the committed map drifts from the code.
//
// Usage:
//   node scripts/build-agent-index.mjs          # (re)write docs/agents/map
//   node scripts/build-agent-index.mjs --check  # exit 1 if map is stale

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "agents", "map");
const CHECK = process.argv.includes("--check");

const SOURCE_EXT = /\.(ts|tsx|js|mjs|cjs)$/;
const MAX_SUMMARY = 260;
const MAX_EXPORTS = 14;
const MAX_USED_BY = 4;
const MAX_TESTS = 5;

// Area = one output file. First matching prefix wins; order matters.
const AREAS = [
  { key: "screens", title: "Screens (tabs + pushed screens)", prefixes: ["src/screens/"] },
  { key: "components", title: "Components (modals, cards, shared UI)", prefixes: ["src/components/"] },
  { key: "storage", title: "Storage (encrypted persistence, one module per domain)", prefixes: ["src/storage/"] },
  { key: "sync", title: "P2P LAN partner sync", prefixes: ["src/sync/"] },
  { key: "services", title: "Services (bank connections, backups, attachments, quotes)", prefixes: ["src/services/", "src/connections/"] },
  { key: "utils", title: "Utils (pure logic - the tested core)", prefixes: ["src/utils/"] },
  { key: "data", title: "Static data + lessons (release notes, spotlights, lesson content + lesson UI, templates)", prefixes: ["src/data/", "src/lessons/", "src/achievements/", "src/categories/"] },
  { key: "platform", title: "Platform (desktop/web policies + bridges)", prefixes: ["src/platform/"] },
  { key: "theme-i18n", title: "Theme + i18n", prefixes: ["src/theme/", "src/i18n/"] },
  {
    key: "app-shell",
    title: "App shell (root, navigation, providers, hooks, notifications, onboarding, misc)",
    prefixes: ["App.tsx", "index.js", "src/"],
  },
  { key: "desktop", title: "Desktop app (Electron shell)", prefixes: ["desktop/"] },
  { key: "worker", title: "Cloudflare quotes-proxy Worker", prefixes: ["worker/"] },
  {
    key: "tooling",
    title: "Scripts, lint rules, Expo plugins, native targets, skill checkers",
    prefixes: ["scripts/", "plugins/", "targets/", "eslint-rules/", ".claude/skills/"],
  },
];

// Locale trees are huge, repetitive string tables: summarised, not listed.
const isLocaleFile = (p) => /^src\/i18n\/locales\//.test(p);
const isTestFile = (p) => /(__tests__\/|\.test\.(ts|tsx|js|mjs)$)/.test(p);

function isIndexable(p) {
  return (
    SOURCE_EXT.test(p) &&
    !/(^|\/)(node_modules|dist|build|web-dist|coverage)\//.test(p) &&
    (!/\.d\.ts$/.test(p) || p === "src/i18n/i18next.d.ts") &&
    !/(^|\/)(babel|metro|jest|eslint)\.config\.js$/.test(p)
  );
}

const gitFiles = (...flags) =>
  execFileSync("git", ["ls-files", "-z", ...flags], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter(Boolean);

// Untracked-but-not-ignored source files. Writing the map includes them, so a
// new file shows up before it is staged. --check leaves them out: CI only has
// committed files, and the local check must fail exactly when CI would.
const UNTRACKED = gitFiles("--others", "--exclude-standard").filter(isIndexable).sort();

// Files deleted from disk but still tracked drop out.
function trackedFiles() {
  return [...new Set([...gitFiles("--cached"), ...(CHECK ? [] : UNTRACKED)])]
    .filter((p) => fs.existsSync(path.join(ROOT, p)))
    .filter(isIndexable)
    .sort();
}

function read(p) {
  return fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n?/g, "\n");
}

// --- header summary -------------------------------------------------------

function leadingComment(src) {
  let s = src.replace(/^#![^\n]*\n/, "").replace(/^\s*(["'])use strict\1;?\s*/, "");
  s = s.replace(/^\s+/, "");
  if (s.startsWith("/*")) {
    const end = s.indexOf("*/");
    if (end === -1) return null;
    return s
      .slice(2, end)
      .split("\n")
      .map((l) => l.replace(/^\s*\*+ ?/, "").replace(/\s+$/, ""));
  }
  if (s.startsWith("//")) {
    const lines = [];
    for (const l of s.split("\n")) {
      if (!/^\s*\/\//.test(l)) break;
      lines.push(l.replace(/^\s*\/\/+ ?/, "").replace(/\s+$/, ""));
    }
    return lines;
  }
  return null;
}

function summarize(src) {
  const lines = leadingComment(src);
  if (!lines) return { title: "", summary: "" };
  let title = "";
  const body = [];
  for (const l of lines) {
    const t = l.match(/^BudgetArk\s*[-–—:]\s*(.+)$/);
    if (t && !title) {
      title = t[1].trim();
      continue;
    }
    if (/^File:\s/.test(l)) continue;
    if (/^@(file|module|fileoverview)\b/.test(l)) continue;
    body.push(l);
  }
  // First non-empty paragraph.
  while (body.length && !body[0].trim()) body.shift();
  const para = [];
  for (const l of body) {
    if (!l.trim()) break;
    para.push(l.trim());
  }
  let summary = para.join(" ").replace(/\s+/g, " ").trim();
  if (summary.length > MAX_SUMMARY) {
    const cut = summary.slice(0, MAX_SUMMARY);
    const dot = cut.lastIndexOf(". ");
    summary = (dot > 80 ? cut.slice(0, dot + 1) : cut.replace(/\s+\S*$/, "") + " …").trim();
  }
  return { title, summary };
}

// --- exports + imports ----------------------------------------------------

function exportsOf(src) {
  const names = new Set();
  const decl = /^export\s+(?:declare\s+)?(default\s+)?(?:async\s+)?(function\*?|const|let|var|class|abstract\s+class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = decl.exec(src))) names.add(m[1] ? `${m[3]} (default)` : m[3]);
  const list = /^export\s+(?:type\s+)?\{([^}]*)\}(?!\s*from)/gm;
  while ((m = list.exec(src))) {
    for (const part of m[1].split(",")) {
      const n = part.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, "").trim();
      if (n) names.add(n);
    }
  }
  if (/^export\s+\*\s+from/m.test(src)) names.add("* (re-exports)");
  const def = src.match(/^export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/m);
  if (def) names.add(`${def[1]} (default)`);
  if (/^module\.exports\s*=/m.test(src)) names.add("module.exports");
  return [...names];
}

function importSpecifiers(src) {
  const specs = new Set();
  const re = /(?:from\s+|import\s*\(\s*|require\s*\(\s*|^import\s+)(["'])(\.{1,2}\/[^"']+)\1/gm;
  let m;
  while ((m = re.exec(src))) specs.add(m[2]);
  return [...specs];
}

function resolveImport(fromFile, spec, fileSet) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  const cands = [base, ...[".ts", ".tsx", ".js", ".mjs", ".cjs"].map((e) => base + e), ...["ts", "tsx", "js"].map((e) => `${base}/index.${e}`)];
  // `./foo.js` in ESM-style TS may point at foo.ts.
  if (/\.js$/.test(base)) cands.push(base.replace(/\.js$/, ".ts"), base.replace(/\.js$/, ".tsx"));
  return cands.find((c) => fileSet.has(c)) ?? null;
}

// Rounded so routine edits don't make the committed map stale; the number
// only has to tell an agent "read it whole" vs "grep / read a slice".
function roundLines(n) {
  if (n < 100) return Math.max(10, Math.round(n / 10) * 10);
  if (n < 1000) return Math.round(n / 50) * 50;
  return Math.round(n / 250) * 250;
}

// --- decisions ----------------------------------------------------------
//
// CLAUDE.md: comments saying "deliberately" / "intentionally" mark
// load-bearing decisions. Collecting them per area lets an agent see the
// decisions in the area it is about to change before it "fixes" one.

const DECISION_WORD = /\b(deliberate(ly)?|intentional(ly)?|on purpose)\b/i;
const MAX_DECISION = 420;

/** Comment blocks (as cleaned text) plus the code line that follows each. */
function commentBlocks(src) {
  const lines = src.split("\n");
  const blocks = [];
  const nextCode = (from) => {
    for (let j = from; j < lines.length; j++) {
      const t = lines[j].trim();
      if (t && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*")) return t;
    }
    return "";
  };
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (t.startsWith("/*")) {
      const body = [];
      let j = i;
      for (; j < lines.length; j++) {
        body.push(lines[j]);
        if (lines[j].includes("*/")) break;
      }
      const text = body
        .map((l) => l.replace(/^\s*\/\*+/, "").replace(/\*+\/\s*$/, "").replace(/^\s*\*+ ?/, ""))
        .join(" ");
      blocks.push({ text, anchor: nextCode(j + 1) });
      i = j + 1;
      continue;
    }
    if (t.startsWith("//")) {
      const body = [];
      let j = i;
      for (; j < lines.length && lines[j].trim().startsWith("//"); j++) {
        body.push(lines[j].trim().replace(/^\/\/+ ?/, ""));
      }
      blocks.push({ text: body.join(" "), anchor: nextCode(j) });
      i = j;
      continue;
    }
    // Trailing comment after code: `foo(); // deliberately ...`
    const trail = lines[i].match(/[;,)}\]]\s*\/\/ ?(.*)$/);
    if (trail) blocks.push({ text: trail[1], anchor: t.slice(0, t.indexOf("//")).trim() });
    i++;
  }
  return blocks;
}

function decisionsIn(src) {
  const out = [];
  for (const b of commentBlocks(src)) {
    let text = b.text.replace(/\s+/g, " ").trim();
    if (!DECISION_WORD.test(text)) continue;
    // File header: drop the "BudgetArk - Name File: path" preamble.
    text = text.replace(/^BudgetArk\s*-\s*.*?File:\s*\S+\s*/, "");
    if (text.length > MAX_DECISION) {
      // Window around the keyword: the reason usually sits right after it.
      const at = text.search(DECISION_WORD);
      const from = Math.max(0, at - 160);
      text = (from ? "… " : "") + text.slice(from, from + MAX_DECISION).replace(/\s+\S*$/, "") + " …";
    }
    const anchor = b.anchor.length > 90 ? b.anchor.slice(0, 90).replace(/\s+\S*$/, "") + " …" : b.anchor;
    out.push({ text, anchor });
  }
  return out;
}

// One file per area (decisions-<area>.md), so checking the decisions before
// a storage change loads the storage ones, not all of them.
function renderDecisions(area, decisions) {
  const total = decisions.reduce((n, d) => n + d.items.length, 0);
  const out = [
    "<!-- GENERATED by scripts/build-agent-index.mjs - do not edit; run `npm run index:agents` -->",
    `# Load-bearing decisions: ${area.key}`,
    "",
    `${total} comments in ${decisions.length} files under ${area.title} say a choice was made *deliberately* / *intentionally* / *on purpose*.`,
    "These are not bugs. Before changing behavior in a file listed here, read its entries;",
    "if a change really must undo one, say so explicitly to the user. Other areas: [INDEX.md](INDEX.md).",
    "",
    "Each entry: the comment, then `→` the code line right after it (grep it to jump there).",
    "",
  ];
  for (const d of decisions) {
    out.push(`### \`${d.path}\``);
    for (const it of d.items) {
      const anchor = it.anchor ? `  \n  → \`${it.anchor.replace(/`/g, "'")}\`` : "";
      out.push(`- ${esc(it.text)}${anchor}`);
    }
    out.push("");
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

// --- storage keys -------------------------------------------------------
//
// Every `@budgetark_*` key, the module that owns it, and what Reset All
// Data, backups and partner sync do with it. The decision lists live in
// storage/debtStorage.ts (RESET_KEYS, KEPT_ON_RESET,
// CLEARED_ELSEWHERE_ON_RESET); resetCoverage.test.ts enforces them. This
// table is the lookup: "what happens to this key?" in one grep.

const KEY_LITERAL = /["'`](@budgetark_[A-Za-z0-9_]+)["'`]/g;

/** The text of `const NAME ... = [ ... ]` or `{ ... }`, up to its closing line. */
function block(src, name) {
  const at = src.search(new RegExp(`const ${name}\\b`));
  if (at === -1) return "";
  const end = /\n(\]|\})( as const)?;/.exec(src.slice(at));
  return end ? src.slice(at, at + end.index + end[0].length) : "";
}

function storageKeys(srcCache, sources) {
  const debt = srcCache.get("src/storage/debtStorage.ts") ?? "";
  const imp = srcCache.get("src/utils/importData.ts") ?? "";
  const resetBlock = block(debt, "RESET_KEYS");
  const keptBlock = block(debt, "KEPT_ON_RESET");
  const elsewhereBlock = block(debt, "CLEARED_ELSEWHERE_ON_RESET");
  const backupBlock = block(imp, "KEYS");
  const debtConsts = new Map([...block(debt, "STORAGE_KEYS").matchAll(/(\w+):\s*"(@budgetark_\w+)"/g)].map((m) => [m[1], m[2]]));
  const reset = new Set([...resetBlock.matchAll(KEY_LITERAL)].map((m) => m[1]));
  for (const m of resetBlock.matchAll(/STORAGE_KEYS\.(\w+)/g)) if (debtConsts.has(m[1])) reset.add(debtConsts.get(m[1]));
  const pairs = (b) => new Map([...b.matchAll(/"(@budgetark_\w+)":\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const kept = pairs(keptBlock);
  const elsewhere = pairs(elsewhereBlock);
  const backup = new Set([...backupBlock.matchAll(KEY_LITERAL)].map((m) => m[1]));

  // Owner: a file naming the key outside the decision lists themselves.
  const owners = new Map();
  for (const p of [...sources, "App.tsx"]) {
    let src = srcCache.get(p);
    if (!src) continue;
    if (p === "src/storage/debtStorage.ts") src = src.replace(resetBlock, "").replace(keptBlock, "").replace(elsewhereBlock, "");
    if (p === "src/utils/importData.ts") src = src.replace(backupBlock, "");
    for (const m of src.matchAll(KEY_LITERAL)) {
      if (!owners.has(m[1])) owners.set(m[1], new Set());
      owners.get(m[1]).add(p);
    }
  }
  const all = [...new Set([...owners.keys(), ...reset, ...kept.keys(), ...elsewhere.keys()])].sort();
  return all.map((key) => {
    const files = [...(owners.get(key) ?? [])].sort();
    const synced = files.some((f) => /export (const|async function|function) \w*FromSync\b/.test(srcCache.get(f) ?? ""));
    let onReset;
    if (reset.has(key)) onReset = "wiped";
    else if (elsewhere.has(key)) onReset = `wiped by ${elsewhere.get(key)}`;
    else if (kept.has(key)) onReset = `**kept**: ${kept.get(key)}`;
    else onReset = "**UNDECIDED** (resetCoverage.test.ts fails)";
    return { key, files, onReset, backup: backup.has(key), synced };
  });
}

function renderStorageKeys(rows) {
  const out = [
    "<!-- GENERATED by scripts/build-agent-index.mjs - do not edit; run `npm run index:agents` -->",
    "# Storage keys",
    "",
    `${rows.length} \`@budgetark_*\` keys. **Reset**: what Reset All Data does (lists in \`src/storage/debtStorage.ts\`: \`RESET_KEYS\`,`,
    "`KEPT_ON_RESET`, `CLEARED_ELSEWHERE_ON_RESET`; `src/storage/__tests__/resetCoverage.test.ts` fails on a key in none).",
    "**Backup**: in `importData.ts` `KEYS` (exported and restored). **Sync-aware**: its module exports a `*FromSync`",
    "function (partner sync merges it; the `SyncDiff` field is in `src/sync/types.ts`).",
    "A new key: decide all three columns (`src/storage/CLAUDE.md`).",
    "",
    "| key | module | reset | backup | sync-aware |",
    "| --- | --- | --- | :---: | :---: |",
  ];
  for (const r of rows) {
    const mod = r.files.length ? r.files.map((f) => `\`${f.replace(/^src\//, "")}\``).join(", ") : "—";
    out.push(`| \`${r.key}\` | ${mod} | ${esc(r.onReset)} | ${r.backup ? "yes" : ""} | ${r.synced ? "yes" : ""} |`);
  }
  return out.join("\n") + "\n";
}

// --- build ----------------------------------------------------------------

function build() {
  const all = trackedFiles();
  const fileSet = new Set(all);
  const sources = all.filter((p) => !isTestFile(p) && !isLocaleFile(p));
  const tests = all.filter(isTestFile);

  const srcCache = new Map(all.map((p) => [p, read(p)]));

  // Reverse import graph (tests excluded from "used by", counted separately).
  const usedBy = new Map();
  const testedBy = new Map();
  for (const f of all) {
    if (isLocaleFile(f)) continue;
    for (const spec of importSpecifiers(srcCache.get(f))) {
      const target = resolveImport(f, spec, fileSet);
      if (!target || target === f) continue;
      const bucket = isTestFile(f) ? testedBy : usedBy;
      if (!bucket.has(target)) bucket.set(target, new Set());
      bucket.get(target).add(f);
    }
  }

  const areaFiles = new Map(AREAS.map((a) => [a.key, []]));
  for (const p of sources) {
    const area = AREAS.find((a) => a.prefixes.some((pre) => p === pre || p.startsWith(pre)));
    if (!area) continue;
    const src = srcCache.get(p);
    const { title, summary } = summarize(src);
    areaFiles.get(area.key).push({
      path: p,
      title,
      summary,
      lines: roundLines(src.split("\n").length),
      exports: exportsOf(src),
      usedBy: [...(usedBy.get(p) ?? [])].sort(),
      tests: [...(testedBy.get(p) ?? [])].sort(),
    });
  }

  const outputs = new Map();
  const overview = [];
  for (const area of AREAS) {
    const files = areaFiles.get(area.key);
    if (!files.length) continue;
    outputs.set(`${area.key}.md`, renderArea(area, files, srcCache));
    const totalLines = files.reduce((n, f) => n + f.lines, 0);
    const tested = files.filter((f) => f.tests.length).length;
    overview.push(`| [${area.key}](${area.key}.md) | ${area.title} | ${files.length} | ${totalLines.toLocaleString("en-US")} | ${tested} |`);
  }

  const localeNs = all
    .filter((p) => /^src\/i18n\/locales\/en\/[^/]+\.ts$/.test(p))
    .map((p) => path.posix.basename(p, ".ts"))
    .filter((n) => n !== "index");
  const localeLangs = [...new Set(all.filter(isLocaleFile).map((p) => p.split("/")[3]).filter((s) => s && !s.includes(".")))].sort();

  const decisions = sources
    .map((p) => ({ path: p, items: decisionsIn(srcCache.get(p)) }))
    .filter((d) => d.items.length)
    .map((d) => ({ ...d, area: AREAS.findIndex((a) => a.prefixes.some((pre) => d.path === pre || d.path.startsWith(pre))) }))
    .sort((x, y) => x.area - y.area || x.path.localeCompare(y.path));
  AREAS.forEach((area, i) => {
    const mine = decisions.filter((d) => d.area === i);
    if (mine.length) outputs.set(`decisions-${area.key}.md`, renderDecisions(area, mine));
  });

  const keyRows = storageKeys(srcCache, sources);
  outputs.set("storage-keys.md", renderStorageKeys(keyRows));

  outputs.set("INDEX.md", renderIndex(overview, sources.length, tests.length, localeNs, localeLangs, decisions));
  return outputs;
}

const esc = (s) => s.replace(/\|/g, "\\|");
const rel = (from, to) => {
  const a = from.split("/").slice(0, -1);
  const b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return b.slice(i).join("/");
};

function renderArea(area, files) {
  const out = [];
  out.push(`<!-- GENERATED by scripts/build-agent-index.mjs - do not edit; run \`npm run index:agents\` -->`);
  out.push(`# ${area.title}`, "");
  out.push(
    `Columns: **~lines** (rounded; read whole file only if small, otherwise grep / read a slice), **exports**, **used by** (non-test importers - your blast radius), **tests**.`,
    `Summary comes from the file's \`BudgetArk - <Name>\` header; "—" means the file has none (add one).`,
    "",
  );
  // Group by directory for scannability.
  const byDir = new Map();
  for (const f of files) {
    const dir = path.posix.dirname(f.path);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(f);
  }
  for (const [dir, group] of [...byDir].sort(([a], [b]) => a.localeCompare(b))) {
    out.push(`## \`${dir}/\``, "");
    for (const f of group) {
      const name = path.posix.basename(f.path);
      const head = f.title ? `**${name}** — ${f.title}` : `**${name}**`;
      out.push(`### ${head}`);
      out.push(`${f.summary ? esc(f.summary) : "—"}`);
      const meta = [`~${f.lines} lines`];
      if (f.exports.length) {
        const shown = f.exports.slice(0, MAX_EXPORTS).map((e) => `\`${e}\``).join(", ");
        meta.push(`exports: ${shown}${f.exports.length > MAX_EXPORTS ? ` +${f.exports.length - MAX_EXPORTS} more` : ""}`);
      }
      if (f.usedBy.length) {
        const shown = f.usedBy.slice(0, MAX_USED_BY).map((u) => rel(f.path, u)).join(", ");
        meta.push(`used by ${f.usedBy.length}: ${shown}${f.usedBy.length > MAX_USED_BY ? ", …" : ""}`);
      } else {
        meta.push("used by: none (entry point, dynamic import, or dead?)");
      }
      if (f.tests.length) {
        const names = f.tests.map((t) => path.posix.basename(t));
        meta.push(`tests: ${names.slice(0, MAX_TESTS).join(", ")}${names.length > MAX_TESTS ? ` +${names.length - MAX_TESTS} more` : ""}`);
      }
      out.push(`<sub>${esc(meta.join(" · "))}</sub>`, "");
    }
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

function renderIndex(overview, nSources, nTests, localeNs, localeLangs, decisions) {
  const nDecisions = decisions.reduce((n, d) => n + d.items.length, 0);
  return [
    `<!-- GENERATED by scripts/build-agent-index.mjs - do not edit; run \`npm run index:agents\` -->`,
    "# File map index",
    "",
    `${nSources} source files, ${nTests} test files. Start at [../README.md](../README.md) for routing; open one area file below, not all of them.`,
    "",
    "| area | covers | files | ~lines | files with tests |",
    "| --- | --- | ---: | ---: | ---: |",
    ...overview,
    "",
    "## Storage keys",
    "",
    "[storage-keys.md](storage-keys.md): every `@budgetark_*` key with its module and what Reset All Data, backups and partner sync do with it.",
    "",
    "## Load-bearing decisions",
    "",
    `${nDecisions} "deliberately / intentionally" comments across ${decisions.length} files, one file per area. Before changing a file, open its area's file and read that file's entries:`,
    "",
    ...AREAS.map((a, i) => {
      const mine = decisions.filter((d) => d.area === i);
      if (!mine.length) return null;
      const n = mine.reduce((k, d) => k + d.items.length, 0);
      return `- [decisions-${a.key}.md](decisions-${a.key}.md): ${n} in ${mine.length} files`;
    }).filter(Boolean),
    "",
    "## i18n locales (not listed per-file)",
    "",
    `Languages: ${localeLangs.map((l) => `\`${l}\``).join(", ")}. Each has the same namespace files under \`src/i18n/locales/<lang>/\`; \`en\` is the source of truth and \`src/i18n/locales/types.ts\` types the tree.`,
    "",
    `Namespaces: ${localeNs.map((n) => `\`${n}\``).join(", ")}.`,
    "",
  ].join("\n");
}

// --- write / check --------------------------------------------------------

const outputs = build();
if (CHECK) {
  const stale = [];
  for (const [name, content] of outputs) {
    const p = path.join(OUT_DIR, name);
    const cur = fs.existsSync(p) ? fs.readFileSync(p, "utf8").replace(/\r\n?/g, "\n") : null;
    if (cur !== content) stale.push(name);
  }
  const extra = fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).filter((n) => n.endsWith(".md") && !outputs.has(n)) : [];
  if (stale.length || extra.length) {
    console.error(`Agent index is stale (${[...stale, ...extra].join(", ")}). Run: npm run index:agents`);
    if (UNTRACKED.length) {
      console.error(
        `Not in git, so the check and CI ignore them: ${UNTRACKED.join(", ")}.\n` +
          "Stage them (git add) or delete them, then run npm run index:agents again."
      );
    }
    process.exit(1);
  }
  console.log("Agent index is up to date.");
} else {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const n of fs.readdirSync(OUT_DIR)) if (n.endsWith(".md") && !outputs.has(n)) fs.rmSync(path.join(OUT_DIR, n));
  for (const [name, content] of outputs) fs.writeFileSync(path.join(OUT_DIR, name), content);
  console.log(`Wrote ${outputs.size} files to ${path.relative(ROOT, OUT_DIR)}`);
  if (UNTRACKED.length) {
    console.log(
      `Indexed ${UNTRACKED.length} file(s) not yet in git: ${UNTRACKED.join(", ")}.\n` +
        "Stage or delete them: until then index:agents:check fails, as CI would."
    );
  }
}
