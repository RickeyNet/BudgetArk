#!/usr/bin/env node
/**
 * BudgetArk - Commit-staging batch check
 *
 * The working tree holds every batch at once, so `npm run verify` there
 * says nothing about whether ONE batch builds on its own. This builds the
 * commit a batch would make - HEAD plus the batch, nothing else - in a
 * throwaway detached worktree (no branch) and runs the gates there:
 * typecheck, lint, the Jest suites related to the batch, and the agent
 * index check. Your index and working tree are not touched unless you pass
 * --map.
 *
 * Which batch:
 *   (default)          what is staged in the real index now
 *   --paths a b ...    a candidate: HEAD + these paths as they are in the
 *                      working tree, built in a temporary index (the real
 *                      index is left alone)
 *   --patch file ...   a candidate: HEAD + these patches (hunks cut out of
 *                      `git diff`), also in a temporary index
 *   (--paths and --patch can be combined)
 *
 * Options:
 *   --map    the batch changes files the agent map is built from: rebuild
 *            the map in the worktree and STAGE that version of
 *            docs/agents/map in the real index (the working-tree map keeps
 *            the final state). Only with the default (real index) mode.
 *   --full   run the whole Jest suite instead of the related suites.
 *
 * Usage: node .claude/skills/commit-staging/check-batch.mjs [--paths ...] [--patch ...] [--map] [--full]
 * Exit 1 if any gate fails.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const git = (args, opts = {}) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 << 20, ...opts });

// --- arguments --------------------------------------------------------------
const argv = process.argv.slice(2);
const paths = [];
const patches = [];
let mode = null;
let map = false;
let full = false;
for (const a of argv) {
  if (a === "--paths" || a === "--patch") mode = a;
  else if (a === "--map") map = true;
  else if (a === "--full") full = true;
  else if (mode === "--paths") paths.push(a);
  else if (mode === "--patch") patches.push(resolve(a));
  else {
    console.error(`unexpected argument: ${a}`);
    process.exit(2);
  }
}
const candidate = paths.length > 0 || patches.length > 0;
if (map && candidate) {
  console.error("--map stages into the real index; stage the batch first, then run with --map alone.");
  process.exit(2);
}

// --- the batch as one binary patch against HEAD -----------------------------------
const work = mkdtempSync(join(tmpdir(), "budgetark-batch-"));
let batchPatch;
if (candidate) {
  const tmpIndex = join(work, "index");
  const env = { ...process.env, GIT_INDEX_FILE: tmpIndex };
  git(["read-tree", "HEAD"], { env });
  if (paths.length) git(["add", "--", ...paths], { env });
  for (const p of patches) git(["apply", "--cached", p], { env });
  batchPatch = git(["diff", "--cached", "--binary", "HEAD"], { env });
} else {
  batchPatch = git(["diff", "--cached", "--binary"]);
}
const files = [...batchPatch.matchAll(/^diff --git a\/(\S+) b\/(\S+)$/gm)].map((m) => m[2]);
if (!files.length) {
  console.error(candidate ? "the candidate batch changes nothing" : "nothing staged: stage a batch or pass --paths/--patch");
  rmSync(work, { recursive: true, force: true });
  process.exit(2);
}

// --- a throwaway worktree at HEAD + the batch ---------------------------------
const tree = join(work, "tree");
// Commands inside the worktree must use its own repo and index, never an
// inherited one.
const treeEnv = { ...process.env };
for (const k of ["GIT_INDEX_FILE", "GIT_DIR", "GIT_WORK_TREE"]) delete treeEnv[k];
const link = join(tree, "node_modules");
const results = [];
const run = (label, cmd, args) => {
  // shell is needed on Windows to run npx/npm (.cmd); quote what has spaces.
  const quoted = process.platform === "win32" ? args.map((a) => (/\s/.test(a) ? `"${a}"` : a)) : args;
  const r = spawnSync(cmd, quoted, { cwd: tree, env: treeEnv, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 256 << 20 });
  const ok = r.status === 0;
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n");
  results.push({ label, ok, tail: ok ? [] : out.slice(-25) });
  return { ok, out };
};

// An interrupted run must still drop the junction before anything else.
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    try {
      if (existsSync(link)) unlinkSync(link);
    } catch {
      /* reported by the cleanup message below on a normal exit */
    }
    process.exit(130);
  });
}

try {
  git(["worktree", "add", "--detach", "--quiet", tree, "HEAD"]);
  const patchFile = join(work, "batch.patch");
  writeFileSync(patchFile, batchPatch);
  // --index: new files in the batch are tracked there, as they will be in
  // the commit (the agent index check ignores untracked files).
  execFileSync("git", ["apply", "--index", "--whitespace=nowarn", patchFile], { cwd: tree, env: treeEnv });
  // Reuse the installed dependencies instead of reinstalling. This is a
  // junction to the REAL node_modules: it must be unlinked before anything
  // deletes the worktree, or the delete walks into it (see cleanup below).
  symlinkSync(join(root, "node_modules"), link, "junction");

  console.log(`Batch: ${files.length} file(s) on top of ${git(["log", "-1", "--format=%h %s"]).trim()}`);
  run("typecheck", "npx", ["tsc", "--noEmit"]);
  run("lint", "npx", ["eslint", ".", "--max-warnings", "1"]);
  const code = files.filter((f) => /\.(m?[jt]sx?)$/.test(f) && existsSync(join(tree, f)));
  const suites = (out) => out.find((l) => /^Test Suites:/.test(l))?.replace("Test Suites:", "").trim();
  if (full || code.length) {
    const label = full ? "tests (full)" : `tests related to ${code.length} file(s)`;
    const args = full ? ["jest", "--silent"] : ["jest", "--silent", "--passWithNoTests", "--findRelatedTests", ...code];
    const t = run(label, "npx", args);
    const n = suites(t.out);
    if (n) results[results.length - 1].label += ` - suites: ${n}`;
    else if (t.out.some((l) => /No tests found/.test(l))) results[results.length - 1].label += " - no suite covers these files";
  } else results.push({ label: "tests", ok: true, tail: ["(no code files in the batch)"] });

  // The agent map is generated: rebuild it for THIS batch's tree, so its
  // freshness is judged against what the commit will hold, not against the
  // working tree (which holds every batch).
  spawnSync("npm", ["run", "--silent", "index:agents"], { cwd: tree, env: treeEnv, shell: process.platform === "win32" });
  const drift = execFileSync("git", ["diff", "--name-only", "--", "docs/agents/map"], { cwd: tree, env: treeEnv, encoding: "utf8" }).trim();
  if (!drift) {
    results.push({ label: "agent map: the batch's map is already right", ok: true, tail: [] });
  } else if (map) {
    const mapPatch = execFileSync("git", ["diff", "--binary", "HEAD", "--", "docs/agents/map"], { cwd: tree, env: treeEnv, encoding: "utf8", maxBuffer: 64 << 20 });
    const mp = join(work, "map.patch");
    writeFileSync(mp, mapPatch);
    git(["restore", "--staged", "--", "docs/agents/map"]);
    if (mapPatch.trim()) git(["apply", "--cached", "--whitespace=nowarn", mp]);
    results.push({ label: "agent map: rebuilt for this batch and STAGED", ok: true, tail: [] });
  } else if (candidate) {
    results.push({ label: "agent map: changes with this batch (once staged, run with --map to stage it)", ok: true, tail: [] });
  } else {
    results.push({ label: "agent map: the staged map isn't this batch's map - run again with --map", ok: false, tail: drift.split(/\r?\n/).slice(0, 10) });
  }
  // From here on the checks see the rebuilt map, as the commit will.
  execFileSync("git", ["add", "--", "docs/agents/map"], { cwd: tree, env: treeEnv });
  run("agent docs name only what this batch's tree has", "node", ["scripts/check-agent-docs.mjs"]);
} finally {
  // Cleanup. NEVER delete the worktree while the node_modules junction is in
  // it: `git worktree remove --force` and recursive deletes follow the
  // junction and empty the real node_modules. Unlink the junction (removes
  // the link only), confirm it is gone and the real one is intact, and
  // only then delete. If that can't be confirmed, leave everything in place.
  let linkGone = !existsSync(link);
  if (!linkGone) {
    try {
      unlinkSync(link);
      linkGone = !existsSync(link);
    } catch {
      linkGone = false;
    }
  }
  if (linkGone && existsSync(join(root, "node_modules", "typescript", "package.json"))) {
    try {
      git(["worktree", "remove", "--force", tree]);
    } catch {
      /* removed below */
    }
    rmSync(work, { recursive: true, force: true });
    try {
      git(["worktree", "prune"]);
    } catch {
      /* nothing to prune */
    }
  } else {
    console.error(
      `
CLEANUP SKIPPED: could not confirm the node_modules link at ${link} is removed.
` +
        `Remove the link by hand (rmdir "${link}" - not rm -r), then: git worktree remove --force "${tree}"`
    );
  }
}

const exit = results.every((r) => r.ok) ? 0 : 1;
for (const r of results) {
  console.log(`  ${r.ok ? "ok  " : "FAIL"} ${r.label}`);
  for (const l of r.tail) console.log(`       ${l}`);
}
console.log(
  exit
    ? "\nThis batch does not build on its own. Move the missing piece into it, or reorder, then check again."
    : "\nThis batch builds on its own (HEAD + batch)."
);
process.exit(exit);
