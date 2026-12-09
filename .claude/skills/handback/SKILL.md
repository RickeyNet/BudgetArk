---
name: handback
description: Use when BudgetArk work is finished and about to be handed back to the user - before saying a change is done, fixed or ready, before staging files, or before writing a suggested commit message.
---

# Hand back

The user drives git. Work is handed back **staged, verified and described**,
never committed. Do every step below in order, then write the message in the
shape given at the end.

## Steps

1. **Index.** If you added, removed or renamed a file, or changed a file's
   `BudgetArk - <Name>` header or its exports: `npm run index:agents`.
2. **Gate.** `npm run verify` (typecheck, lint, test, index check). Keep the
   real numbers: suites passed, tests passed, lint errors and warnings. If it
   fails, fix it or report the failure verbatim. A lint warning is acceptable
   only if it predates your change; name it.
3. **Release notes.** User-visible change (feature, fix, behavior or copy)? Run
   the `release-note` skill. Otherwise record the skip and its reason
   (refactor, tests, CI, docs, tooling).
4. **UI.** Did you touch anything that renders (`screens/`, `components/`,
   `navigation/`, styles, theme, strings)? Tests here are pure Node and can't
   render it. Record what the user should check on the next dev build or EAS
   build, by screen and action. Added or reworded UI text? Run
   `node .claude/skills/ui-string/check-strings.mjs`: zero `MISS`, and each
   `--` row fixed or named in the hand-back.
   Changed `src/types/`, `src/storage/`, `recordValidators.ts` or a crypto
   file? Run `node .claude/skills/storage-migration/check-migration.mjs`:
   zero `MISS`, and each `--` row handled or named. It flags a change that
   is a migration without looking like one.
   Changed `src/notifications/` or a reminder planner? Run
   `node .claude/skills/notification-type/check-notifications.mjs <module>`:
   zero `MISS` for that module, and quote its lock-screen copy.
5. **Stage.** `git add <explicit paths>`, never `git add .`. Leave out
   `.claude/settings.local.json`, `.env*`, the certs and coverage folders, and
   anything that isn't part of this change. Then `git status --short` and
   check that every staged file belongs to the change and nothing of yours is
   left unstaged.
6. **Never** `git commit`, push, amend, rebase, or create or switch a branch.

## The message

Write it in this order:

1. **Outcome**: what changed for the user or the codebase, in a few lines.
2. **Verification**: the `verify` numbers from step 2, and any pre-existing
   warning, named.
3. **Not verified / skipped**: the UI checks from step 4, the release-note
   decision from step 3, any `--` judgment rows a checker reported.
4. **Found, not fixed**: problems you saw outside the task, each with
   `file:line`, so the user can decide. Add a **rule gap** line when the
   user corrected you on something a rule could have caught (the same
   correction twice, or a mistake a doc invited): name where the fix
   belongs - a lint rule in `eslint-rules/budgetark.js`, a test, a folder's
   `CLAUDE.md`, a recipe or a skill - so the source improves, not just this
   change.
5. **Next**: lettered next steps per the `proactive-next-steps` skill,
   item A always `commit staging`.
6. **Suggested commit message** in a code block: Conventional Commits
   (`feat(scope):`, `fix(scope):`, `chore:`), a subject under 72
   characters, and a body that says *why*, as recent `git log` entries do.
