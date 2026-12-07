# Partner sync rules (loaded when working in src/sync/)

P2P LAN sync: mDNS discovery → paired handshake → HMAC-authenticated TCP
frames → last-write-wins diff merge.

- **`SyncDiff` (`types.ts`) is a cross-version wire contract**: new
  collections must be optional fields so older peers still interoperate;
  deletable collections need tombstones; don't touch `PROTOCOL_VERSION`,
  HMAC coverage, or envelope field order without cross-device compat
  handling. `__tests__/syncDiffContract.test.ts` fails on a new required
  field. A new collection: the `synced-collection` skill and its checker.
- Partner sync intentionally stays on crypto-js; don't "modernize" it
  without cross-device compat fixtures.

## Security invariants 5-6 (data leaving the device)

5. **Connection credentials never leave the device.** The
   `@budgetark_connection_secrets` key must not appear in
   `utils/exportData.ts`, `utils/importData.ts` KEYS, or `types.ts`
   SyncDiff. `exportData.test.ts` has a regression test asserting no
   connection-prefixed keys in the export payload - when adding a new secret
   key, add it to that test.
6. **Receipt photos stay local.** Encrypted at rest, excluded from partner
   sync and backups. Exporting them requires explicit per-action user
   confirmation, and shared archives are deleted after the share sheet
   closes.

The sync activity log (`syncActivity.ts`) stores counts, never names or
amounts.

Load-bearing decisions here: `docs/agents/map/decisions-sync.md`.
