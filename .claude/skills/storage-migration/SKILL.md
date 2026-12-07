---
name: storage-migration
description: Use when a BudgetArk change alters what is already stored on phones - retyping, renaming, removing or making required a field of a stored record, renaming a @budgetark_ storage key, bumping a *_STORAGE_VERSION, tightening a validator in recordValidators.ts, or touching encryptedStorage, nativeCrypto, exportEncryption, appLock or the sync envelope. Symptoms of a missed step - data gone after an update, an old backup that no longer imports, a partner on an older build whose sync stops.
---

# Storage migration

Old data has four readers, and each one keeps the old shape after you ship:

| Old data lives in | Reaches the new code through |
| --- | --- |
| this phone's encrypted store | the storage module's read path |
| JSON backups made by older versions | `utils/importData.ts` |
| a partner phone on an older build | `merge*FromSync` (incoming), and **its** validators on what you send |
| spreadsheets, the demo script | `utils/spreadsheetImport.ts`, `scripts/generate-demo-data.mjs` |

Nothing crashes when one is missed: the record fails validation and the
whole collection or sync diff is rejected, or the data is never read again.

## Checker

```bash
node .claude/skills/storage-migration/check-migration.mjs   # vs HEAD; --base <ref> for a branch
```

Run it on any change to `src/types/`, `src/storage/`, `recordValidators.ts`
or a crypto file, and before handing back: zero `MISS`. Each `--` row is a
judgment; the hand-back names each one and what you did.

## Rules

1. **Never change what an existing field means.** Add a new optional field
   instead (`utils/appLock.ts` header states the contract). A retype or a
   new required field is a migration, with everything below.
2. **The validator stays a superset.** `is<Type>Item` must still accept
   every value it accepted before; normalize instead of rejecting. One
   rejected record drops the whole backup collection or sync diff. Drop a
   junk optional field rather than the record.
3. **Normalize in one pure helper** (`normalize<Type>`; `normalizeDebt` in
   `storage/debtStorage.ts` is the model): returns the **same object** when
   already canonical, never touches `updatedAt`. Rewriting `updatedAt` makes
   the migrated copy beat the partner's real edit under last-write-wins.
   Records missing `updatedAt` get the epoch (`ensureUpdatedAt`).
4. **Apply it everywhere old data enters:**
   - read path, writing back only when something changed, atomically:
     `repairCollectionInPlace` (`storage/collectionRepair.ts`) or
     `EncryptedStorage.updateItem`, never `setItem` of the snapshot you read;
   - after `merge*FromSync`: on an `updatedAt` tie the incoming record wins,
     so an older peer's raw value lands in storage otherwise;
   - `importData.ts`, after `sanitizeCollection`;
   - every writer: the UI, spreadsheet import, the demo script.
5. **What you send must pass the older peer's validator.** Read it at the
   base: `git show HEAD:src/utils/recordValidators.ts`. If the new shape
   fails there, keep writing the old shape alongside (a new field) until the
   user decides to drop older peers.
6. **Versioned stores** (`BUSINESS_STORAGE_VERSION`, `PERSON_STORAGE_VERSION`,
   ...): today's readers ignore `version`, so an older app reads a newer store
   as the old shape. Bumping it protects nothing by itself; rules 1-5 do.
7. **Dates:** no `Date.parse` / `new Date("YYYY-MM-DD")` in normalization.
   Date-only strings parse as UTC midnight (the day shifts west of UTC) and
   Hermes and Node disagree on loose strings. Use a regex plus `Date.UTC`.

## Key rename

Avoid it. If it must happen: read the new key, fall back to the old one,
write the new one, then remove the old. Keep the old key in `RESET_KEYS`
(`storage/debtStorage.ts`) so a reset still clears a phone that never
migrated, update `importData.ts` `KEYS`, and regenerate
`docs/agents/map/storage-keys.md` (`npm run index:agents`).

## Byte format (crypto, envelopes, backup files)

`encryptedStorage.ts` (V1/V2/V3 prefixes), `nativeCrypto.ts`,
`exportEncryption.ts`, `appLock.ts`, `sync/transportService.ts`:

- new version tag or prefix; every old one still decrypts and upgrades;
- a golden fixture produced by the **old** implementation, pasted as a
  literal next to the existing ones. Never edit or delete an existing
  fixture: the checker fails on that. `goldenFixturesOnDesktopCrypto.test.ts`
  replays them on desktop crypto;
- partner sync stays on crypto-js, and `PROTOCOL_VERSION` stays, unless the
  user asks: an older paired phone stops syncing.

## Tests

Seed **raw old-shape JSON** into the mocked store (not `make<Type>`, which
builds today's shape). Then assert:

- it reads back normalized;
- it is written back once, and a second read writes nothing;
- `updatedAt` is unchanged;
- an old backup with the old shape imports;
- an older peer's diff is accepted, including an `updatedAt` tie;
- `recordValidators.test.ts`: the old values still pass.

`debtStorage.crud.test.ts` ("legacy car_house debt class split on read",
the payoff-strategy envelope) is the reference.

Release note: only if users see a difference (`release-note` skill). A
JS-only migration is OTA-eligible; say in the hand-back that it was tested
only against seeded data, not a real upgraded phone.
