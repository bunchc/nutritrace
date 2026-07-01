# NutriTrace — Claude Code Instructions

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Svelte 5, Vite 6, svelte-spa-router, svelte-i18n |
| Mobile | Capacitor 8 (Android), CapacitorHttp, capacitor-community/sqlite |
| Backend | Express 5, better-sqlite3, DuckDB, JWT, OIDC |
| PWA | vite-plugin-pwa + Workbox |
| CI/CD | GitHub Actions → Docker multi-arch (amd64 + arm64) → GHCR |

## Build & Run

```bash
# Frontend dev (proxies /api → localhost:3001)
npm run dev

# Backend dev
cd server && npm run dev

# Production build (same bundle for web + Android)
npm run build

# Android (after build)
npx cap sync android && npx cap open android

# Docker stack
docker compose up
```

No lint command configured. No test suite.

## Project Structure

```
src/
  App.svelte        — router, auth gate, layout shell
  routes/           — page-level components (hash SPA routing)
  components/       — domain-bucketed UI (ai/, diary/, foods/, layout/, ui/)
  stores/           — Svelte writable stores (auth, diary, settings, fasting, activity)
  lib/              — utilities and adapters
    platform.js     — isNative flag, apiUrl() — read first for any network/storage work
    db.js           — IndexedDB (web/PWA)
    db-native.js    — SQLite via Capacitor (Android)
    api.js          — Open Food Facts calls
    sync.js         — bidirectional native ↔ server sync
  i18n/             — svelte-i18n locale files
server/
  index.js          — Express entry, middleware wiring
  db.js             — better-sqlite3 + DuckDB
  routes/           — one file per domain
  middleware/       — auth (JWT), CSRF, rate-limit
android/            — Capacitor Android project
```

## Conventions

- **Naming**: PascalCase components, camelCase functions/stores, kebab-case filenames
- **State**: Svelte writable stores only — no external state library
- **Network**: `fetch` (web) / `CapacitorHttp` (native), JWT Bearer token; see `platform.js`
- **Storage**: IndexedDB (web) vs SQLite (native) — same schema, branched in `platform.js`
- **Language**: JavaScript (not TypeScript at runtime)
- **i18n**: all user-visible strings go through `svelte-i18n`; add keys to `src/i18n/`

## Key Rules

- `src/lib/platform.js` is the single source of truth for native vs web. Check it before adding any network or storage call.
- Schema changes must be applied in **both** `src/lib/db.js` (IndexedDB) and `src/lib/db-native.js` (SQLite).
- The Vite build output is identical for web and Android — platform branching is runtime-only.
- `OFF_LOCAL_ONLY=1` on the server routes native Android through the server proxy (see `src/lib/api.js`).

## Git Conventions

Commit style: `scope: description` or `release: v1.0.0-rc.XX — summary`  
CI builds and pushes Docker image to GHCR on every push to `main`.

## Server Environment Variables

Key vars (set in `server/.env` or Docker Compose):
- `PORT` — defaults to 3001
- `OFF_LOCAL_ONLY` — route OFF API through local mirror
- SMTP, AI provider, OIDC — seeded via `seedSmtpFromEnv`, `seedAiFromEnv`, `seedOidcFromEnv`
