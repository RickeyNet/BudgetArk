---
name: commit-staging
description: Use when the user says "commit staging", or says "next" while a commit-staging run is in progress, or asks to split a large pile of uncommitted BudgetArk work into separate commits one batch at a time. Also when a .git/commit-staging/plan.md exists and the user asks what is left to commit.
---

# Commit staging

The user commits; you split. You stage **one batch** of related work, check
that it builds on its own, and hand over a commit message. The user commits
it and says "next"; you stage the next batch. You never run `git commit`.

Two tools, both from the repo root:

```bash
node .claude/skills/commit-staging/pile.mjs          # what is uncommitted, flags, index state, saved plan
node .claude/skills/commit-staging/check-batch.mjs   # does the staged batch build on HEAD alone?
```

`check-batch.mjs` builds HEAD + the batch in a throwaway detached worktree
(no branch) and runs typecheck, lint and the related Jest suites there,
rebuilds `docs/agents/map` for that tree, and checks that the agent docs name
only what the tree has; about 90 seconds. `--paths a b` / `--patch x.patch`
test a candidate in a temporary index without touching the real one (the
map line then only says whether the map changes). `--map`, on the staged
batch, stages the rebuilt map with it. `npm run verify` in the working tree
can't do this: it sees every batch at once.

## "commit staging": plan, then batch 1

1. Run `pile.mjs`. If the index is not empty, stop and ask whether that is
   batch 1 or should be unstaged.
2. Read every diff (`git diff -- <path>`; new files whole). Group by the
   change a line belongs to, not by folder (`pile.mjs` marks pure-comment
   diffs; an `eslint-disable` or `@ts-` comment is code and goes with the
   rule or type it names): a fix travels with its test, its
   strings in all six locales and its release-note bullet. A file with
   several hunks can belong to several batches.
3. Order: a batch that others build on goes first; so does one that
   committed docs or code already name. Independent fixes before features.
   `docs/agents/map` is never a batch of its own: each batch gets the map for
   its own tree via `--map`. Agent tooling in the pile (`.claude/skills/`,
   `docs/agents/` pages, `CLAUDE.md`) is a batch like any other
   (`chore(agents):` / `docs(agents):`).
4. Write the plan to .git/commit-staging/plan.md (format below; it lives
   in `.git`, so it is never committed and survives a new session). Show it
   as a short numbered list, one line per batch.
5. Stage batch 1 (Staging, below), run `check-batch.mjs --map`, and hand it
   over (Hand-over, below).

## "next"

1. Run `pile.mjs`. The index must be empty and the last commit must be the
   batch you handed over: compare `git show --stat HEAD` with the batch's
   files (the user may have reworded the subject; that is fine).
   - Index not empty: the batch isn't committed yet. Say so; don't stage on
     top of it.
   - HEAD has other files: ask what happened before going on.
2. Mark the batch `[x]` with its hash in the plan. If the pile changed since
   the plan was written (paths added or gone), re-plan the remaining batches
   and say what changed.
3. Stage the next batch, check it, hand it over.
4. After the last batch is committed: `pile.mjs` shows nothing left, run
   `npm run verify` once, delete the .git/commit-staging folder, and say so.

## Staging

- Whole files: `git add -- <explicit paths>`. Never `git add .` or `-A`.
- Part of a file: `git diff -- <file> > <scratchpad>/<name>.patch`, delete
  the hunks that belong to other batches, then
  `git apply --cached --recount --check <patch>` and the same without
  `--check`. A hunk mixing two batches: in the patch, delete the other
  batch's `+` lines and turn its `-` lines into context (leading space);
  `--recount` fixes the `@@` counts. `git add -p` is interactive and does not
  work here.
- Release notes: a user-visible batch carries its own release-note change in
  BOTH `src/data/releaseNotes.ts` and `RELEASE_NOTES.md`: a new bullet, or
  its edit to an existing one. Split them with the patch method. A batch
  nobody can see (tests, lint, tooling, docs) has none; say "no release
  note: <reason>" in the hand-over.
- Never stage a `NEVER-STAGE` row (`pile.mjs` flags them). Never run
  `git commit`, `stash`, `reset`, `checkout --`, `clean`, or touch branches.
  `git restore --staged <path>` (index only) is the way to take something
  back out of the batch.
- Try a candidate before staging it when the split is unsure:
  `check-batch.mjs --paths <files> --patch <patch>`.

## When the check fails

- A failure that HEAD already has (the same error without the batch) is
  not this batch's: name the batch that fixes it and hand over, or plan
  that batch first.
- Typecheck, lint or a test fails: the batch is missing a piece (an import,
  a string, a guarded console call) or needs a batch that comes later. Move
  the piece in or reorder, re-check. Don't hand over a red batch to keep the
  plan as it was.
- Only "agent docs name only what this batch's tree has" fails, because a
  doc names a file from a later batch: allowed when that later batch is
  named. Say "doc check red until batch N" in the hand-over. A name that no
  batch will ever add is a doc bug: fix it in its own batch first.
- "the staged map isn't this batch's map": run again with `--map`.

## Hand-over

```
Batch N of M: <name>
<git diff --cached --stat>
check-batch: typecheck ok, lint ok, tests ok (<suites line>), map staged, docs ok | red until batch N
Release note: <the bullet> | none: <reason>
**Next:** say "next" for batch N+1, <name>
```

then the commit message in a code block: Conventional Commits
(`fix(scope):`, `feat(scope):`, `test:`, `build:`, `docs:`), a subject
under 72 characters, a body that says **why** (what was broken or missing
for the user, or what the change protects), and the `Co-Authored-By`
trailer Claude Code gives for the model running this session. If the subject
needs "and", it is probably two batches.

## Plan file

```markdown
# commit-staging plan (base 8fc4c92, 2026-12-07)
- [x] 1. build(lint): enforce CLAUDE.md rules in ESLint (a1b2c3d)
- [staged] 2. fix(reset): Reset All Data clears every key
  files: src/storage/debtStorage.ts, ..., src/screens/ProfileScreen.tsx (hunks 1-2)
- [ ] 3. fix(sync): turn off NetInfo's Google reachability ping
  files: ...
```
