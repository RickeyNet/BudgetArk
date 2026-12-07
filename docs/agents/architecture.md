# Architecture (agent view)

How the pieces connect. Rules live in `CLAUDE.md`; file-level detail in
`map/`. Read this once per session when the task crosses layers.

## One codebase, three shells

| shell | how it runs | platform seams |
| --- | --- | --- |
| iOS / Android | Expo dev client / EAS build; OTA via `eas update` | native modules (quick-crypto, zeroconf, tcp-socket, secure-store, notifications, IAP, widget) |
| Desktop (Windows/Linux) | same RN code exported for web, loaded in Electron (`desktop/main/main.ts`) | `metro.config.js` swaps native modules for `src/platform/web/*` stand-ins; the sandboxed page talks to the main process only through `src/platform/desktopBridge.ts` |
| Quotes Worker | Cloudflare Worker `worker/quotes-proxy/` | separate package, tsconfig and tests (vitest) - not in root typecheck/lint |

Desktop rule of thumb: the page has `connect-src 'self'` and no sockets or
disk. Every network call, file, key and LAN socket is done by
`desktop/main/*`, gated by a pure, Jest-tested `src/platform/desktop*Policy.ts`.
A new egress destination on phones needs a matching desktop policy entry.

## Layers (top → bottom)

```
App.tsx  ── providers ── AppContent ── AppLockGate ── NavigationContainer ── AppNavigator (5 tabs)
   │                                   └─ root Hosts (reminders, quick-add deep link) → navigationRef.navigate(tab, params)
   ▼
src/screens/*Screen.tsx      big stateful screens (2-3k lines): load on focus, own modals
src/components/*             modals, cards, charts; *Host.tsx = root-mounted listeners
   ▼
src/utils/*  src/services/*  pure logic (tested) / side-effecting shells around it
   ▼
src/storage/*Storage.ts      one module per domain, @budgetark_* keys, tombstones for synced domains
   ▼
src/storage/encryptedStorage.ts  AES-256 + HMAC, master key in Keychain/Keystore (desktop: OS safeStorage)
   ▼
AsyncStorage (phone)  |  desktop/main/fileStore.ts (one sealed file per key)
```

Screens never touch AsyncStorage or crypto; they call `*Storage` helpers,
which call `encryptedStorage`. Pure logic is pulled out to `utils/` so Jest
(Node, no RN) can test it.

## Provider order (`App.tsx`, outer → inner) - load-bearing

`GestureHandlerRoot → SafeArea → AppErrorBoundary(bare) → Language →
BackgroundEffects → SurfaceStyle → Theme → Density → AppErrorBoundary(themed)
→ Currency → Coachmarks → CoachmarkAnchor → Achievements → CustomCategories →
People → Connections → Undo → TipJar → AppContent`

Inside `AppContent`: `OnboardingGateProvider → FeatureTourProvider → UpdateCheckProvider`,
then `AppLockGate`, then navigation + Hosts. A new provider goes as low as its
dependencies allow; every `use*()` hook throws outside its provider.

## Where state lives

| kind | where | notes |
| --- | --- | --- |
| user financial data | `src/storage/*Storage.ts` | encrypted; synced domains use tombstones + `updatedAt` LWW |
| secrets (bank creds) | `connectionSecretsStorage.ts` | `requireEncryption`, fail closed; never exported or synced |
| cross-screen reactive lists | `*Provider.tsx` (People, CustomCategories, Connections, Currency…) | provider re-reads storage; screens read the hook |
| "something changed underneath you" | `storage/dataChangeNotifier.ts` | partner-sync / bank-sync / import publish; mounted screens re-run their focus loader |
| preferences/cosmetic | `theme/`, `hapticsStorage`, `privacyStorage`… | survive "Reset all data" (see `debtStorage.ts` `RESET_KEYS`) |
| static content | `src/data/` | release notes, spotlights, lessons, templates |

## Data flows worth knowing

- **Partner sync** (`src/sync/`): `syncOrchestrator.syncNow` → `discoveryService`
  (mDNS) → `transportService` (TCP, AES + HMAC frames) →
  `diffEngine.computeOutgoingDiff` / `applyIncomingDiff` → `*Storage.merge*FromSync`
  → `notifyDataChanged("partner-sync")`. `syncPreferences` filters groups the
  user unticked (neither sent nor applied). `syncActivity` logs counts only.
  `SyncDiff` is a cross-version wire contract - new fields optional.
- **Bank sync** (`services/connections/`): `connectionsSyncService` → provider
  client (`simplefinClient` / `tellerClient` + `tellerMtlsClient`) → pure
  parser → `ingest` (dedupe/triage) → Review Inbox (`reviewInboxStorage`) →
  approve via `reviewInboxService` (merchant rules in `merchant.ts`).
- **Export / import**: `utils/exportData.ts` builds the JSON (secrets and
  receipts excluded) → `utils/exportEncryption.ts`; `utils/importData.ts`
  validates every record (`utils/recordValidators.ts`) fail-closed and merges
  LWW. Spreadsheet path: `utils/spreadsheetExport.ts` / `spreadsheetImport.ts`.
  Scheduled backups: `services/autoBackup/`.
- **Launch tasks**: App.tsx defers `autoBackupRunner` and
  `attachmentSweepRunner` past first paint.
- **Deep links / widget**: URL → `utils/quickAddLink.ts` `parseQuickAddUri`
  (fail-closed) → `QuickAddLinkHost` → `navigationRef.navigate(tab, params)` →
  screen consumes param, then `setParams({ x: undefined })`.
- **OTA**: `UpdateCheckProvider` (`src/components/UpdateCheckContext.tsx`) fed from App.tsx; safety gate `isUpdateSafe`;
  release-note preview from the update message
  (`tryParseReleaseNoteFromMessage`).

## Tests at a glance

Pure Node Jest (`jest.config.js`, roots `src` + `desktop/__tests__`).
Fixtures: `src/__tests__/fixtures.ts`. Map files list each module's suites;
`docs/testing.md` has the narrative map. No component/UI tests exist.
