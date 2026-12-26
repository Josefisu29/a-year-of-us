# A Year of Us — Sound Studio Architecture & Setup Guide

**Version:** 3.3.0  
**Brand:** A Year of Us — An experience by The TechSpace

---

## 1. Architecture Overview

Sound Studio integrates music discovery, visible official YouTube previews, a verified original licensed music catalogue, original sound effects, private local user audio imports, personal collections, and rights-enforced video export audio mixing directly into A Year of Us.

### Compliance & Safety Boundary (Why `ytmusicapi` Is Not Embedded)
The reference repository `ytmusicapi` is an unofficial Python web-emulation library that relies on internal YouTube web endpoints and browser/OAuth session cookies. In production, embedding unofficial scrapers risks account bans, brittle breakage, and platform policy violations.

A Year of Us instead uses a **100% compliant, server-proxied architecture**:
- **Official YouTube Data API v3** (`videos.list` with `chart=mostPopular`, `videoCategoryId=10`; `search.list` with `videoEmbeddable=true`) authenticated exclusively with a server-side `YOUTUBE_API_KEY`.
- **Apple Music Public RSS Charts** (`rss.marketingtools.apple.com/api/v2/{country}/music/most-played/{limit}/songs.json`) for live territory discovery metadata (defaulting to Nigeria `NG`, with Ghana, South Africa, Kenya, UK, US, Canada, and global territories).
- **Visible Official YouTube IFrame Player** (`youtube-nocookie.com/embed/{videoId}`) with standard YouTube controls, branding, and direct links to YouTube and YouTube Music. No hidden players, no audio stream extraction, and no browser cookie harvesting.
- **Explicit Licensing Separation:** Discovery items are always labelled *Discovery Preview Only — Not Licensed for Export* and are strictly blocked from Wrapped video exports both client-side (`audioRightsService.ts`) and server-side (`POST /api/music/validate-export`).

---

## 2. Backend API Setup

Configure the optional YouTube Data API v3 key in your server environment (never in `VITE_*` browser variables):

```bash
YOUTUBE_API_KEY=your_youtube_data_api_v3_key
MUSIC_CACHE_TTL_MS=900000
```

### Server Endpoints (`/server.ts` + `/server/musicDiscoveryService.ts`)
| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/music/status` | Reports provider availability, supported regions, and cache state (never exposes API keys). |
| `GET /api/music/charts?region=NG&provider=all&limit=15` | Fetches live regional charts with TTL caching and per-IP rate limiting. Never fabricates rankings if unconfigured or unreachable. |
| `GET /api/music/search?q=...&region=NG&limit=12` | Searches embeddable YouTube music videos (`videoCategoryId=10`, `videoEmbeddable=true`, `safeSearch=moderate`). |
| `GET /api/music/video/:videoId` | Validates 11-character YouTube video IDs and returns embeddable metadata. |
| `POST /api/music/validate-export` | Server-side rights verification for `AudioExportRequest` before video rendering. |

---

## 3. Audio Modules & Data Flow

- **Licensed Music (`src/lib/sound/licensedAudioService.ts`)**: 14 original compositions by *The TechSpace Studio* covering all 12 story moods (including *Nigerian Vibes* Afro-Acoustic & Highlife collections), each carrying a complete `AudioLicence` and `AudioRights` record.
- **Original Sound Effects (`src/lib/sound/originalSoundService.ts`)**: 16 original studio sound effects across all 13 categories (Celebration, Birthday, New Year, Cinematic Transitions, Emotional Transitions, Memory Reveal, Camera Shutter, Page Turn, Notifications, Ambient Backgrounds, Intro & Outro, Gratitude & Appreciation, and Short Instrumental Themes).
- **Procedural Audio Synthesis (`src/lib/sound/audioSynthEngine.ts`)**: Synthesizes stereo 44.1 kHz PCM WAV buffers locally on demand so licensed themes and SFX play reliably offline with zero broken external links.
- **My Audio (`src/lib/sound/audioMetadataService.ts` + `src/lib/mediaStore.ts`)**: Imports MP3, WAV, M4A, OGG, WebM, FLAC, and AAC files up to 30 MB, validates magic-byte file headers, extracts real duration/channel metadata, stores files privately in IndexedDB, and requires explicit user rights confirmation before attaching to Wrapped stories.
- **Export Audio Adapter (`src/lib/sound/audioExportAdapter.ts` + `src/lib/mp4Renderer.ts`)**: Validates rights client- and server-side, then mixes soundtrack (with start/end trim, loop, volume, fade-in/out, narration ducking), optional narration, and scene-triggered SFX via `OfflineAudioContext` into stereo 48 kHz AAC audio inside WebCodecs MP4 exports.
