# Quotes-proxy Worker rules (loaded when working in worker/quotes-proxy/)

This Worker is excluded from the app's typecheck: check it separately when
editing it.

## Security invariants 7-10 (API keys and the Worker)

7. **Provider API keys live only as Cloudflare secrets.** The Twelve Data
   key is set via `wrangler secret put TWELVE_DATA_API_KEY` and read as
   `env.*` at runtime - never in `wrangler.toml`, the repo, the app bundle,
   or `app.json`. Any future keyed third-party API gets the same treatment:
   proxy it through a Worker, never embed the provider key client-side.
   `.dev.vars` is gitignored in this dir - never commit one, and never
   paste a real key into comments, tests, or fixtures.
8. **Anything shipped in the app bundle is public.** `QUOTES_APP_KEY`
   (`x-app-key`) is a documented bot deterrent, NOT authentication - never
   gate data access or provider spend on a client-shipped value. Real abuse
   and cost control is server-side: per-device daily throttle, per-IP rate
   limit, bounded symbol registry, global daily upstream budget. Any new
   Worker endpoint needs equivalent guards, so a leaked bundle constant can
   never become a billing drain. Key rotation: ship the app with the new
   value first, then update the Worker secret.
9. **The Worker stores no portfolio data.** KV holds a symbol-keyed price
   cache, a SHA-256-hashed device throttle, and a flat symbol registry -
   nothing associates a device with its symbols. Never add logging,
   analytics, or storage that would; the promise is "only ticker symbols
   leave your phone, never who you are."
10. **Minimal public surface.** Custom domain only (`workers_dev = false`,
    `preview_urls = false`); never ship the app against a workers.dev URL.
    KV namespace ids and route patterns in wrangler.toml are identifiers,
    not secrets (fine to commit); Cloudflare account tokens are secrets
    (use `wrangler login`, never commit tokens or CI credentials).

Load-bearing decisions here: `docs/agents/map/decisions-worker.md`.
