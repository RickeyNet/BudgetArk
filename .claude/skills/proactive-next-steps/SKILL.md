---
name: proactive-next-steps
description: Use at the end of every BudgetArk task, as the last part of the handback message - a feature, fix, refactor, docs or agent-index pass, an audit or a question answered - to close with lettered next steps the user can accept by letter, item A always "commit staging".
---

# Proactive next steps

The user wants to prompt less. Each final report ends with the follow-up
work the task exposed, so the next turn can be "B" instead of a new brief.
Never start that work yourself unless it is part of the current task.

A `commit-staging` hand-over is the exception: it ends with its own `**Next`
line, which the user answers with "next", so it gets no lettered list.

Steps are lettered, never numbered, so they cannot clash with a numbered
list in the report.

## Find candidates (most need no extra tool calls)

Look back over what you just did and saw:

1. **Left undone:** a UI check that needs a dev or EAS build, a checker's
   `--` row, a test gap, a release note skipped for later.
2. **Same pattern elsewhere:** the same bug in a sibling screen or
   service, duplicated logic worth a shared helper, a rule worth a lint
   check in `eslint-rules/budgetark.js`.
3. **Docs and index drift:** a folder `CLAUDE.md`, recipe in
   `docs/agents/recipes.md`, skill or `docs/agents/map` entry the change
   makes wrong; a missing skill for a task you just did by hand.
4. **Natural next step:** the next `TODO.md` or `Potentialbugs.md` item
   in the same area, the desktop or widget side of a mobile change.
5. **Privacy risk you noticed:** data that could leave the device, a key
   in a backup. Rank these first.

Drop anything speculative, cosmetic or already in the decision maps.

## Write the section

Put it after **Found, not fixed** and before the suggested commit message:

```
**Next (say the letter):**
- **A.** commit staging - split the uncommitted work into commits (commit-staging skill)
- **B.** <verb-first action> - <why, one clause> (<size: small | worker>)
- **C.** ...
- **D.** ...
```

- Keep the bullet and bold letter: bare `A.` lines merge into one paragraph.
- Item A is always `commit staging` while the tree has uncommitted work.
  Saying "A" is the same as typing the trigger phrase.
- Items B-D: exactly 3 suggestions tied to the work just done (its area,
  files, skill), ranked by value; B is your recommendation. Fewer only
  when nothing real is left; never pad with generic ideas.
- Each is concrete enough to act on with no questions: files, skill, scope.

A Stop hook (`.claude/hooks/require-next-steps.js`) sends a turn that
changed files back when its report has no `**Next` section.

## When the user answers

"A" runs commit-staging. "B", "do C", "yes" (means B), "all" (B-D): treat
it as a full brief, start with no clarifying round, and apply the matching
skill as usual.
A bare number refers to the report's numbered list, not to these steps.
