# BudgetArk

Privacy-first personal finance app (Expo / React Native). There is **no BudgetArk
server**: all data lives encrypted on the device, and every marketing claim in
RELEASE_NOTES.md ("never leaves your phone", "encrypted on this device only")
is a promise the code must keep. The security rules exist because breaking one
is usually silent - nothing crashes when a key ships in a backup.

This file is the always-loaded part. Area rules live in a `CLAUDE.md` in
their folder and load when you work there: `src/storage/`, `src/sync/`,
`src/components/` (also imported by `src/screens/`), `src/theme/`,
`src/notifications/`, `worker/quotes-proxy/`.

## Agent index - read before exploring

`docs/agents/README.md` routes a task to its files; `docs/agents/map/<area>.md`
lists every source file with summary, exports, size, importers and tests;
`docs/agents/recipes.md` has the all-files checklists for recurring changes.
`docs/agents/map/decisions-<area>.md` collects every "deliberately /
intentionally" comment in an area by file - check the files you are about to
change. Project skills in `.claude/skills/`: `handback` (finishing any task),
`synced-collection` (new SyncDiff collection, or a new field on a synced
record), `storage-migration` (changing what is already stored), `release-note`,
`ui-string` (adding or rewording UI text), `notification-type` (a new local
reminder or a change to one), `commit-staging` ("commit staging" / "next":
split uncommitted work into one checked commit at a time),
`proactive-next-steps` (end of every task: lettered next steps); their checker
scripts report the gaps.
Grep the map before opening large files; for one over ~300 lines run
`npm run outline -- <file>` and read only the line range you need. After adding, removing or renaming
a file, or changing a header comment or exports, run `npm run index:agents`
and stage the regenerated map with the change.

## Git workflow - the user drives git

- **Never run `git commit`.** Stage changes with `git add` and provide a
  suggested commit message; the user commits.
- **Never create, switch, or delete branches.** Work happens on whatever
  branch is checked out; branch management is the user's call.
- Never push, amend, rebase, or otherwise rewrite history.
- Destructive git operations (`reset --hard`, `checkout -- <file>`, `clean`)
  only when the user explicitly asks.

## Commands

```bash
npm run verify         # typecheck + lint + test + index/doc checks: the hand-back gate
npm test               # full Jest suite (pure-logic tests, fast, offline)
npm run test:related -- <files>  # only suites that import <files> (fast loop)
npm run test:changed   # only suites touched by uncommitted changes
npm run typecheck      # tsc --noEmit  (ts-jest does NOT type-check; run this)
npm run lint           # eslint .
npm run update:message # stamp an EAS OTA update with release-note JSON
npm run index:agents   # regenerate docs/agents/map (agent file index)
npm run index:lookup -- <path|export>  # path: importers, tests; export: type/runtime reference lines
npm run index:copy -- "<English text>|<key>|--dynamic"  # UI text -> i18n key -> t() call sites
npm run outline -- <file>  # declarations, handlers, effects with line ranges
```

Run `npm run verify` before handing work back (iterate with `test:related`).
Several rules below are lint-enforced (`eslint-rules/budgetark.js`): an
AsyncStorage import outside encryptedStorage, an unguarded `console.*`, or a
hex color outside theme/ fails lint; `syncDiffContract.test.ts` fails if a
new `SyncDiff` field is not optional; `index:agents:check` fails if a name in
backticks in an agent doc no longer exists. There is no device-capable test
rig here: UI changes get verified on the next dev build / EAS build by the
user - say so explicitly instead of claiming a UI flow works.

## Architecture

How the layers, shells and providers connect: `docs/agents/architecture.md`.
Two things break silently if missed:

- The `Utilities` tab route is *displayed* as "Charts" - never rename the
  route key; persisted state and sync depend on it.
- The provider nesting order in `App.tsx` is load-bearing (Theme depends on
  SurfaceStyle/BackgroundEffects above it).

The Cloudflare Worker (`worker/quotes-proxy/`) is excluded from the app's
typecheck - check it separately when editing it.

## Conventions

- **Comments saying "deliberately" or "intentionally" mark load-bearing
  decisions.** Don't "fix" them; grep for them before changing behavior.
- Every source file starts with a `BudgetArk - <Name>` header comment
  explaining *why* the file exists. Match that in new files.
- ESLint downgrades some react-hooks v6 rules to warnings for legacy code -
  new code should still satisfy them (zero new warnings).
- UI (modals mid-navigation, `MonthDayCalendar`, colors from `useTheme()`):
  `src/components/CLAUDE.md`.

## Testing

- Pure-logic Jest + ts-jest on Node (`jest.config.js`); tests live in
  `__tests__/` next to the code. See `docs/testing.md` for the suite map.
- **Never add `jest-expo` or React Native imports to this config** - if
  component tests are ever needed, add a separate Jest project.
- Coverage thresholds are a ratchet: raise them as coverage grows, never
  lower them to green a build.
- New feature logic: extract the pure part into a helper and test that;
  keep the side-effecting shell thin.

## Release flow

- **Update the release notes as part of every user-visible change - don't
  wait to be asked**, in BOTH `src/data/releaseNotes.ts` (what the app
  shows) and `RELEASE_NOTES.md` (store listing), with `app.json` `version`
  in step. Untagged top entry → amend it; tagged → ask the user which
  version. Skip only for changes users can't see, and say so. The
  `release-note` skill has the steps and a checker.
- **Native module added/changed → bump `app.json` `runtimeVersion`** → store
  build required. Same runtime → OTA-eligible.
- Publish OTA updates with the stamped message:
  `eas update --branch production --message "$(node scripts/eas-update-message.mjs)"`.

## Security invariants - never break these

Each rule's full text is in the folder where it applies; this list is the
always-loaded summary.

1. **All persistence goes through `src/storage/encryptedStorage.ts`.**
   Never import `@react-native-async-storage/async-storage` anywhere else.
   (`src/storage/CLAUDE.md`)
2. **Secrets fail closed, never fall back to plaintext** (`requireEncryption`,
   `EncryptionUnavailableError`). (`src/storage/CLAUDE.md`)
3. **No storage/crypto format change without a versioned migration and
   golden fixtures.** (`src/storage/CLAUDE.md`, `storage-migration` skill)
4. **Egress allowlist.** The only permitted network destinations are:
   SimpleFIN (user's own bridge, **https enforced** in `simplefinParser.ts`),
   Teller (user's own cert/mTLS), the Cloudflare quotes proxy (**ticker
   symbols only** - never share counts, balances, or identity), exchange
   rates, and LAN partner sync. Any NEW network call needs: minimum possible
   payload, https, and a plain-language user disclosure before first use
   (follow the `connectionsDisclosure.ts` pattern). `egressAllowlist.test.ts`
   fails on a network call or URL host it doesn't list.
5. **Connection credentials never leave the device**: never in export,
   import KEYS or SyncDiff. (`src/sync/CLAUDE.md`)
6. **Receipt photos stay local**: no sync, no backups, per-action export
   confirmation. (`src/sync/CLAUDE.md`)
7. **Provider API keys live only as Cloudflare secrets.**
   (`worker/quotes-proxy/CLAUDE.md`)
8. **Anything shipped in the app bundle is public**; `x-app-key` is not
   authentication; cost guards are server-side. (`worker/quotes-proxy/CLAUDE.md`)
9. **The Worker stores no portfolio data.** (`worker/quotes-proxy/CLAUDE.md`)
10. **Minimal public surface**: custom domain only, never workers.dev.
    (`worker/quotes-proxy/CLAUDE.md`)
11. **No financial details on the lock screen**; every notification type is
    opt-in. (`src/notifications/CLAUDE.md`)
12. **Respect privacy mode**: new surfaces showing financial data must not
    bypass FlagSecure / ScreenGuard. (`src/components/CLAUDE.md`)
13. **Widgets and deep links carry no financial data.** The Quick Entry
    widget shows only category names; deep-link params are parsed
    fail-closed (`parseQuickAddUri` rejects anything unrecognized). Keep both
    properties for anything new on the home screen or in the URL scheme.
14. **Never log financial data or secrets.** Console output only under
    `if (__DEV__)`, and even then no tokens, amounts, or account names.
15. **Untrusted input parses fail-closed.** Bank API responses, imported
    files, OTA manifests, deep links: validate shape and reject on mismatch -
    return null/throw rather than guessing (see `simplefinParser`,
    `tryParseReleaseNoteFromMessage`, `isUpdateSafe`). User-entered text goes
    through `sanitizeTextInput`.
16. **OTA updates fail closed.** `isUpdateSafe` blocks downgrades and updates
    with missing version metadata. Don't relax it.

### Checklist for any new feature

- Does it **store** something? → encryptedStorage (1), fail closed if a
  secret (2), add the key to Reset All Data (`src/storage/CLAUDE.md`).
- Does it **send** something? → egress allowlist + disclosure (4), never
  credentials (5).
- Does it need a **third-party API key**? → Worker proxy with the key as a
  Cloudflare secret, server-side cost guards (7, 8).
- Does it **show** something? → lock screen (11), privacy mode (12),
  widgets/deep links (13).
- Does it **sync or export** something? → check the exclusion lists and
  extend the exportData regression test (5, 6).
