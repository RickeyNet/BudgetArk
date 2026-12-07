---
name: synced-collection
description: Use when adding a new collection or record type that partner sync carries (a new optional field on SyncDiff in src/sync/types.ts), when adding a field to a record that already syncs (Debt, BudgetEntry, SavingsGoal, Business...), or when auditing whether an existing synced collection is fully wired into reset, backup, validation and sync groups. Symptoms of a missed step - data that doesn't reach the partner, survives Reset All Data, is missing from a backup, or is rejected on import.
---

# New synced collection, or a new field on a synced record

A new **field** on a record that already syncs: skip to
[New field](#new-field-on-a-synced-record). Everything else here is for a new
collection.

A synced collection touches about a dozen files. Missing one fails silently:
nothing crashes, the data just doesn't sync, back up, reset or validate.
Reference implementation: `people` (commit `aef9e16`). Copy it; don't invent
a new pattern.

## Read first

`src/sync/CLAUDE.md` and `src/storage/CLAUDE.md` (the rules), then the
`people` files the checker lists as `ok` for the reference field (run it
with `people`): copy those, read nothing else up front.

## Checker

```bash
node .claude/skills/synced-collection/check-collection.mjs <syncDiffField>
# e.g. ... check-collection.mjs people     (storage key auto-detected;
#      pass --key @budgetark_x if it says "?")
```

Run it **before** starting (it is the to-do list) and **before handing back**
(zero `MISS` rows, exit 0). It matches text, so open each `ok` hit you added
and confirm it is real wiring, not a comment. `--` rows are judgment calls:
in the hand-back, name each one you skipped and why. Steps 11-12 aren't
checkable by script: say how you handled them.

## Steps

1. **Type** in `src/types/index.ts`: `id`, `updatedAt`, `deletedAt?`
   (tombstone). Fixture builder `make<Type>` in `src/__tests__/fixtures.ts`.
2. **Storage** `src/storage/<x>Storage.ts` through `encryptedStorage` only:
   `get<X>`, `get<X>IncludingDeleted`, `save<X>`, `save<X>FromSync`,
   `merge<X>FromSync`; delete writes a tombstone (`storage/tombstones.ts`);
   restore for Undo. Add the key to `RESET_KEYS` in `storage/debtStorage.ts`.
3. **Wire**: `sync/types.ts` - an **optional** field on `SyncDiff`
   (`foo?: DiffEntry<Foo>[]`). Older peers must keep interoperating: never
   touch `PROTOCOL_VERSION`, HMAC coverage or envelope field order. Append
   the name to `OPTIONAL_FIELDS` in `sync/__tests__/syncDiffContract.test.ts`.
4. **Diff**: `sync/diffEngine.ts` compute + apply, last-write-wins by
   `updatedAt` (missing = epoch).
5. **Groups**: `sync/syncPreferences.ts` `filterDiffByGroups` - the group
   whose unticking must drop it.
6. **Activity log**: `sync/syncActivity.ts` `SYNC_ACTIVITY_COLLECTIONS`
   (counts only, never contents).
7. **Validation**: `is<Type>Item` in `utils/recordValidators.ts`, fail-closed.
8. **Backup**: `utils/exportData.ts` (tombstones included),
   `utils/importData.ts` (`KEYS`, `sanitizeCollection`, LWW merge).
9. **Spreadsheet**, if the user can see the data: `utils/spreadsheetExport.ts`,
   `utils/spreadsheetImport.ts`, `components/SpreadsheetSchemaModal.tsx`,
   `docs/SPREADSHEET_SCHEMA.md`.
10. **Money fields**: `utils/currencyMigration.ts` must convert them.
11. **Referenced by id from other records**: deletion (local or a partner's
    tombstone) cascades to referrers - see `deletePerson` /
    `mergePeopleFromSync` → `clearAssigneesFromMerchantRules`, pinned by
    `storage/__tests__/referentialCleanup.test.ts`. Corrupt-record repair:
    `storage/collectionRepair.ts`.
12. **Reactive UI**: a provider (`people/PeopleProvider.tsx` pattern) or a
    screen focus loader subscribed to `dataChangeNotifier`.
13. **Tests**: `diffEngine.collections.test.ts`, `exportData.test.ts`,
    `importData.test.ts`, `recordValidators.test.ts`, spreadsheet round-trip.

Then: `npm run index:agents` (new files), release notes if users see it
(`release-note` skill), `npm run verify`.

## Security checks for this change

- Secret-bearing data never goes in `SyncDiff`, export or import (rule 5).
- Receipt photos and attachments never sync (rule 6).
- The activity log stores counts, never names or amounts (rule 14).

## New field on a synced record

The record is spread, never rebuilt, through merge, export and import, so
the field travels on its own. What doesn't:

```bash
node .claude/skills/synced-collection/check-field.mjs <Type>.<field>
# e.g. ... check-field.mjs SavingsGoal.priority   (prior art: 4bc5b75)
```

Zero `MISS` before handing back. Its rows, and what they need:

- **Optional in the type.** Old records, backups and older peers lack it.
- **The validator gates it** (`is<Type>Item`): otherwise any peer or backup
  can put any value there. Two rules the gate must follow:
  - **Bounds wider than the UI**, never equal to it: a later UI option must
    not produce values that phones still on this version reject, and one
    rejected record drops the whole sync diff. See `isDebtItem`'s keep-alive
    fields.
  - **An id reference uses the target's own id cap** (`isSafeText(x, 120)`,
    the default for ids), never a tighter one: an id that passed where its
    record was validated must pass here too.
- **A validator test** with the field absent, valid and malformed.
- `--` rows: the spreadsheet columns, if users see the field (all four files
  and the round-trip test); `currencyMigration.ts` if it is money; a
  storage module's patch or `Pick<>` type if the UI edits it through one;
  for an `...Id` field, either clear it when the target is deleted (see
  `referentialCleanup.test.ts`) or have every reader treat a missing target
  as unset. Say which you chose.

Not checkable: every edit bumps `updatedAt` (otherwise last-write-wins never
sends it); a device-only field is kept out of `SyncDiff` and export (the
`isPrivate` handling in `diffEngine.ts`); no code rebuilds the record field
by field. Changing an **existing** field's type or meaning is a migration:
use the `storage-migration` skill.
