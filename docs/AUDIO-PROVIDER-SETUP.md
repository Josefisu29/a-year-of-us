# Audio Provider Setup & Environment Configuration

**Project:** A Year of Us (*An experience by The TechSpace*)

All online audio discovery works **out of the box with zero API keys required** using anonymous Openverse Audio API access and the Wikimedia Commons MediaWiki Action API.

---

## 1. Environment Variables (`.env.example`)

All provider variables are **server-side only** (read exclusively in `server/`). Never prefix secrets with `VITE_`.

```bash
# Master toggle & limits for /api/audio/* discovery routes
AUDIO_SEARCH_ENABLED=true
AUDIO_SEARCH_TIMEOUT_MS=8000
AUDIO_DEFAULT_PAGE_SIZE=12
AUDIO_CACHE_TTL_MS=300000

# Openverse Audio API (works anonymously by default; OAuth2 optional)
OPENVERSE_ENABLED=true
OPENVERSE_API_BASE=https://api.openverse.org/v1
OPENVERSE_AUTH_ENABLED=false
OPENVERSE_CLIENT_ID=
OPENVERSE_CLIENT_SECRET=

# Wikimedia Commons MediaWiki Action API (anonymous public API)
WIKIMEDIA_ENABLED=true
WIKIMEDIA_API_BASE=https://commons.wikimedia.org/w/api.php
WIKIMEDIA_USER_AGENT=AYearOfUsSoundStudio/5.0 (https://ayearofus.app; audio-discovery@thetechspace.org)
```

---

## 2. Optional Openverse OAuth2 Upgrade

By default (`OPENVERSE_AUTH_ENABLED=false`), Openverse queries run anonymously against `https://api.openverse.org/v1/audio/` with `filter_dead=true`.

If you need higher rate limits in production:
1. Register an OAuth application with Openverse (`https://api.openverse.org/v1/auth_tokens/register/`).
2. Set the following **server-side** environment variables on your host:
   - `OPENVERSE_AUTH_ENABLED=true`
   - `OPENVERSE_CLIENT_ID=<your-client-id>`
   - `OPENVERSE_CLIENT_SECRET=<your-client-secret>`
3. Restart the Node/Express server (`server.ts`).

`server/services/openverse-auth.service.ts` requests a `client_credentials` bearer token on demand, caches it in server memory until near expiry, refreshes automatically, and falls back gracefully to anonymous mode if credentials are missing or invalid. Secrets are never returned by `/api/audio/providers/openverse/status` and are redacted from error messages.

---

## 3. Wikimedia Commons Best-Practice Configuration

Wikimedia requires a descriptive `User-Agent` header identifying the application and a contact URL/email.
- Customize `WIKIMEDIA_USER_AGENT` before public production deployment.
- The server adapter automatically sends `format=json`, `formatversion=2`, `maxlag=5`, and `gsrnamespace=6`, caches responses in memory (`AUDIO_CACHE_TTL_MS`), and retries with a lighter `intitle:` CirrusSearch query if Wikimedia returns `cirrussearch-too-busy-error`.

---

## 4. Verifying Provider Health

Run against a running server (`http://localhost:3000` locally):
- `GET /api/audio/providers` — Returns safe status for `techspace`, `local`, `openverse`, and `wikimedia`.
- `GET /api/audio/providers/openverse/status` — Confirms anonymous vs authenticated mode and token cache state without exposing credentials.
- `GET /api/audio/providers/wikimedia/status` — Confirms Wikimedia Commons adapter readiness.
- `GET /api/audio/search?q=piano&providers=openverse,wikimedia` — Executes a live multi-provider search.
