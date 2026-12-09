/**
 * BudgetArk - GitHub Release Notes
 *
 * Builds the body of a GitHub Release from the same notes the app shows.
 * Release Please writes a list of commit subjects, cut off mid-sentence and
 * meaningless to someone downloading the desktop app. CI replaces it with the
 * in-app highlights for the tagged version (src/data/releaseNotes.ts), a
 * guide to which download to pick, and - collapsed - the technical notes from
 * RELEASE_NOTES.md and the original commit list.
 *
 * Pure and dependency-free: scripts/github-release-notes.mjs imports this
 * file directly with Node's type stripping, so it must only use erasable
 * TypeScript (types and annotations; no enums or namespaces) and import
 * nothing but types.
 */
import type { ReleaseNote } from "../data/releaseNotes";

/**
 * Marks the Release Please changelog kept inside the body, so running the
 * rewrite again (a re-run, or a back-fill) keeps the original commit list
 * instead of nesting the previous rewrite inside itself.
 */
export const CHANGELOG_START = "<!-- release-please-changelog:start -->";
export const CHANGELOG_END = "<!-- release-please-changelog:end -->";

/** GitHub rejects a release body over 125,000 characters. */
export const GITHUB_RELEASE_BODY_MAX = 125_000;

/** `v1.2.3` or `1.2.3` -> `1.2.3`; anything else -> null (fail closed). */
export function versionFromTag(tag: string): string | null {
  const m = /^v?(\d+\.\d+\.\d+)$/.exec(tag.trim());
  return m ? m[1] : null;
}

/**
 * The in-app entry for a version, or null. Exact match only: a release
 * whose notes were never written must fail the job, not borrow another
 * version's.
 */
export function findReleaseNote(
  notes: readonly ReleaseNote[],
  version: string,
): ReleaseNote | null {
  return notes.find((n) => n.version === version) ?? null;
}

/**
 * Split a highlight into a bold lead and the rest, the way the Update Ready
 * dialog cuts to the first sentence (mirror of the sentence rule in
 * summarizeHighlight, utils/updateReleaseNotes.ts). No length cap here:
 * GitHub shows the full sentence.
 */
export function splitHighlight(highlight: string): { lead: string; rest: string } {
  const text = highlight.trim().replace(/\s+/g, " ");
  const lead = text.match(/^.*?[.!?](?=\s+[A-Z0-9'"(]|$)/)?.[0] ?? text;
  return { lead, rest: text.slice(lead.length).trim() };
}

/**
 * The body of `## v<version> ...` in RELEASE_NOTES.md, without its heading,
 * up to the next `## ` heading. Null when the version has no section.
 */
export function extractMarkdownSection(markdown: string, version: string): string | null {
  const lines = markdown.split(/\r?\n/);
  // Every regex metacharacter, not just ".", so any version string matches literally.
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const heading = new RegExp(`^## v${escaped}(\\s|$)`);
  const start = lines.findIndex((l) => heading.test(l));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## ")) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join("\n").trim();
  return body.length > 0 ? body : null;
}

/**
 * The Release Please changelog inside an existing release body: what sits
 * between the markers when the body was already rewritten, otherwise the
 * whole body (a fresh Release Please release).
 */
export function extractOriginalChangelog(body: string): string {
  const start = body.indexOf(CHANGELOG_START);
  const end = body.indexOf(CHANGELOG_END);
  if (start >= 0 && end > start) {
    return body.slice(start + CHANGELOG_START.length, end).trim();
  }
  return body.trim();
}

/** The release title: `v1.12.0 - Enhanced Awareness`. */
export function releaseTitle(note: ReleaseNote): string {
  return `v${note.version} - ${note.title}`;
}

function details(summary: string, body: string): string {
  // Blank lines around the body so GitHub renders the markdown inside.
  return `<details>\n<summary>${summary}</summary>\n\n${body}\n\n</details>`;
}

const DOWNLOADS = [
  "### Download",
  "",
  "Pick the file for your computer from **Assets** below:",
  "",
  "| Computer | File |",
  "| --- | --- |",
  "| Windows 10 / 11 | `BudgetArk-<version>-Windows-x64-Setup.exe` |",
  "| Ubuntu, Debian, Mint, Pop!_OS | `BudgetArk-<version>-Linux-Ubuntu-Debian-x64.deb` |",
  "| Arch, Manjaro, EndeavourOS | `BudgetArk-<version>-Linux-Arch-x64.pacman` |",
  "| Any other Linux | `BudgetArk-<version>-Linux-AnyDistro-x64.AppImage` (make it executable, then run it) |",
  "",
  "The installers are not code-signed yet, so Windows SmartScreen warns the first time: choose **More info**, then **Run anyway**. Each platform has a `SHA256SUMS` file to check your download against.",
  "",
  "Phone versions update through the App Store and Google Play.",
].join("\n");

export type GitHubReleaseInput = {
  note: ReleaseNote;
  /** The RELEASE_NOTES.md section for the version, if any. */
  technical: string | null;
  /** The body the release has now (Release Please's, or a previous rewrite). */
  existingBody: string;
};

/**
 * The full release body. Sections are dropped, longest first, if the body
 * would pass GitHub's size limit: the in-app highlights always stay.
 */
export function renderGitHubReleaseBody({
  note,
  technical,
  existingBody,
}: GitHubReleaseInput): string {
  const highlights = note.highlights
    .map(splitHighlight)
    .map(({ lead, rest }) => (rest ? `- **${lead}** ${rest}` : `- **${lead}**`))
    .join("\n");

  const head = [
    `## ${note.title}`,
    "",
    `Released ${note.releasedAt}. These are the same notes the app shows: tap the version under **Profile → About**.`,
    "",
    "### What's new",
    "",
    highlights,
    "",
    DOWNLOADS.replaceAll("<version>", note.version),
  ].join("\n");

  const changelog = extractOriginalChangelog(existingBody);
  const commits = changelog
    ? details("Commits in this release", `${CHANGELOG_START}\n${changelog}\n${CHANGELOG_END}`)
    : null;
  const tech = technical ? details("Technical notes", technical) : null;

  const candidates: (string | null)[][] = [
    [tech, commits],
    [commits],
    [tech],
    [],
  ];
  for (const extras of candidates) {
    const parts = [head, ...extras.filter((p): p is string => p !== null)];
    const body = parts.join("\n\n") + "\n";
    if (body.length <= GITHUB_RELEASE_BODY_MAX) return body;
  }
  return head + "\n";
}
