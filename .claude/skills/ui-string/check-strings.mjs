#!/usr/bin/env node
/**
 * BudgetArk - UI string checker
 *
 * Typecheck already fails on a key missing from a language (or a missing
 * ru/uk plural form), and locales.test.ts fails on a dropped {{placeholder}}
 * or a fragment copied over wholesale. This checks what neither can see, for
 * the strings changed since <base> (default HEAD, i.e. your uncommitted work):
 *
 *   MISS  a new or changed key left in English in another language
 *   MISS  Russian-only letters (ы э ъ ё) in Ukrainian, or Ukrainian-only
 *         letters (і ї є ґ) in Russian - one language pasted into the other
 *   MISS  a hard-coded English string added to a component (JSX text,
 *         accessibilityLabel/placeholder/title, a showConfirm title, message
 *         or button) or `i18n.t(` in a .tsx file (doesn't re-render on a
 *         language change)
 *   --    English reworded but a translation left as it was (judgment: a
 *         typo fix needs no retranslation, a meaning change does)
 *   --    a GLOSSARY.md term in the English with no sign of its prescribed
 *         translation (stem match only; inflection can fool it - read it)
 *
 * Usage:
 *   node .claude/skills/ui-string/check-strings.mjs [--base <git-ref>]
 *
 * CI runs it on pull requests against the base branch (.github/workflows/ci.yml).
 *
 * Exit 1 if any MISS row.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2);
const baseIdx = args.indexOf("--base");
const base = baseIdx >= 0 ? args[baseIdx + 1] : "HEAD";
const LANGS = ["de", "ru", "uk", "sv", "nb"];
const LOCALES = "src/i18n/locales";

const git = (...a) => {
  try {
    return execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }).replace(/\r\n?/g, "\n");
  } catch {
    return null;
  }
};
const fromDisk = (rel) => {
  const p = join(root, rel);
  return existsSync(p) ? readFileSync(p, "utf8") : null;
};
const fromBase = (rel) => git("show", `${base}:${rel}`);

// --- load a locale tree by transpiling its TS fragments ---------------------
function loadTree(lang, read) {
  const cache = new Map();
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports;
    const src = read(rel);
    if (src == null) return {};
    const module = { exports: {} };
    cache.set(rel, module);
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const req = (spec) => (spec.startsWith(".") ? load(posix.join(posix.dirname(rel), spec) + ".ts") : {});
    new Function("exports", "require", "module", js)(module.exports, req, module);
    return module.exports;
  };
  return load(`${LOCALES}/${lang}/index.ts`)[lang] ?? {};
}
const flatten = (tree, prefix = "", out = {}) => {
  for (const [k, v] of Object.entries(tree ?? {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[p] = v;
    else flatten(v, p, out);
  }
  return out;
};
const now = (lang) => flatten(loadTree(lang, fromDisk));
const then = (lang) => flatten(loadTree(lang, fromBase));

const enNow = now("en");
const enThen = then("en");
// "a_one" in English covers ru/uk "a_one", "a_few", "a_many".
const twins = (key, lang) => {
  const m = /^(.*)_one$/.exec(key);
  return m && (lang === "ru" || lang === "uk") ? [key, `${m[1]}_few`, `${m[1]}_many`] : [key];
};
const added = Object.keys(enNow).filter((k) => !(k in enThen));
const reworded = Object.keys(enNow).filter((k) => k in enThen && enThen[k] !== enNow[k]);

// --- glossary ---------------------------------------------------------------
const GLOSSARY_SECTIONS = { "German glossary": ["de"], "Russian and Ukrainian": ["ru", "uk"], Swedish: ["sv"], Norwegian: ["nb"] };
const glossary = Object.fromEntries(LANGS.map((l) => [l, []]));
{
  let langs = null;
  for (const line of (fromDisk("src/i18n/GLOSSARY.md") ?? "").replace(/\r/g, "").split("\n")) {
    if (line.startsWith("## ")) {
      langs = Object.entries(GLOSSARY_SECTIONS).find(([h]) => line.slice(3).startsWith(h))?.[1] ?? null;
      continue;
    }
    if (!langs || !line.startsWith("|") || /^\|\s*(English|---)/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.replace(/\(.*?\)/g, "").trim());
    const enTerms = cells[0].split(" / ").map((s) => s.trim().toLowerCase());
    langs.forEach((lang, i) => {
      const target = (cells[i + 1] ?? "").split(" / ").map((s) => s.trim());
      enTerms.forEach((term, j) => {
        // "debt / a debt" -> "Schuld / eine Schuld": pair by position when the
        // counts match, else any target form is accepted for every term.
        const accept = target.length === enTerms.length ? [target[j]] : target;
        if (term.length > 2) glossary[lang].push({ term, accept: accept.filter(Boolean) });
      });
    });
  }
}
const stem = (w) => w.toLowerCase().slice(0, Math.max(3, Math.min(5, w.length - 2)));
const glossaryHints = (enText, lang, text) => {
  const lower = enText.toLowerCase();
  const tLower = text.toLowerCase();
  const hints = [];
  for (const { term, accept } of glossary[lang]) {
    const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`);
    if (!re.test(lower)) continue;
    // Accept the glossary form if the stem of its main (longest) word appears.
    const ok = accept.some((a) => {
      const words = a.split(/[\s-]+/).filter((w) => w.length > 2);
      const main = words.sort((x, y) => y.length - x.length)[0];
      return main && tLower.includes(stem(main));
    });
    if (!ok) hints.push(`"${term}" -> ${accept.join(" / ")}`);
  }
  return hints;
};

// --- rows -------------------------------------------------------------------
const rows = [];
const row = (status, where, what) => rows.push({ status, where, what });
const cut = (s) => (s.length > 70 ? s.slice(0, 67) + "..." : s);
const latinWords = (s) => (s.replace(/\{\{.*?\}\}/g, "").match(/[A-Za-z]{2,}/g) ?? []).length;

const trees = Object.fromEntries(LANGS.map((l) => [l, now(l)]));
const treesThen = Object.fromEntries(LANGS.map((l) => [l, then(l)]));
for (const key of [...added, ...reworded]) {
  for (const lang of LANGS) {
    for (const k of twins(key, lang)) {
      const v = trees[lang][k];
      if (v == null) continue; // typecheck reports missing keys
      const where = `${lang}  ${k}`;
      if (v === enNow[key] && latinWords(v) >= 2) row("MISS", where, `still English: "${cut(v)}"`);
      else if (v === enNow[key]) row("--", where, `same as English ("${v}") - fine only for a name or shared word`);
      else if (reworded.includes(key) && treesThen[lang][k] === v)
        row("--", where, `English changed ("${cut(enThen[key])}" -> "${cut(enNow[key])}") but this didn't`);
      const hints = v === enNow[key] ? [] : glossaryHints(enNow[key], lang, v);
      if (hints.length) row("--", where, `glossary: ${hints.join("; ")} - not found in "${cut(v)}"`);
    }
  }
}
// Script mixing is checked over the whole tree: it's cheap and never legit.
for (const [lang, bad, name] of [
  ["uk", /[ыэъё]/i, "Russian letters ы/э/ъ/ё"],
  ["ru", /[іїєґ]/i, "Ukrainian letters і/ї/є/ґ"],
]) {
  for (const [k, v] of Object.entries(trees[lang])) if (bad.test(v)) row("MISS", `${lang}  ${k}`, `${name} in "${cut(v)}"`);
}

// --- hard-coded strings in changed components -------------------------------
const changed = [
  ...(git("diff", "--name-only", base) ?? "").split("\n"),
  ...(git("ls-files", "--others", "--exclude-standard") ?? "").split("\n"),
].filter((f) => /^(src\/.*|App)\.tsx?$/.test(f) && !f.startsWith(`${LOCALES}/`) && !/__tests__|\.test\./.test(f));
const HARD_CODED = [
  [/>\s*[A-Z][a-z]+(\s+[a-z']+)+[.!?]?\s*</, "JSX text"],
  [/\b(accessibilityLabel|accessibilityHint|placeholder|title|label)=["'][A-Z][a-z]/, "string prop"],
];
// showConfirm calls usually span several lines, so a per-line pattern misses
// them: read the arguments from the syntax tree. Returns [line, text] for each
// literal in the title, the message and the buttons' `text`. Alert.alert is
// banned (confirmHostCoverage.test.ts) but takes the same arguments.
const dialogLiterals = (file, source) => {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const literals = (n) => {
    if (!n) return;
    if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n)) {
      const words = ts.isTemplateExpression(n) ? [n.head, ...n.templateSpans.map((s) => s.literal)].map((p) => p.text).join(" ") : n.text;
      if (/[A-Za-z]{2,}/.test(words)) out.push([sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, n.getText(sf)]);
    } else if (ts.isConditionalExpression(n)) [n.whenTrue, n.whenFalse].forEach(literals);
    else if (ts.isBinaryExpression(n)) [n.left, n.right].forEach(literals);
    else if (ts.isParenthesizedExpression(n)) literals(n.expression);
  };
  const buttons = (n) => {
    if (ts.isPropertyAssignment(n) && n.name.getText(sf) === "text") literals(n.initializer);
    // An onPress body is code, not button text; a dialog raised in it is visited on its own.
    else if (!ts.isFunctionLike(n)) ts.forEachChild(n, buttons);
  };
  const visit = (n) => {
    if (ts.isCallExpression(n) && /^(showConfirm|Alert\.alert)$/.test(n.expression.getText(sf))) {
      const [title, message, list] = n.arguments;
      literals(title);
      literals(message);
      if (list) buttons(list);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
};
for (const file of new Set(changed)) {
  const untracked = git("ls-files", "--error-unmatch", file) == null;
  const addedLines = untracked
    ? (fromDisk(file) ?? "").split(/\r?\n/).map((l, i) => [i + 1, l])
    : (() => {
        const out = [];
        let n = 0;
        for (const l of (git("diff", "-U0", base, "--", file) ?? "").split("\n")) {
          const h = /^@@ -\S+ \+(\d+)/.exec(l);
          if (h) n = Number(h[1]);
          else if (l.startsWith("+") && !l.startsWith("+++")) out.push([n++, l.slice(1)]);
        }
        return out;
      })();
  for (const [n, line] of addedLines) {
    if (/^\s*(\/\/|\*|\/\*)/.test(line) || /__DEV__|console\./.test(line)) continue;
    for (const [re, what] of HARD_CODED) if (re.test(line)) row("MISS", `${file}:${n}`, `${what}: ${line.trim().slice(0, 90)}`);
    if (file.endsWith(".tsx") && /\bi18n\.t\(/.test(line)) row("MISS", `${file}:${n}`, "i18n.t( in a component - use useTranslation()'s t");
  }
  const addedText = new Map(addedLines);
  for (const [n, text] of dialogLiterals(file, fromDisk(file) ?? "")) {
    if (addedText.has(n) && !/__DEV__/.test(addedText.get(n))) row("MISS", `${file}:${n}`, `showConfirm literal: ${cut(text)}`);
  }
}

// --- report -----------------------------------------------------------------
console.log(`UI strings changed since ${base}: ${added.length} new, ${reworded.length} reworded English key(s)`);
for (const k of [...added, ...reworded]) console.log(`  ${added.includes(k) ? "new " : "edit"}  ${k}  "${enNow[k]}"`);
if (!rows.length) console.log("\nNo findings.");
else {
  console.log("");
  for (const r of rows.sort((a, b) => (a.status === b.status ? 0 : a.status === "MISS" ? -1 : 1)))
    console.log(`${r.status.padEnd(4)}  ${r.where}  ${r.what}`);
  // In GitHub Actions, judgment rows become PR annotations so a reworded
  // string with stale translations is seen even though it can't fail CI.
  // Glossary hints stay in the log only: stem matching is too noisy for a PR.
  if (process.env.GITHUB_ACTIONS)
    for (const r of rows) if (r.status === "--" && !r.what.startsWith("glossary")) console.log(`::warning title=UI string::${r.where}  ${r.what}`);
}
const misses = rows.filter((r) => r.status === "MISS").length;
console.log(`\n${misses} MISS, ${rows.length - misses} to judge (--)`);
process.exit(misses ? 1 : 0);
