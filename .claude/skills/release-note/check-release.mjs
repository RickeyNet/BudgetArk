#!/usr/bin/env node
/**
 * BudgetArk - Release-note state checker
 *
 * Release notes live in two files plus app.json, and the right move
 * (amend the top entry vs. open a new version) depends on whether the top
 * version is already tagged. This reports all of it in one call so the
 * decision is made from facts, not from a guess about what shipped. It also
 * checks the top in-app entry while it is unreleased: short lines, and the
 * person who reported the issue thanked first.
 *
 * Usage: node .claude/skills/release-note/check-release.mjs
 * Exit 1 if the version strings disagree or an in-app line is a MISS.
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

// --- in-app lines (unreleased entry only: shipped notes stay as they are) -----
const MAX_LINE = 110;
// The update dialog cuts a first sentence here (summarizeHighlight).
const MAX_HEADLINE = 100;
const misses = [];
if (!tagged) {
  const listAt = firstEntry.search(/highlights:\s*\[/);
  const lines = [...firstEntry.slice(listAt).matchAll(/"(?:[^"\\]|\\.)*"/g)].map((m) => JSON.parse(m[0]));
  if (listAt < 0 || lines.length === 0) misses.push("no highlights could be read from the top entry");
  lines.forEach((line, i) => {
    const headline = line.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? line;
    if (line.length > MAX_LINE) misses.push(`line ${i + 1} is ${line.length} characters (max ${MAX_LINE}): "${line.slice(0, 60)}..."`);
    else if (headline.length > MAX_HEADLINE) misses.push(`line ${i + 1}: first sentence is ${headline.length} characters (max ${MAX_HEADLINE})`);
    if (i > 0 && /^thank(s| you)\b/i.test(line)) misses.push(`line ${i + 1} thanks the reporter; move it to line 1`);
  });
  const mdAt = mdHeading?.index ?? 0;
  const mdNext = md.indexOf("\n## v", mdAt + 1);
  const mdEntry = md.slice(mdAt, mdNext < 0 ? undefined : mdNext);
  const reporters = new Set([...mdEntry.matchAll(/reported by @?([\w-]+)/gi)].map((m) => m[1]));
  const mdIntro = mdEntry.split("\n- ")[0];
  for (const name of reporters) {
    if (!lines[0]?.includes(name)) misses.push(`${name} reported an issue but is not thanked in line 1`);
    if (!mdIntro.includes(name)) misses.push(`${name} is not thanked above the bullets in RELEASE_NOTES.md`);
  }
  console.log(`\nIn-app lines (${lines.length}): ${misses.length} MISS`);
  for (const miss of misses) console.log(`  MISS  ${miss}`);
}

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

process.exit(mismatch || misses.length ? 1 : 0);
