---
name: ui-string
description: Use when adding, rewording or removing user-facing text in BudgetArk - a button label, alert, accessibility label, placeholder, notification or empty-state copy - or when another language shows English, a raw key like budgetInbox.bulk.skipAll, or a Russian word on the Ukrainian screen.
---

# UI strings

Every string ships in six languages: `en` (source), `de`, `nb`, `sv`, `ru`,
`uk`. The tooling already fails on a key missing from a language, a missing
ru/uk plural form (typecheck), a dropped `{{placeholder}}` and a whole
fragment copied in English (`locales.test.ts`). What it can't see, and what
goes wrong in practice:

- **English reworded, translations left saying the old thing.** Nothing fails;
  five languages silently show a different meaning.
- One new key left in English in one language.
- Russian pasted into Ukrainian (or the reverse).
- A hard-coded English string in a component.

The checker reports exactly these.

## Read

- Rewording, moving or removing a key: `npm run index:copy -- "<English text>"`
  (or `-- <key>`) first. It lists every screen that shows the key, through
  `?:` branches, same-file key tables and helpers (`via NAME`), plus
  *possible* template sites (`` `ns.${x}.label` ``). Read each site: the new
  wording has to fit all of them, and a key with any site, possible ones
  included, is not dead. Starting from text on screen works the same way.
- `src/i18n/GLOSSARY.md` sections for the languages you write (tone, never
  translate, the term tables). Don't improvise a term the table has.
- The `en` fragment, but only the block you change: `npm run outline` doesn't
  help on object literals, so `grep -n` the key's parent and read that range.
- Other languages **by line**: `grep -n "<siblingKey>" src/i18n/locales/*/<fragment>.ts`,
  then read a few lines around each hit. Never read all six files whole.
- Large component: `npm run outline -- <file>`, then the range you need.

## Write

1. English in `src/i18n/locales/en/<fragment>.ts`. Key named for meaning
   (not "areYouSure"), in the style of its neighbours; reuse `common.*` for
   Done / Cancel / Save / Delete / OK.
2. The same key in `de`, `nb`, `sv`, `ru`, `uk` in the same change.
3. Counts: `_one` / `_other` only when the wording actually changes with the
   number. `ru` and `uk` then need all four of `_one`, `_few`, `_many`,
   `_other`, each grammatically right for its numbers (GLOSSARY.md).
4. Component: `const { t } = useTranslation()`; plain modules:
   `src/i18n/translate.ts`, read at call time, never at module load. No
   literal English in JSX, `accessibilityLabel`, `placeholder` or
   `showConfirm` (never `Alert.alert`: `src/components/CLAUDE.md`).

## Rewording existing English

Changing an English value changes what the key means. **Retranslate it in all
five languages in the same change.** Two exceptions, both stated in the
hand-back by key:

- a typo or punctuation fix that leaves the meaning: the translations stay;
- you think the new English is wrong (e.g. it doesn't match what the control
  does): say so, and still keep the six languages saying the same thing.
  English that disagrees with its translations is never the hand-back state.

## Check

```bash
node .claude/skills/ui-string/check-strings.mjs   # vs HEAD; --base <ref> for a branch
npm run typecheck
npm run test:related -- src/i18n/locales/en/<fragment>.ts
```

Zero `MISS` rows before handing back. Each `--` row is a judgment: an
unchanged translation after a reword, an identical-to-English value, a
glossary term not found (stem match, so inflected or reworded forms show up
too). Fix it, or name it in the hand-back with the reason. Translations
can't be checked by a native speaker here: say which languages you wrote.
