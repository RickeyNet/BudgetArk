# Screens

The UI rules for screens and components are one file, imported here:

@../components/CLAUDE.md

Screens consume a deep-link param and immediately `setParams({ ...: undefined })`
to clear it. The `Utilities` route is *displayed* as "Charts" - never rename
the route key; persisted state and sync depend on it.
