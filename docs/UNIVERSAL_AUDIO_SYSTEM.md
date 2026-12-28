# A Year of Us — Universal Audio Search, Rights Validation & Authorised Acquisition

## Architecture Overview

The Sound Studio integrates a provider-independent audio search, independent licence validation, and authorised acquisition pipeline designed around the flow:

**Search → Discover → Preview → Confirm → Acquire → Save (IndexedDB) → Use in Wrapped Studio.**

No SaveFrom.net automation, scraping, unofficial downloaders, or generic arbitrary-URL download proxies exist anywhere in the codebase.

## Provider Integrations & Commercial Terms

| Provider | Role | Official API | Default Status | Commercial & Licence Policy |
| :--- | :--- | :--- | :--- | :--- |
| **Openverse Audio** | Primary search | `https://api.openverse.org/v1/audio/` | Enabled (Free) | Independent licence check on every item; never assumes Openverse verified individual licences. |
| **Wikimedia Commons** | Secondary search | `https://commons.wikimedia.org/w/api.php` | Enabled (Free) | Parses MediaWiki `extmetadata` & file descriptions before approval. |
| **Freesound** | Optional SFX adapter | `https://freesound.org/apiv2/` | **Disabled by default** | Freesound free API keys are **non-commercial only**. Remains disabled until `FREESOUND_API_KEY` AND `FREESOUND_COMMERCIAL_APPROVED=true` are explicitly configured. Never rotates multiple API keys. |
| **YouTube Data API v3** | Discovery & visible preview only | `https://www.googleapis.com/youtube/v3/` | Optional (`YOUTUBE_DATA_API_KEY`) | Strict separate TypeScript type (`YouTubeDiscoveryEntry`). Previewed only via the official visible YouTube IFrame Player. Never downloaded, extracted, or attached to Wrapped exports. |
| **Built-in Originals & My Audio** | Local-first verified assets | Local browser / IndexedDB | Enabled (Free) | Local user files, local video extractions, and AI imports stay on-device by default. |

## Central Rights Validation Policy (`src/lib/sound/licencePolicyEngine.ts`)

Every item tracks Composition rights, Master recording rights, Web playback, Editing & modification, Audiovisual sync, User-generated exports, Commercial use, Territories, Attribution, Validity dates, and In-app distribution separately:

- **CC0**: Eligible after source verification.
- **Public Domain (`PD`)**: Eligible only after confirming **both** composition and sound recording public-domain status.
- **CC BY**: Eligible with required creator attribution preserved in metadata and export credits.
- **CC BY-SA**: Requires explicit manual review of ShareAlike obligations before acquisition/export.
- **CC BY-NC**: Blocked from commercial use; allowed only for personal, non-commercial storytelling when explicitly confirmed.
- **CC BY-ND**: Blocked from editing, trimming, adaptation, and Wrapped export workflows unless specific written permission permits it.
- **Unknown**: Blocked from acquisition and export.

Rights are re-verified on both client and server at Wrapped export time (`/api/music/validate-export` and `src/lib/sound/audioExportAdapter.ts`). When an audio asset is blocked, the specific restriction is explained and eligible verified alternatives are suggested.

## Security & Privacy Safeguards

- **Zero Arbitrary-URL Proxy (SSRF Protection)**: `POST /api/audio/universal/acquire` accepts only `(provider, providerItemId)` and fetches authoritative metadata directly from the official provider API. Download URLs are restricted to HTTPS on strictly allowlisted provider hosts, blocking loopback, private RFC1918 networks, link-local metadata IPs, `savefrom.net`, and YouTube download domains. Manual redirects are capped at 2 hops with every redirect target re-validated.
- **Binary Audio Signature Validation**: Both server (`hasValidAudioMagicBytes`) and client (`validateAudioUpload`) verify real audio magic headers (MP3/ID3, WAV/RIFF, OGG, FLAC, M4A/MP4, WebM, AAC) and reject HTML, scripts, SVG, or oversized files (> 25 MB).
- **Duplicate Prevention & Audit Trail**: SHA-256 checksums prevent duplicate blobs in IndexedDB, and every acquisition or block logs an immutable `RightsAuditRecord` in local workspace state.
- **Rate Limiting & Caching**: Per-IP sliding-window rate limiters guard search (30 req/min) and acquisition (10 req/min), backed by TTL response caching (10 minutes).
- **Local-First Storage**: Acquired and user-imported audio stays in browser IndexedDB on the user's device unless explicitly backed up or synced with consent.

## Provider Availability States

Every provider adapter exposes one standardized state via `GET /api/audio/universal/status`, `GET /api/music/status`, and `GET /api/audio/providers/health`:

| State | Meaning |
| :--- | :--- |
| `available` | Ready and serving live results |
| `not_configured` | Optional server credentials (e.g., `YOUTUBE_DATA_API_KEY`) are not set |
| `rate_limited` | Provider quota or HTTP 429 rate limit reached; cooling down automatically |
| `temporarily_unavailable` | Timeout, network error, or upstream 5xx / busy response |
| `disabled` | Intentionally disabled by configuration or disabled API service |
| `requires_authorization` | Invalid credentials, IP/key restriction failure, or commercial API approval required |

- **Openverse Pagination**: Supports `page` parameter (clamped `1..20`), returning `page`, `pageCount`, and `hasNextPage` with Previous/Next controls inside the Openverse bucket.
- **Wikimedia Commons Uncertain Licences**: Items missing a parsed `LicenseShortName`, using `CUSTOM` licences, or lacking a licence URL for non-CC0/PD records are explicitly flagged as `manual-review-required` (`requiresManualReview: true`).
- **YouTube Fallback**: When `YOUTUBE_DATA_API_KEY` is missing or unavailable, discovery never errors out. Users get a **Search directly on YouTube** link button (properly URL-encoded) and an inline **Paste YouTube video URL** form that validates the ID and opens the official visible YouTube IFrame Player. See `docs/YOUTUBE_API_SETUP.md` for optional server setup.
- **Health Endpoint**: `GET /api/audio/providers/health` returns safe configuration status for every provider (`Cache-Control: no-store`) with zero secret values exposed.

## Cost & Free-Usage Policy

- Core search (Openverse + Wikimedia Commons), built-in studio originals, Web Audio playback/editing, and IndexedDB storage require **$0 in paid music subscriptions**.
- Optional quotas: YouTube Data API v3 uses Google's free quota tier; Openverse anonymous access is free with rate limits; Freesound requires a separate commercial agreement before enabling in commercial deployments.
- Hosting bandwidth and optional cloud storage scale only with explicit user cloud uploads or server-hosted links.

