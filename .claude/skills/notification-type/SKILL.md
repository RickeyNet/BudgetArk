---
name: notification-type
description: Use when adding a new kind of local notification or reminder to BudgetArk (a new module in src/notifications/, a new planner feeding the OS schedule), changing what an existing reminder says or when it fires, or raising a MAX_SCHEDULED_* cap. Symptoms of a missed step - a reminder that still fires after Reset All Data, arrives in the previous language, never fires on iOS because the app already has 64 pending, or shows a name or amount on the lock screen.
---

# New notification type

A type is three files plus wiring: a pure planner in `src/utils/*Planner.ts`,
a scheduler in `src/notifications/<x>.ts` that mirrors the plan into the OS
schedule, and a Host in `src/components/<X>ReminderHost.tsx`, mounted in
`App.tsx`, that reschedules on launch and on background and routes a tap.
Copy `paymentReminders.ts` / `paymentReminderPlanner.ts` /
`PaymentReminderHost.tsx`: it is the complete one. In-app prompts that need no
OS notification (`DebtDueReminderHost`, the keep-alive banner) are not
notification types.

## Checker

```bash
node .claude/skills/notification-type/check-notifications.mjs [module]
```

It audits every module in `src/notifications/`. Zero `MISS` for yours before
hand-back; each `--` row is a judgment you name in the hand-back. It checks
the unique data type and Android channel, cancel-then-schedule filtered by
your data type, the permission check, `cancelAll*` on Reset All Data,
`reschedule*` on language change, the planner, the cap, the tests, the
`{ type, target? }` payload, the Host, the opt-in gate and the shared budget.

## The iOS budget is full

iOS keeps only the **64 soonest** pending requests for the whole app and
drops the rest without telling anyone. The existing caps already add up to
64 (`MAX_SCHEDULED_REMINDERS` 28, payments 16, keep-alive 16, card fees 4;
the checker prints the live total). A new type's cap therefore comes **out of** another
type's cap: lower one (a daily check-in cadence over the 30-day window uses
about 30, and every app open reschedules, so the tail is rarely needed) and
say which one and why in the hand-back. Never add a cap on top of 64, and
never ship an uncapped plan.

## Rules

1. **Off by default, for existing users too.** The switch lives in
   `TrackingReminderSettings` (or a per-record flag like
   `keepAliveEnabled`); the storage sanitizer reads it as
   `obj.x === true`, so a stored record from before the field reads off. A
   new type never starts on its own after an update.
2. **Never ask for permission** in the scheduler. Check
   `getPermissionsAsync` and schedule nothing without it; only an explicit
   opt-in (`ensure*Permissions`) asks. No `setNotificationHandler`:
   `trackingReminders.ts` owns it.
3. **Lock-screen copy is content-free (rule 11):** no name, amount, balance,
   count or date of anything financial; fixed strings from
   `helpers.notifications.<group>` in all six locales (`ui-string` skill),
   no `{{placeholder}}`. Quote the English copy in the hand-back.
4. **Payload is `{ type, target? }`** where `target` is a tab name. The Host
   accepts only the tab names it knows (fail closed), on warm taps and on
   the cold-start response.
5. **Wiring outside the module:** `cancelAll<X>()` in the Reset All Data
   path (`ProfileScreen.tsx`, next to `cancelAllPaymentReminders`),
   `reschedule<X>()` in `i18n/LanguageProvider.tsx`, and a reschedule call
   wherever the planned-from data changes when the Host's
   launch/background pass is too late.
6. **Desktop:** the settings switch is wrapped in `REMINDERS_SUPPORTED`
   (`platform/reminderSupport.ts`); the `expo-notifications` shim refuses
   permission underneath.

## Tests

- **Planner** (`utils/__tests__/<x>Planner.test.ts`): off when its switch is
  off; skips past fires and records it shouldn't remind about; capped;
  soonest first; deterministic identifiers.
- **Copy in another language:** switch i18next to `de` and assert the
  planned copy is content-free, as `paymentReminderPlanner.test.ts`
  ("rule 11 holds in every language") does. English-only is not enough: a
  translator can add a placeholder.
- **Scheduler** (`notifications/__tests__/<x>.test.ts`, mocks from
  `paymentReminders.test.ts`): nothing scheduled without the switch or
  permission, `requestPermissionsAsync` never called, only its own data
  type cancelled, payload exactly `{ type, target }`, errors swallowed.

User-visible: release note (`release-note` skill). JS-only, so OTA-eligible.
Device checks for the hand-back: lock-screen copy, warm and cold-start tap,
the reminder gone after the record changes and the app backgrounds, a
language switch, the Android channel in system settings.
