# Theme rules (loaded when working in src/theme/)

- **Adding a theme**: a `ThemePreset` in `themes.ts` (opaque cards only -
  glass is derived at runtime). Ambient themes also need a `*Background`
  component, `AMBIENT_BACKGROUND_THEMES`, and the AppNavigator ambient
  switch.
- This folder is the only place hex colors may live (lint-enforced);
  components read them through `useTheme()`.
- The provider nesting order in `App.tsx` is load-bearing: Theme depends on
  SurfaceStyle/BackgroundEffects above it.

Load-bearing decisions here: `docs/agents/map/decisions-theme-i18n.md`.
