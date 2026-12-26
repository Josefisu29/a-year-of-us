# Sound Studio Official API Reference

**Backend Gateway:** `/server.ts` + `/server/musicDiscoveryService.ts`  
**Frontend Client:** `/src/lib/sound/musicDiscoveryService.ts` + `/src/components/YouTubePreviewPlayer.tsx`

---

## 1. Environment Variables (Server-Only)

Never expose API keys in browser bundles (`VITE_*`) or prompt for keys in the UI.

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `YOUTUBE_API_KEY` | Optional | *(unset)* | Official YouTube Data API v3 key for live YouTube search, video metadata, and regional Most Popular Music Videos charts. |
| `MUSIC_CACHE_TTL_MS` | Optional | `900000` (15 min) | Server-side TTL cache duration for discovery responses. |

When `YOUTUBE_API_KEY` is unset:
- Apple Music Public RSS regional charts remain active.
- Direct visible YouTube embeds (`youtube-nocookie.com/embed/{videoId}`) remain functional.
- YouTube Data API v3 endpoints return structured `{ available: false, unavailableReason }` responses with **zero fabricated rankings**.

---

## 2. Backend HTTP Endpoints

All `/api/music/*` routes enforce per-IP sliding-window rate limiting, strict parameter validation, and response caching.

### `GET /api/music/status`
Returns configured providers, supported regions (17 territories, default `NG`), and current cache count. Never returns secrets.

### `GET /api/music/charts?region=NG&provider=all&limit=15`
- **`region`**: ISO-3166 region code validated against `SUPPORTED_MUSIC_REGIONS` (default `NG`).
- **`provider`**: `all` | `youtube` | `apple` (default `all`).
- **`limit`**: Bounded integer `1..25` (default `15`).
- **Upstream APIs**:
  1. YouTube Data API v3: `GET https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics,status&chart=mostPopular&videoCategoryId=10&regionCode={region}&maxResults={limit}` (filtered strictly to `status.embeddable === true`).
  2. Apple Marketing Tools Public RSS: `GET https://rss.marketingtools.apple.com/api/v2/{storefront}/music/most-played/{limit}/songs.json`.

### `GET /api/music/search?q=<query>&region=NG&limit=12`
- Validates query length (`2..100` chars), region code, and limit (`1..20`).
- Calls YouTube Data API v3 `search.list` (`type=video`, `videoCategoryId=10`, `videoEmbeddable=true`, `safeSearch=moderate`) followed by `videos.list` for duration/status verification.

### `GET /api/music/video/:videoId`
- Strictly validates 11-character YouTube video IDs (`^[A-Za-z0-9_-]{11}$`).
- Checks `status.embeddable === true` before returning track metadata.

### `POST /api/music/validate-export`
- Accepts an `AudioExportRequest` payload (`projectId`, `projectTitle`, `regionCode`, `outputFormat`, `mix`).
- Rejects any `youtube-discovery` or `public-chart-discovery` source, expired licences, restricted territories, missing audiovisual sync/export flags, or unconfirmed `user-local` audio.
- Returns `{ allowed: boolean, reasons: string[], warnings: string[], verifiedAssetIds: string[] }`.

---

## 3. Official Visible YouTube IFrame Player Requirements

Implemented in `src/components/YouTubePreviewPlayer.tsx`:
- Uses `https://www.youtube-nocookie.com/embed/{videoId}?rel=0&modestbranding=1&playsinline=1&enablejsapi=0`.
- Server sends `Referrer-Policy: strict-origin-when-cross-origin` so official YouTube embeds authenticate referrer context properly without Error 153.
- Player is always rendered in an unobstructed visible 16:9 container with full standard YouTube controls (`allowFullScreen`).
- Opening any YouTube preview automatically calls `audioPlaybackService.pause()` so local audio never overlaps YouTube audio.
- Displays direct attribution links to **YouTube Music** and **YouTube** plus the explicit *Licensing & Export Boundary* notice.
