# YTMusicAPI Research Analysis & Replacement Architecture

**Reference Material:** `ytmusicapi-main.zip` (research reference only — **not** integrated into production)  
**Target Application:** A Year of Us — Sound Studio (v3.3.0)

---

## 1. Purpose of the Analysis

`ytmusicapi` is an unofficial Python library that emulates internal YouTube Music web requests. A Year of Us studied only its public discovery domain concepts to design an original, compliant TypeScript/Express music discovery and soundtrack architecture.

---

## 2. Reference Files Studied (Concepts Only)

### High-Priority Discovery Concepts
| Reference File | Concept Extracted for A Year of Us |
| :--- | :--- |
| `README.rst` | Scope of public music discovery vs. unsupported/unofficial runtime limitations. |
| `docs/source/index.rst` | Unofficial API status and maintenance/policy disclaimers. |
| `ytmusicapi/ytmusic.py` | High-level modular separation of discovery capabilities (reimplemented as clean TypeScript adapters). |
| `ytmusicapi/mixins/search.py` | Music search filtering, query normalization, and structured track/artist result models. |
| `ytmusicapi/mixins/charts.py` | Territory-aware regional music chart browsing, including **Nigeria (`NG`)** as default region. |
| `ytmusicapi/mixins/explore.py` | Trending shelves, genre/mood discovery, and curated shelf organization. |
| `ytmusicapi/mixins/browsing.py` | Canonical metadata fields for tracks, artists, albums, thumbnails, and durations. |

### Secondary Structural References
- `ytmusicapi/parsers/` — Informed defensive field extraction and fallback handling for optional upstream metadata.
- Country-code handling referenced by `charts.py` — Informed the explicit 17-region allowlist (`SUPPORTED_MUSIC_REGIONS`) in `server/musicDiscoveryService.ts`.

---

## 3. Strictly Excluded Modules & Practices

The following `ytmusicapi` areas are **permanently excluded** from A Year of Us:

| Excluded Module / Pattern | Reason for Exclusion |
| :--- | :--- |
| `ytmusicapi/auth/browser.py` | Relies on captured browser headers, session cookies, and `SAPISID` secrets. |
| `ytmusicapi/auth/oauth/` | Requests unnecessary personal YouTube account authorization for public discovery. |
| `ytmusicapi/mixins/library.py` | Accesses private user likes, listening history, and subscriptions. |
| `ytmusicapi/mixins/playlists.py` | Mutates personal YouTube Music playlists. |
| `ytmusicapi/mixins/uploads.py` | Uploads files to a personal YouTube Music account. |
| `ytmusicapi/mixins/podcasts.py` | Out of scope for personal storytelling soundtracks. |
| `ytmusicapi/mixins/watch.py` | Internal playback queue scraping; not a licensed playback engine. |
| `get_song()` stream URLs | Exposes temporary stream URLs that violate YouTube Terms of Service if extracted or mixed into exported videos. |

---

## 4. Compliant Replacement Mapping in A Year of Us

| Discovery Need | Compliant A Year of Us Implementation |
| :--- | :--- |
| Regional Charts (incl. `NG`) | `GET /api/music/charts` → Official YouTube Data API v3 (`videos.list`, `chart=mostPopular`, `videoCategoryId=10`) + Apple Music Public RSS Charts. |
| Music Video Search | `GET /api/music/search` → Official YouTube Data API v3 (`search.list`, `type=video`, `videoCategoryId=10`, `videoEmbeddable=true`). |
| Video Metadata Lookup | `GET /api/music/video/:videoId` → Official YouTube Data API v3 (`videos.list`) validating embeddability. |
| Music Preview Playback | `YouTubePreviewPlayer.tsx` → Visible 16:9 `youtube-nocookie.com/embed/{videoId}` IFrame with standard YouTube controls and external links. |
| Background Music & Video Export | Separate **Licensed Music** (14 studio compositions), **Original Sounds** (16 SFX), and rights-confirmed private **My Audio** mixed locally via `OfflineAudioContext` into WebCodecs MP4 exports. |
