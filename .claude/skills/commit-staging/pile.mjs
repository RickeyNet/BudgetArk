#!/usr/bin/env node
/**
 * BudgetArk - Commit-staging inventory
 *
 * Lists everything not yet committed, one row per path, with what a batch
 * planner needs and git status doesn't show: lines changed, hunk count,
 * whether the diff only touches comments, and flags for files that need
 * care (never staged, generated, release notes, mixed). Also reports the
 * state a "next" step depends on: whether the index is empty, the last
 * commit's subject and the saved plan.
 *
 * Usage: node .claude/skills/commit-staging/pile.mjs
 * Read-only: runs only git status / diff / log.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });

const NEVER = [/^\.claude\/settings\.local\.json$/, /(^|\/)\.env/, /^certs\//, /^coverage\//, /(^|\/)CLAUDE\.local\.md$/];
const GENERATED = [/^docs\/agents\/map\//];
const RELEASE = [/^src\/data\/releaseNotes\.ts$/, /^RELEASE_NOTES\.md$/, /^app\.json$/, /^desktop\/package\.json$/];
const CODE = /\.(m?[jt]sx?|cjs)$/;

// --- the pile ------------------------------------------------------------------
const rows = [];
const entries = git("status", "--porcelain=v1", "-z", "--untracked-files=all").split("\0").filter(Boolean);
for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  const code = e.slice(0, 2);
  const path = e.slice(3);
  if (code[0] === "R" || code[0] === "C") i++; // the next entry is the old name
  rows.push({ code, path });
}

// Directive comments change what lint or tsc does, so they are code: an
// eslint-disable naming a rule from another batch breaks lint at that commit.
const isDirective = (l) => /eslint-(disable|enable)|@ts-(ignore|expect-error|nocheck)|prettier-ignore/.test(l);
const isCommentLine = (l) => !isDirective(l) && (/^\s*(\*|\/\*\*?|\*\/|\/\/)/.test(l) || /^\s*$/.test(l));
for (const r of rows) {
  if (r.code === "??") {
    const p = join(root, r.path);
    r.add = existsSync(p) ? readFileSync(p, "utf8").split("\n").length : 0;
    r.del = 0;
    r.hunks = 1;
    r.commentOnly = false;
    continue;
  }
  const num = git("diff", "--numstat", "HEAD", "--", r.path).trim().split(/\s+/);
  r.add = Number(num[0]) || 0;
  r.del = Number(num[1]) || 0;
  const d = git("diff", "-U0", "HEAD", "--", r.path);
  r.hunks = (d.match(/^@@/gm) || []).length;
  const changed = d.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l)).map((l) => l.slice(1));
  r.commentOnly = CODE.test(r.path) && changed.length > 0 && changed.every(isCommentLine);
}

const flag = (r) => {
  const f = [];
  if (NEVER.some((x) => x.test(r.path))) f.push("NEVER-STAGE");
  if (GENERATED.some((x) => x.test(r.path))) f.push("generated");
  if (RELEASE.some((x) => x.test(r.path))) f.push("release-note");
  if (r.commentOnly) f.push("comments-only");
  if (r.code[0] !== " " && r.code[0] !== "?") f.push("STAGED");
  if (r.hunks > 1 && !r.commentOnly) f.push(`${r.hunks} hunks`);
  return f.join(", ");
};

console.log(`Uncommitted paths: ${rows.length}\n`);
console.log("st  +add/-del  path  [flags]");
for (const r of rows.sort((a, b) => a.path.localeCompare(b.path))) {
  const f = flag(r);
  console.log(`${r.code}  +${r.add}/-${r.del}  ${r.path}${f ? `  [${f}]` : ""}`);
}

// --- state for "next" ------------------------------------------------------
const staged = git("diff", "--cached", "--name-only").trim().split("\n").filter(Boolean);
console.log(`\nIndex: ${staged.length ? `${staged.length} path(s) STAGED - a batch is waiting to be committed` : "empty"}`);
console.log(`Last commit: ${git("log", "-1", "--format=%h %s").trim()}`);
const gitDir = git("rev-parse", "--absolute-git-dir").trim();
const plan = join(gitDir, "commit-staging", "plan.md");
if (existsSync(plan)) {
  const text = readFileSync(plan, "utf8");
  const next = text.split("\n").find((l) => /^- \[ \]/.test(l));
  const last = text.split("\n").filter((l) => /^- \[(x|staged)\]/.test(l)).pop();
  console.log(`Plan: ${plan}`);
  if (last) console.log(`  last handed over: ${last}`);
  console.log(`  next batch: ${next ?? "(none left)"}`);
} else {
  console.log(`Plan: none (write it to ${plan})`);
}
console.log(
  "\nNEVER-STAGE paths stay out of every batch. 'generated' paths are rebuilt per batch by check-batch.mjs --map. " +
    "Files with several hunks may belong to more than one batch: read the diff."
);
