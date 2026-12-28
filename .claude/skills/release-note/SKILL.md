---
name: release-note
description: Use when a change is user-visible (a feature, a fix, a behavior or copy change) and its release note has to be written or amended, or when bumping the app version, deciding whether a change needs app.json runtimeVersion bumped, or checking that src/data/releaseNotes.ts, RELEASE_NOTES.md and app.json agree.
---

# Release note

Notes live in **two** files that must move together, with the version in
step across four places. `releaseNotes.test.ts` pins `releaseNotes.ts` to
`app.json`; nothing pins the `.md` file, so drift there is silent.

## 1. Read the state

```bash
node .claude/skills/release-note/check-release.mjs
```

It prints every version string, whether the top version is tagged, a
verdict, and the native-relevant files changed since the last tag. Act on the
verdict:

| verdict | do |
| --- | --- |
| `AMEND` (top version untagged) | Add to the top entry in both files. If the change continues an existing bullet, work it into that bullet instead of adding one; in the app, reword the line, never lengthen it past the limit. Don't open a new version. |
| `ASK THE USER` (tagged) | Stop and ask which version the change belongs to. Then prepend a new entry to both files and set the version in `app.json` `expo.version` and `desktop/package.json`. |
| `FIX FIRST` (mismatch) | Report which strings disagree; bring them in step only once the user confirms which version is right. |
| `ALSO: tagged but still "coming soon"` | Tell the user. Finalizing a shipped release's date is their call. |

## 2. Write both entries

**`src/data/releaseNotes.ts`**: plain language, for users.

- **Short lines (user rule).** One short sentence per highlight, two at most,
  110 characters in all. Say what changed for the user; how it works and edge
  cases belong in `RELEASE_NOTES.md`. Merge related changes into one line.
- **Reporter first (user rule).** If someone outside reported the issue, line
  1 is `Thank you to <name> on GitHub for reporting <what>.`
- The **first sentence is the headline**: the OTA update dialog shows only
  that, cut at 100 characters (`summarizeHighlight`), so it must stand alone.
- Lead new features with `New: `. No file names, no jargon.

**`RELEASE_NOTES.md`**: technical, for the store listing and maintainers.
One bullet, starting with a **bold lead**, then what changed with file and
function names, and anything the user asked for marked `(user request)`.
A reported bug is marked `reported by <name> in #<issue>`, and the same
thank-you line stands above the bullets.

## 3. Runtime version and spotlight

- If the checker lists native-relevant changes, decide whether any of them
  adds or upgrades a native module or config plugin. If one does, bump
  `app.json` `runtimeVersion` (store build required) and tell the user. JS-only
  dependency or script changes don't need a bump.
- A marquee feature also gets a `FEATURE_SPOTLIGHTS` entry in
  `src/data/featureSpotlights.ts`; set `requiresRuntimeVersion` if it needs
  the store build.

## 4. Confirm

```bash
npm run test:related -- src/data/releaseNotes.ts
node scripts/eas-update-message.mjs   # must print one JSON line
node .claude/skills/release-note/check-release.mjs
```

Zero `MISS`: the checker reports long lines and a reporter who isn't thanked
first, for an unreleased top entry only.

The hand-back names the version you wrote into and quotes the new headline.
