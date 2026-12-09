/**
 * BudgetArk - GitHub Release Notes tests
 *
 * Pins the GitHub release body built from the in-app notes: the right
 * version or nothing, the original commit list kept across re-runs, and
 * the in-app highlights never dropped to fit GitHub's size limit.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { RELEASE_NOTES, type ReleaseNote } from "../../data/releaseNotes";
import { summarizeHighlight } from "../updateReleaseNotes";
import {
  CHANGELOG_END,
  CHANGELOG_START,
  GITHUB_RELEASE_BODY_MAX,
  extractMarkdownSection,
  extractOriginalChangelog,
  findReleaseNote,
  releaseTitle,
  renderGitHubReleaseBody,
  splitHighlight,
  versionFromTag,
} from "../githubReleaseNotes";

const note: ReleaseNote = {
  version: "2.1.0",
  title: "Brighter Days",
  releasedAt: "2027-01-10",
  highlights: [
    "Budgets roll over. Leftover money now carries into next month.",
    "A single sentence with no full stop",
  ],
};

const releasePleaseBody = [
  "## [2.1.0](https://github.com/o/r/compare/v2.0.0...v2.1.0) (2027-01-10)",
  "",
  "### Features",
  "",
  "* **budget:** roll over leftover money ([abc1234](https://github.com/o/r/commit/abc1234))",
].join("\n");

describe("versionFromTag", () => {
  it("accepts vX.Y.Z and X.Y.Z", () => {
    expect(versionFromTag("v1.12.0")).toBe("1.12.0");
    expect(versionFromTag("1.12.0")).toBe("1.12.0");
  });

  it("rejects anything else", () => {
    for (const bad of ["", "v1.12", "v1.12.0-beta.1", "release-1.12.0", "v1.12.0; rm -rf /"]) {
      expect(versionFromTag(bad)).toBeNull();
    }
  });
});

describe("findReleaseNote", () => {
  it("matches the exact version only", () => {
    expect(findReleaseNote([note], "2.1.0")).toBe(note);
    expect(findReleaseNote([note], "2.1.1")).toBeNull();
    expect(findReleaseNote([note], "2.1")).toBeNull();
  });
});

describe("splitHighlight", () => {
  it("bolds the first sentence and keeps the rest", () => {
    expect(splitHighlight(note.highlights[0])).toEqual({
      lead: "Budgets roll over.",
      rest: "Leftover money now carries into next month.",
    });
  });

  it("uses the whole text when there is one sentence", () => {
    expect(splitHighlight(note.highlights[1])).toEqual({ lead: note.highlights[1], rest: "" });
  });

  it("cuts where the Update Ready dialog does, for every real highlight", () => {
    for (const n of RELEASE_NOTES) {
      for (const h of n.highlights) {
        const summary = summarizeHighlight(h);
        if (!summary.endsWith("…")) expect(splitHighlight(h).lead).toBe(summary);
      }
    }
  });
});

describe("extractMarkdownSection", () => {
  const md = [
    "# BudgetArk Release Notes",
    "",
    "## v2.1.0 - Brighter Days (coming soon)",
    "",
    "- **Rollover.** Technical detail.",
    "",
    "## v2.0.10 - Old",
    "",
    "- older",
  ].join("\n");

  it("returns the section body without its heading", () => {
    expect(extractMarkdownSection(md, "2.1.0")).toBe("- **Rollover.** Technical detail.");
  });

  it("does not match a version that only shares a prefix", () => {
    expect(extractMarkdownSection(md, "2.0.1")).toBeNull();
    expect(extractMarkdownSection(md, "2.0.10")).toBe("- older");
  });

  it("treats regex metacharacters in the version literally", () => {
    expect(extractMarkdownSection(md, "2.1.0+")).toBeNull();
    expect(extractMarkdownSection(md, "2.1.0|v2.0.10")).toBeNull();
    expect(extractMarkdownSection(md, "2\\.1\\.0")).toBeNull();
    expect(extractMarkdownSection(md, "2.1.0)")).toBeNull();
  });

  it("finds the section for every in-app entry in the real RELEASE_NOTES.md", () => {
    const real = readFileSync(resolve(__dirname, "../../../RELEASE_NOTES.md"), "utf8");
    expect(extractMarkdownSection(real, RELEASE_NOTES[0].version)).not.toBeNull();
  });
});

describe("renderGitHubReleaseBody", () => {
  const render = (over: Partial<Parameters<typeof renderGitHubReleaseBody>[0]> = {}) =>
    renderGitHubReleaseBody({
      note,
      technical: "- **Rollover.** Technical detail.",
      existingBody: releasePleaseBody,
      ...over,
    });

  it("leads with the title and every in-app highlight", () => {
    const body = render();
    expect(body.startsWith("## Brighter Days\n")).toBe(true);
    expect(body).toContain("- **Budgets roll over.** Leftover money now carries into next month.");
    expect(body).toContain("- **A single sentence with no full stop**");
    expect(body.indexOf("### What's new")).toBeLessThan(body.indexOf("### Download"));
  });

  it("names every download for this version, as electron-builder names them", () => {
    const body = render();
    for (const file of [
      "BudgetArk-2.1.0-Windows-x64-Setup.exe",
      "BudgetArk-2.1.0-Linux-Ubuntu-Debian-x64.deb",
      "BudgetArk-2.1.0-Linux-Arch-x64.pacman",
      "BudgetArk-2.1.0-Linux-AnyDistro-x64.AppImage",
    ]) {
      expect(body).toContain(`\`${file}\``);
    }
    expect(body).not.toContain("<version>");
  });

  it("keeps the technical notes and the commit list collapsed", () => {
    const body = render();
    expect(body).toContain("<summary>Technical notes</summary>\n\n- **Rollover.** Technical detail.");
    expect(body).toContain(`${CHANGELOG_START}\n${releasePleaseBody}\n${CHANGELOG_END}`);
  });

  it("is stable when run again on its own output", () => {
    const once = render();
    expect(render({ existingBody: once })).toBe(once);
    expect(extractOriginalChangelog(once)).toBe(releasePleaseBody);
  });

  it("leaves out empty sections", () => {
    const body = render({ technical: null, existingBody: "  " });
    expect(body).not.toContain("<details>");
  });

  it("drops the long extras, never the highlights, to fit GitHub's limit", () => {
    const huge = "x".repeat(GITHUB_RELEASE_BODY_MAX);
    const body = render({ technical: huge });
    expect(body.length).toBeLessThanOrEqual(GITHUB_RELEASE_BODY_MAX);
    expect(body).not.toContain("Technical notes");
    expect(body).toContain("Commits in this release");
    expect(body).toContain("Budgets roll over.");

    const bare = render({ technical: huge, existingBody: huge });
    expect(bare).not.toContain("<details>");
    expect(bare).toContain("Budgets roll over.");
  });
});

describe("releaseTitle", () => {
  it("matches the app's version row", () => {
    expect(releaseTitle(note)).toBe("v2.1.0 - Brighter Days");
  });
});
