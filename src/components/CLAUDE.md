# UI rules (loaded when working in src/components/ or src/screens/)

Tests here are pure Node and can't render UI: a UI change gets verified by
the user on the next dev build / EAS build - say what to check, by screen
and action, instead of claiming a flow works.

- **Never present a Modal (or share sheet) mid-navigation** - it's "the iOS
  silent-present failure this codebase keeps hitting." Wrap the
  `setShowX(true)` in `InteractionManager.runAfterInteractions(...)`, keep the
  task, and cancel it on unmount. Grep BudgetScreen/ProfileScreen for the
  pattern before adding any deep-link-triggered modal.
- **Any calendar or day picker uses `MonthDayCalendar.tsx`** - never
  hand-roll a 7-column grid. Percentage-width cells plus a pixel gap
  overflow phone widths, wrap at six, and put every day under the wrong
  weekday (a user-reported bug). `mode="date"` for picking a date,
  `mode="dayOfMonth"` for a recurring 1-31 day (29-31 stay pickable,
  dimmed in short months), `renderDay` for a custom cell body. Weekday
  labels come from `common.weekdays`; layout helpers live in
  `utils/entryDate.ts` and are the tested part.
- **Colors come only from `useTheme()`** - no hardcoded hex in components
  (lint-enforced). Style factories are `makeStyles(colors, tokens)` memoized
  on `[colors, tokens]`; use density tokens (`tokens.pad/gap/radius/fontScale`)
  for spacing where the file already does.
- **Respect privacy mode (security invariant 12).** FlagSecure (Android) /
  ScreenGuard (iOS) block screenshots when enabled; new surfaces showing
  financial data must not bypass or disable it.
- **One confirmation window.** Never call `Alert.alert` and never hand-roll
  a confirm Modal: use `showConfirm(title, message, buttons)` from
  `ConfirmHost.tsx` (same arguments as `Alert.alert`), or the controlled
  `<ConfirmDialog />` when the dialog must stay open while work runs.
  Every new `<Modal>` mounts a `<ConfirmHost />` as its last child, or the
  confirmations raised inside it are silently lost on iOS
  (`confirmHostCoverage.test.ts` enforces both).
- Root-mounted overlays are hidden behind any open RN Modal; inside a modal,
  render a local bar instead.
- Every user-facing string goes through i18n (`docs/agents/recipes.md`,
  "New UI string").

Load-bearing decisions: `docs/agents/map/decisions-components.md` and
`docs/agents/map/decisions-screens.md`.
