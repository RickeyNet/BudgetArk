# BudgetArk - Agent Index

Entry point for coding agents. Goal: find the right file in 1-2 reads instead
of re-exploring the repo every session. **Read this file, then only the one
area map your task touches.**

`CLAUDE.md` (repo root) holds the always-loaded rules: git workflow, a
one-line summary of each security invariant, release-note duty. Area rules
sit in a `CLAUDE.md` in their folder (`src/storage/`, `src/sync/`,
`src/components/` + `src/screens/`, `src/theme/`, `src/notifications/`,
`worker/quotes-proxy/`) and load only when work touches that folder. This
folder holds the *map*. They don't repeat each other - rules there,
locations here.

## Layout

| file | what | maintained |
| --- | --- | --- |
| `README.md` (this) | routing table: task → files | by hand |
| [architecture.md](architecture.md) | layers, data flow, provider order, where state lives | by hand |
| [recipes.md](recipes.md) | checklists for recurring changes (new synced collection, storage key, screen deep link, string, theme, notification, release) | by hand |
| `.claude/skills/` | `handback`, `synced-collection`, `storage-migration`, `release-note`, `ui-string`, `notification-type`, `commit-staging`: workflows with checker scripts | by hand |
| [map/INDEX.md](map/INDEX.md) | area list with file/line counts | **generated** |
| `map/<area>.md` | every source file: summary, exports, ~size, importers ("used by"), tests | **generated** |
| `map/decisions-<area>.md` | every "deliberately / intentionally / on purpose" comment in one area, by file, with the code line it guards (list: [map/INDEX.md](map/INDEX.md)) | **generated** |

Regenerate the map after adding, removing or renaming a file, or changing a
file's header comment or exports:

```bash
npm run index:agents         # rewrite docs/agents/map/
npm run index:agents:check   # exit 1 if stale, or if an agent doc names
                             # (in backticks) something that no longer exists
```

The name check (`scripts/check-agent-docs.mjs`) reads every `CLAUDE.md`,
`docs/agents/*.md` and skill. A name gone on purpose is struck through:
~~`oldName`~~.

The map's summaries come from each file's `BudgetArk - <Name>` header
comment. A file showing "—" has no header: add one when you touch it.

## How to use the map cheaply

- **Grep the map, don't read it whole.** `grep -n "Review Inbox" docs/agents/map/*.md`
  finds the owning file + its exports + its importers in one call.
- **`~lines` decides how to read.** Under ~300: read it. Screens and big
  components (1-3k lines) are outline-then-slice files - never read them
  whole to "get context". `npm run outline -- src/screens/BudgetScreen.tsx`
  lists every top-level declaration and, inside the component, each
  handler, memo, effect and the JSX return with its line range (88 lines
  for a 3k-line screen); read only the range you need.
- **"used by" lists direct source importers.** A platform suffix identifies which Metro implementation they load; package shims point to the Metro config that selects them.
  `types/index.ts` and `CurrencyProvider` are used by 50-200 files: widen
  types, don't rename.
- **File or symbol?** `npm run index:lookup -- src/sync/types.ts` lists all module importers, exports and test commands. `npm run index:lookup -- SyncDiff` instead prints the export location and external reference lines, labeled type or runtime. Symbol lookup follows statically resolved TypeScript bindings, including aliases; computed/dynamic accesses are not a call graph.
- **Starting from a UI label?** `npm run index:copy -- "Skip all"` finds every exact English text match, its runtime key, English source line, and literal translation calls. A key works too: `npm run index:copy -- budget.inbox.bulk.skipAll`. Plural forms share base-key call sites. Each literal branch of `?:`, `??` and `||` counts as a call site, as do a same-file key table's values (`t(ERROR_KEYS[field])`), a one-expression key helper's branches and a field of the rows a callback iterates (`rows.map((r) => t(r.title))`), marked `(via NAME)`. Template keys that start with a namespace, such as `` `budget.cards.paycheck.frequency.${frequency}` `` are listed as *possible* call sites when the key fits their pattern, with a same-file const template spliced in (`` `${base}.name` ``); the runtime value is not checked. `npm run index:copy -- --dynamic` lists every call whose key is an expression, including the ones with too little literal text to match.
- **"tests:" gives commands to run from the repo root.** App and desktop use Jest, the Worker uses its own Vitest project, and index tooling uses Node's test runner. Test helpers are labeled separately.
- **"Also checked by" names contract suites.** The reset and network allowlist suites scan files without importing them; the sync contract pins the wire type. Shared scans appear once per directory in Markdown and on each applicable path lookup.
- **Trace workflow commands in either direction.** Look up `.github/workflows/security.yml` for its npm script and local Node targets, or `scripts/audit-gate.mjs` for the workflow that invokes it. The index follows literal commands, nested package scripts, and named matrix choices; it does not execute shell code.
- **JSON backup fields and restore destinations are separate** in the [storage-key map](map/storage-keys.md). Check the outgoing fields and exclusions as well as the restore mode when changing a stored record.
- Map entries are as fresh as the last `npm run index:agents`; if a file
  you need isn't listed, it's new - grep the source.

## Routing table: "I need to change…"

| task | start at | also check |
| --- | --- | --- |
| a tab's UI | `src/screens/<Tab>Screen.tsx` (route keys: DebtTracker, Budget, Bridge, Utilities=Charts, Profile) | `map/components.md` - most UI is in modals/cards |
| Profile settings row | `src/screens/profile/<X>Section.tsx` | `profileStyles.ts`; section handles are refs from `ProfileScreen.tsx` |
| money math / projections / reports | `src/utils/` (pure, tested) | `map/utils.md`; screens only call these |
| how a record is stored | `src/storage/<domain>Storage.ts` | `encryptedStorage.ts`, `tombstones.ts`, `debtStorage.ts` `RESET_KEYS` |
| a type / data model | `src/types/index.ts` | `utils/recordValidators.ts` (import/sync validation) |
| partner sync | `src/sync/` - `types.ts` (`SyncDiff` wire contract), `diffEngine.ts` | `syncPreferences.ts`, `syncActivity.ts`, `docs/security.md` |
| bank connections (SimpleFIN/Teller), Review Inbox | `src/services/connections/` | `storage/connections*`, `components/ReviewInboxModal.tsx` |
| export / import / backups | `utils/exportData.ts`, `utils/importData.ts`, `services/autoBackup/` | `utils/spreadsheet*.ts`, `exportData.test.ts` (secret-key regression) |
| receipts / attachments | `src/services/attachments/` | rule 6 in CLAUDE.md |
| notifications | `src/notifications/` + `components/*ReminderHost.tsx` | rule 11 (generic copy only) |
| deep links / widget | `utils/quickAddLink.ts`, `components/QuickAddLinkHost.tsx`, `src/widgets/` (Android), `targets/quickentry/index.swift` (iOS) | `RootTabParamList` in `types/index.ts` |
| strings / translations | `src/i18n/locales/en/<ns>.ts` | `src/i18n/GLOSSARY.md`; all 6 langs or typecheck fails |
| colors / themes / density | `src/theme/` | CLAUDE.md "Adding a theme" |
| onboarding, coachmarks, spotlights | `src/onboarding/`, `screens/OnboardingScreen.tsx`, `data/featureSpotlights.ts` | |
| learning lessons | `src/data/lessons/`, `src/lessons/` | |
| desktop (Electron) | `desktop/main/` + `src/platform/desktop*Policy.ts` | `map/desktop.md`, `map/platform.md` |
| stock quotes / Worker | `services/quotesService.ts`, `config/quotesConfig.ts`, `worker/quotes-proxy/` | rules 7-10; worker has own tsconfig |
| release notes / version | `src/data/releaseNotes.ts` + `RELEASE_NOTES.md` + `app.json` | [recipes.md#release-note](recipes.md#release-note) |
| CI, scripts | [workflow and script map](map/tooling.md); `.github/workflows/ci.yml` for quality gates | `scripts/`; commands in `package.json` |

## Known traps (pointers - details in the CLAUDE.md files)

- Screens are 2-3k lines; never refactor one "while you're there".
- Modals from deep links → `InteractionManager.runAfterInteractions` or
  `hooks/usePresentAfterDismiss.ts`.
- Root overlays render *behind* an open RN `Modal` - put feedback bars inside
  the modal.
- Before changing behavior in a file, grep its area's `map/decisions-<area>.md` for its path.
- Tests are pure-Node: UI changes are unverifiable here - say so.

## Feedback loop

```bash
npm run test:related -- src/utils/foo.ts   # suites that import foo, seconds
npm run verify                             # full gate before handing back
```

Lint enforces rules 1 and 14 and the theme-colors rule (`eslint-rules/budgetark.js`);
`src/sync/__tests__/syncDiffContract.test.ts` pins which `SyncDiff` fields
may be required. A new optional field gets appended to its `OPTIONAL_FIELDS`.
