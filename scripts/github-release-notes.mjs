#!/usr/bin/env node
/**
 * BudgetArk - GitHub release notes
 *
 * Writes the body of a GitHub Release from the in-app notes, so the release
 * page describes each feature the way the app does instead of listing
 * truncated commit subjects. Run by .github/workflows/release-notes.yml right
 * after Release Please creates a release; the formatting lives (and is
 * tested) in src/utils/githubReleaseNotes.ts.
 *
 * Usage:
 *   node scripts/github-release-notes.mjs <tag> <existing-body-file> <out-body-file> <out-title-file>
 *
 * Fails (exit 1) when the tag's version has no entry in
 * src/data/releaseNotes.ts: a release without written notes should be
 * noticed, not published with someone else's.
 *
 * Needs Node 22.18+ (imports the .ts sources with built-in type stripping).
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const load = (rel) => import(pathToFileURL(resolve(root, rel)).href);

const [tag, existingBodyFile, outBodyFile, outTitleFile] = process.argv.slice(2);
if (!tag || !existingBodyFile || !outBodyFile || !outTitleFile) {
  console.error(
    "Usage: node scripts/github-release-notes.mjs <tag> <existing-body-file> <out-body-file> <out-title-file>",
  );
  process.exit(1);
}

const { RELEASE_NOTES } = await load("src/data/releaseNotes.ts");
const {
  versionFromTag,
  findReleaseNote,
  extractMarkdownSection,
  renderGitHubReleaseBody,
  releaseTitle,
} = await load("src/utils/githubReleaseNotes.ts");

const version = versionFromTag(tag);
if (!version) {
  console.error(`Not a vX.Y.Z tag: ${tag}`);
  process.exit(1);
}

const note = findReleaseNote(RELEASE_NOTES, version);
if (!note) {
  console.error(
    `No entry for ${version} in src/data/releaseNotes.ts - add the release notes (and RELEASE_NOTES.md) for this version.`,
  );
  process.exit(1);
}

const technical = extractMarkdownSection(readFileSync(resolve(root, "RELEASE_NOTES.md"), "utf8"), version);
const existingBody = readFileSync(existingBodyFile, "utf8");

writeFileSync(outBodyFile, renderGitHubReleaseBody({ note, technical, existingBody }));
writeFileSync(outTitleFile, releaseTitle(note));
console.log(`Release notes for ${version}: ${note.highlights.length} highlights${technical ? ", technical notes" : ""}.`);
