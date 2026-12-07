# Storage rules (loaded when working in src/storage/)

One module per domain, keys prefixed `@budgetark_*`. `encryptedStorage`
serializes writes per key - rely on it. Sync-aware domains expose
`get*IncludingDeleted` + tombstone helpers (`tombstones.ts`); last-write-wins
by `updatedAt` (missing → epoch).

## Security invariants 1-3 (data at rest)

1. **All persistence goes through `encryptedStorage.ts`** (AES-256 +
   HMAC-SHA256, master key in Keychain/Keystore). Never import
   `@react-native-async-storage/async-storage` anywhere else - not even for
   "harmless" flags. Today the only importer is encryptedStorage itself; keep
   it that way (lint-enforced).
2. **Secrets must fail closed, never fall back to plaintext.** Bank
   credentials (`connectionSecretsStorage.ts`) write with `requireEncryption`
   and throw `EncryptionUnavailableError` when the keystore is unavailable.
   Any new secret-bearing storage must do the same; surface the error to the
   user instead of degrading silently.
3. **Never change the storage/crypto format without a versioned migration
   and golden fixtures.** `encryptedStorage.test.ts` pins byte-compat for
   V1/V2/V3 - extend it, don't weaken it. Partner sync intentionally stays on
   crypto-js; don't "modernize" it without cross-device compat fixtures.
   The `storage-migration` skill has the steps; its
   `check-migration.mjs` flags a change that alters stored data.

## Every new key

- **Reset All Data** (`RESET_KEYS` in `debtStorage.ts`): the reset dialog
  promises everything on this device. "Not synced" or "not backed up" does
  not mean "survives reset"; only cosmetic preferences (theme, density,
  haptics, privacy mode), device identity and the master key, and the app's
  own bookkeeping (badges seen, maintenance timestamps) outlive it.
  Add the key to `RESET_KEYS`, or - only for those - to `KEPT_ON_RESET`
  with the reason. `__tests__/resetCoverage.test.ts` scans the source and
  fails on a key in neither. What happens to every existing key on reset,
  backup and sync: `docs/agents/map/storage-keys.md`.
- **Backup**: synced or user data goes in `utils/exportData.ts` and the
  `KEYS` of `utils/importData.ts`. Secrets never do (root rule 5).
- App-wide providers sit above the onboarding gate; a store another device
  or a reset can rewrite needs a `dataChangeNotifier` subscriber.

Load-bearing decisions here: `docs/agents/map/decisions-storage.md`.
