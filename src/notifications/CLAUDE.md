# Notification rules (loaded when working in src/notifications/)

**Security invariant 11: no financial details on the lock screen.**
Notifications may never contain amounts, account names, payee names, or
balances. Payment reminders (bills, card and loan payments) exist as an
opt-in, with fixed generic copy only ("A bill is due tomorrow") - the details
stay inside the app. Every notification type is off until the user turns it
on.

A new notification type, or a change to one: the `notification-type` skill
and `node .claude/skills/notification-type/check-notifications.mjs <module>`.
The app has room for 64 pending requests in all, and the existing caps
already use them: a new cap comes out of another type's.
