# Recipes: checklists for recurring changes

Each recipe lists every file that must move together. Missing one is usually a
silent bug: nothing crashes, data just doesn't sync, export, reset or
translate. Copy the nearest existing example, don't invent a new pattern.

Each recipe opens with **Read first** (the files to load before editing, and
nothing else: the example plus the area's rules and decisions) and ends with
**Verify** (the narrowest test that proves it). Iterate with `npm run test:related -- <changed files>`; last step of every
recipe: `npm run index:agents` if you added, renamed or removed files, then
`npm run verify`.

## New persisted setting (device-local, not synced)

**Read first:** `src/storage/CLAUDE.md`, the example below, `RESET_KEYS` in
`storage/debtStorage.ts`, `map/decisions-storage.md` for the module you copy.

Example: `storage/hapticsStorage.ts`, `storage/autoBackupSettingsStorage.ts`.

1. `src/storage/<x>Storage.ts`: key `@budgetark_<x>`, read/write via
   `encryptedStorage` only, parse fail-closed with a default.
2. User data? Add the key to `RESET_KEYS` in `storage/debtStorage.ts`.
   Cosmetic preference, device identity or app bookkeeping? Add it to
   `KEPT_ON_RESET` with the reason. `resetCoverage.test.ts` fails until the
   key is in one of them (lookup table: `map/storage-keys.md`).
3. Should it be in backups? Then `utils/exportData.ts` + `utils/importData.ts`
   (KEYS, sanitize, apply) + their tests.
4. Holds a secret? `requireEncryption`, throw `EncryptionUnavailableError`,
   keep it **out** of export/import/sync, and add the key to the
   connection-prefix regression test in `exportData.test.ts`.

**Verify:** `npm run test:related -- src/storage/<x>Storage.ts`, plus
`src/storage/__tests__/resetCoverage.test.ts`.

## New synced collection (records shared with the partner)

**Read first:** `src/sync/CLAUDE.md`, then the skill.

Skill: `.claude/skills/synced-collection/` - the 13 touchpoints, plus
`check-collection.mjs <field>`, which lists the touchpoints the new
collection is missing. Reference implementation: `people` (commit `aef9e16`).

Record the storage key and outgoing `SyncDiff` field in `scripts/agent-index-sync.mjs`,
including any part that stays on-device. The index check validates the key and
field names against the storage inventory and wire contract.

**Verify:** `check-collection.mjs <field>` reports zero `MISS` rows.

## New field on an existing synced record

**Read first:** the record's type in `src/types/index.ts`, its validator in
`utils/recordValidators.ts`, `map/decisions-sync.md`.

Skill: `.claude/skills/synced-collection/` ("New field on a synced
record") and `check-field.mjs <Type>.<field>`.

- Optional in the type (old backups/peers lack it); the validator gates it
  with bounds wider than the UI and accepts it missing; spreadsheet columns
  if user-visible; `currencyMigration` if money; an id field is cleared on
  delete or read as unset when dangling. Bump `updatedAt` on edit so LWW
  carries it.

**Verify:** `check-field.mjs <Type>.<field>` reports zero `MISS`;
`npm run test:related -- src/utils/recordValidators.ts src/utils/importData.ts`.

## Changing what is already stored (migration)

**Read first:** `src/storage/CLAUDE.md`, then the skill.

Skill: `.claude/skills/storage-migration/`. A retyped, renamed, removed or
newly required field of a stored record, a renamed storage key, a tightened
validator or a byte-format change. Old data comes back from the phone's
store, old backups, older partner phones and spreadsheet import; each needs
the normalization.

**Verify:** `check-migration.mjs` reports zero `MISS`.

## Deep link into a screen / modal

**Read first:** `src/components/CLAUDE.md`, `RootTabParamList`, the target
screen's existing param effect.

1. Param in `RootTabParamList` (`types/index.ts`).
2. Root Host or `parseQuickAddUri` (`utils/quickAddLink.ts`, fail-closed,
   **no financial data in the URL**) → `navigationRef.navigate(tab, params)`.
3. Screen: consume param in an effect, then `navigation.setParams({ x: undefined })`.
4. Opening a modal from it: `InteractionManager.runAfterInteractions`, keep
   the task, cancel on unmount - copy the pattern in `BudgetScreen` /
   `ProfileScreen`. Dismiss-then-present: `hooks/usePresentAfterDismiss.ts`.

## New UI string

**Read first:** the `en` namespace file only; the other languages by the key's
line, not whole.

1. Add to `src/i18n/locales/en/<namespace>.ts` (namespace list: `map/INDEX.md`).
2. Add the same key to **every** language (`de`, `nb`, `ru`, `sv`, `uk`);
   `ru`/`uk` need `_one/_few/_many/_other` plural forms. Missing keys fail
   typecheck. German terms: `src/i18n/GLOSSARY.md`.
3. Component: `const { t } = useTranslation()`; pure helpers:
   `src/i18n/translate.ts`. Desktop-specific wording: `desktopWording.ts`.
4. Rewording existing English? Retranslate it in all five languages in the
   same change - nothing fails when you don't.

Skill: `.claude/skills/ui-string/`. `check-strings.mjs` reports keys left in
English, translations not updated after an English reword, Russian letters in
Ukrainian and hard-coded strings in changed components.

**Verify:** `npm run typecheck` (a key missing from any language fails it),
then `node .claude/skills/ui-string/check-strings.mjs` (zero `MISS`).

## New theme

**Read first:** `src/theme/CLAUDE.md`, one existing preset in `themes.ts`.

`ThemePreset` in `src/theme/themes.ts` (opaque cards only). Ambient themes
also: a `*Background` component, `AMBIENT_BACKGROUND_THEMES`
(`theme/ThemeProvider.tsx`), and the ambient switch in
`navigation/AppNavigator.tsx`. Colors only via `useTheme()`.

## Calendar / day picker

Use `components/MonthDayCalendar.tsx` (`mode="date"` / `"dayOfMonth"`,
`renderDay`). Layout helpers in `utils/entryDate.ts`. Never hand-roll a grid.

## New notification type

**Read first:** the `notification-type` skill (`.claude/skills/notification-type/SKILL.md`),
`src/notifications/CLAUDE.md`, and the payment trio it copies
(`paymentReminderPlanner.ts`, `paymentReminders.ts`, `PaymentReminderHost.tsx`).

1. Planner (pure, tested) in `utils/*Planner.ts`; scheduler in
   `src/notifications/<x>.ts`; Host in `components/<X>ReminderHost.tsx`
   mounted in `App.tsx`.
2. Off by default, also for existing users; generic copy only ("A bill is
   due tomorrow") - no amounts/names (rule 11).
3. Cap the plan with a `MAX_SCHEDULED_*` constant taken out of another
   type's cap: the caps already fill iOS's 64 pending requests.
4. `cancelAll<X>` in Reset All Data (`ProfileScreen.tsx`), `reschedule<X>`
   in `i18n/LanguageProvider.tsx`.
5. Desktop: `platform/reminderSupport.ts` hides reminders there.

**Verify:** `node .claude/skills/notification-type/check-notifications.mjs <x>`
(zero `MISS`); the planner's test, including the copy in German; quote the
lock-screen copy in the hand-back.

## New network call

**Read first:** root `CLAUDE.md` rule 4, `data/connectionsDisclosure.ts`,
`platform/desktopEgressPolicy.ts`.

Allowlist + https + minimal payload + first-use disclosure
(`data/connectionsDisclosure.ts` pattern), **and** a desktop egress entry in
`platform/desktopEgressPolicy.ts` (+ its test). Keyed provider → Worker proxy.
Then list the calling file in `NETWORK_FILES` and the host in `HOSTS` in
`src/__tests__/egressAllowlist.test.ts`, each with its reason: that test
fails on any network primitive (fetch, socket, WebView, network module) or
URL host it doesn't know. A new library that opens connections on its own
(as NetInfo's reachability ping did) counts too.

**Verify:** `npm run test:related -- src/platform/desktopEgressPolicy.ts`
and `npx jest src/__tests__/egressAllowlist.test.ts`.

## New file

`BudgetArk - <Name>` header comment explaining *why* it exists (first
paragraph = the map summary). Pure logic → `utils/` with a test in
`utils/__tests__/`. Then `npm run index:agents`.

## Release note

Skill: `.claude/skills/release-note/`. `check-release.mjs` shows each version
string, whether the top version is tagged (amend it or ask the user), in-app
lines that are too long or don't thank the reporter first, and the native
changes since the last tag (whether runtimeVersion needs a bump).
