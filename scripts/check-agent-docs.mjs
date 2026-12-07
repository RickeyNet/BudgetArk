#!/usr/bin/env node
// BudgetArk - Agent Doc Name Check
//
// The agent docs (CLAUDE.md files, docs/agents/*.md, the project skills) send
// an agent to files and functions by name. A rename in the code leaves those
// pointers stale and nothing fails: the agent just goes looking for something
// that is gone. This fails when a name in backticks in one of those docs
// exists nowhere in the repo.
//
// What counts as a name: a backticked path (has a "/" or a file extension) is
// checked against the tracked files; any other backticked token is checked
// word by word, and only camelCase / PascalCase words count as code names
// (commands, keys, prose and ALLCAPS constants are skipped). A name that is
// gone on purpose is struck through: ~~`oldName`~~.
//
// Usage: node scripts/check-agent-docs.mjs   (exit 1 on a missing name)

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n?/g, "\n");

const tracked = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter(Boolean)
  .filter((p) => fs.existsSync(path.join(ROOT, p)));

// Hand-written agent docs. Generated maps are excluded: they are rebuilt from
// the code, so they cannot go stale this way.
const DOCS = tracked.filter(
  (p) =>
    /(^|\/)CLAUDE\.md$/.test(p) ||
    /^docs\/agents\/[^/]+\.md$/.test(p) ||
    /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(p)
);

// Names in the code: every identifier-like word in a source file, plus every
// file and folder name.
const SOURCE = /\.(ts|tsx|js|mjs|cjs|json|yml|yaml)$/;
const WORD = /[A-Za-z_$][\w$]*/g;
const names = new Set();
const paths = new Set();
for (const p of tracked) {
  const parts = p.split("/");
  for (let i = 1; i <= parts.length; i++) paths.add(parts.slice(0, i).join("/"));
  for (const part of parts) {
    names.add(part);
    names.add(part.replace(/\.[^.]+$/, ""));
  }
  if (!SOURCE.test(p) || /(^|\/)(node_modules|dist)\//.test(p) || p === "package-lock.json") continue;
  for (const w of read(p).match(WORD) ?? []) names.add(w);
}
const basenames = new Set(tracked.map((p) => path.posix.basename(p)));

const FENCE = /^```[\s\S]*?^```/gm;
const TICK = /`([^`\n]+)`/g;
const FILE_EXT = /\.(ts|tsx|js|mjs|cjs|json|md|yml|yaml|toml)$/;

function missingIn(doc) {
  const text = read(doc).replace(FENCE, "");
  const missing = [];
  for (const m of text.matchAll(TICK)) {
    let token = m[1].trim();
    if (text.slice(Math.max(0, m.index - 2), m.index) === "~~") continue; // gone on purpose
    // Commands, placeholders, patterns, storage keys and prose are not names.
    if (!/^[\x20-\x7e]+$/.test(token) || /\.\.\.|…/.test(token)) continue;
    if (/\s|[<>*|{}="'?]|^[-+\\#@$]/.test(token)) continue;
    if (/^\.\w+$/.test(token)) continue; // a bare extension: `.md`
    if (/(^|\/)_/.test(token)) continue; // a suffix list: `_one/_few`
    token = token.replace(/\([^)]*\)$/, "").replace(/:\d+(-\d+)?$/, "");
    // A path: a file extension, or slashes between plain segments
    // (`tokens.pad/gap` is a property list, not a path).
    const looksLikePath = FILE_EXT.test(token) || (token.includes("/") && !/^[^/]+\.[^/]*\//.test(token.replace(/^\./, "")));
    if (looksLikePath) {
      const p = token.replace(/^\.\//, "").replace(/\/$/, "");
      if (/^https?:/.test(p) || p.startsWith("~") || p.startsWith("../")) continue;
      // A path from the repo root, or a bare file / folder named anywhere.
      const found =
        paths.has(p) ||
        fs.existsSync(path.join(ROOT, p)) || // ignored but present: certs/, coverage/
        (!p.includes("/") && basenames.has(p)) ||
        tracked.some((t) => t.endsWith("/" + p) || t.includes("/" + p + "/"));
      if (!found) missing.push(token);
      continue;
    }
    for (const w of token.match(WORD) ?? []) {
      // Only camelCase / PascalCase words are code names.
      // A trailing capital X is a placeholder (`setShowX`).
      if (/[A-Z]/.test(w) && /[a-z]/.test(w) && !/[a-z]X$/.test(w) && !names.has(w)) {
        missing.push(token);
        break;
      }
    }
  }
  return [...new Set(missing)];
}

const problems = [];
for (const doc of DOCS) {
  for (const token of missingIn(doc)) {
    problems.push(`${doc}: \`${token}\` names nothing in the repo; fix the name, strike it through (~~\`name\`~~) if it is gone on purpose, or drop the backticks`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} stale name(s) in ${DOCS.length} agent docs.`);
  process.exit(1);
}
console.log(`Agent docs: every backticked name exists (${DOCS.length} docs).`);
