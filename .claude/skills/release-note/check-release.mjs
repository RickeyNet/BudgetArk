#!/usr/bin/env node
/**
 * BudgetArk - Release-note state checker
 *
 * Release notes live in two files plus app.json, and the right move
 * (amend the top entry vs. open a new version) depends on whether the top
 * version is already tagged. This reports all of it in one call so the
 * decision is made from facts, not from a guess about what shipped.
 *
 * Usage: node .claude/skills/release-note/check-release.mjs
 * Exit 1 if the version strings disagree.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (rel) => readFileSync(join(root, rel), "utf8").replace(/\r\n?/g, "\n");
const git = (...args) => {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};

// --- versions --------------------------------------------------------------
const ts = read("src/data/releaseNotes.ts");
const arrayAt = ts.search(/export const RELEASE_NOTES\b/);
const firstEntry = ts.slice(arrayAt, ts.indexOf("\n  },", arrayAt));
const tsVersion = firstEntry.match(/version:\s*"([^"]+)"/)?.[1];
const tsTitle = firstEntry.match(/title:\s*"([^"]+)"/)?.[1];
const tsDate = firstEntry.match(/releasedAt:\s*"([^"]+)"/)?.[1];
const tsComingSoon = /COMING SOON/i.test(firstEntry);

const md = read("RELEASE_NOTES.md");
const mdHeading = md.match(/^## v(\S+)[^\n]*/m);
const mdVersion = mdHeading?.[1];
const mdComingSoon = /coming soon/i.test(mdHeading?.[0] ?? "");

const app = JSON.parse(read("app.json")).expo;
const desktopVersion = JSON.parse(read("desktop/package.json")).version;

const rows = [
  ["src/data/releaseNotes.ts (top entry)", tsVersion],
  ["RELEASE_NOTES.md (top heading)", mdVersion],
  ["app.json expo.version", app.version],
  ["desktop/package.json version", desktopVersion],
];
const mismatch = new Set(rows.map((r) => r[1])).size !== 1;

console.log("Versions");
for (const [where, v] of rows) console.log(`  ${(v ?? "MISSING").padEnd(10)} ${where}`);
console.log(`  ${String(app.runtimeVersion).padEnd(10)} app.json runtimeVersion (native compat; changes only with native code)`);
console.log(`\nTop entry: "${tsTitle}" released ${tsDate}${tsComingSoon ? ", marked COMING SOON" : ""}${mdComingSoon ? "; .md heading says (coming soon)" : ""}`);

// --- tagged? -----------------------------------------------------------------
const tag = `v${tsVersion}`;
const tagged = !!git("tag", "-l", tag);
const lastTag = git("describe", "--tags", "--abbrev=0");
console.log(`\nTag ${tag}: ${tagged ? "EXISTS" : "none"} (local tags; a deleted remote tag can linger - \`git ls-remote --tags origin ${tag}\` is authoritative)`);

let verdict;
if (mismatch) {
  verdict = "FIX FIRST: version strings disagree. Bring them in step before anything else.";
} else if (!tagged) {
  verdict = `AMEND: ${tsVersion} is unreleased. Add to / extend the top entry in BOTH files; do not open a new version.`;
} else {
  verdict =
    `ASK THE USER: ${tsVersion} is tagged (released). Ask which version this change belongs to ` +
    "before opening a new entry; then bump releaseNotes.ts, RELEASE_NOTES.md, app.json and desktop/package.json together.";
  if (tsComingSoon || mdComingSoon) {
    verdict += `\n  ALSO: ${tsVersion} is tagged but still marked "coming soon" - tell the user (release date/heading may need finalizing).`;
  }
}
console.log(`\nVerdict: ${verdict}`);

// --- native changes since the last release ----------------------------------
// Anything here may need a runtimeVersion bump (store build instead of OTA).
if (lastTag) {
  const nativePaths = ["android", "ios", "plugins", "targets", "package.json", "app.json"];
  const changed = (git("diff", "--name-only", lastTag, "--", ...nativePaths) ?? "")
    .split("\n")
    .filter(Boolean);
  const depLines = (git("diff", "-U0", lastTag, "--", "package.json") ?? "")
    .split("\n")
    .filter((l) => /^[+-]\s+"(@?[\w./-]+)":\s*"[~^]?\d/.test(l));
  const appJsonNative = (git("diff", "-U0", lastTag, "--", "app.json") ?? "")
    .split("\n")
    .filter((l) => /^[+-](?![+-])/.test(l) && !/"version"/.test(l));
  console.log(`\nNative-relevant changes since ${lastTag} (staged + unstaged + committed):`);
  if (changed.length === 0) console.log("  none - OTA-eligible as far as files go");
  for (const f of changed) {
    const note = f === "package.json" && depLines.length === 0 ? "  (no dependency lines changed: scripts/metadata only)" : "";
    console.log(`  ${f}${note}`);
  }
  for (const l of depLines) console.log(`    dep ${l.trim()}`);
  for (const l of appJsonNative.slice(0, 10)) console.log(`    app.json ${l.trim()}`);
  if (changed.length) {
    console.log(
      "  Decide: does any of this add/upgrade a native module or config plugin? Yes -> bump app.json runtimeVersion (store build). JS-only deps -> no bump."
    );
  }
}

process.exit(mismatch ? 1 : 0);
