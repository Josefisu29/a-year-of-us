# Sound Studio Security, Privacy & Copyright Requirements

**Applies to:** A Year of Us v3.3.0 Sound Studio & Wrapped Studio Export Pipeline

---

## 1. Credential & API Key Protection
- `YOUTUBE_API_KEY` is read exclusively in server-side Node code (`server/musicDiscoveryService.ts`).
- No client environment variables (`VITE_YOUTUBE_*`) or browser UI inputs for YouTube API keys are permitted.
- Never request, store, or process browser cookies, `browser.json`, `SAPISID` values, or personal YouTube OAuth tokens for public music discovery.
- `/api/music/status` and `/api/health` report boolean configuration status only (`configured: boolean`) and never echo keys or raw upstream error payloads containing secrets.

---

## 2. Abuse Prevention & Input Validation
- **Per-IP Rate Limiting:** All `/api/music/*` routes use `SlidingWindowRateLimiter` to protect server quotas against abusive burst traffic.
- **Strict Parameter Allowlists:**
  - `region` must match an entry in `SUPPORTED_MUSIC_REGIONS`.
  - `videoId` must strictly match `^[A-Za-z0-9_-]{11}$`.
  - `q` (search query) is sanitized and bounded (`2..100` characters).
  - `limit` is clamped to safe bounds (`1..25` for charts, `1..20` for search).
- **Safe Embed Policy:** Only `https://www.youtube-nocookie.com/embed/{videoId}` URLs generated from validated 11-character IDs are rendered inside iframes, with `Referrer-Policy: strict-origin-when-cross-origin` and standard user-visible controls.

---

## 3. Private Local User Audio (*My Audio*)
- **Local-First Privacy:** Imported files are stored privately inside the user's browser IndexedDB media blob store (`privateLocalOnly: true`) and never uploaded automatically to any third-party service.
- **Upload Validation (`src/lib/mediaStore.ts` + `src/lib/sound/audioMetadataService.ts`):**
  - Enforces a 30 MB file-size ceiling and an allowlist of audio MIME types (`audio/mpeg`, `audio/wav`, `audio/x-wav`, `audio/mp4`, `audio/x-m4a`, `audio/ogg`, `audio/webm`, `audio/flac`, `audio/aac`).
  - Validates binary **magic-byte file headers** (`ID3` / MPEG frame sync, `RIFF....WAVE`, `OggS`, `ftyp`, `fLaC`, EBML/WebM) to reject spoofed or renamed non-audio files.
- **Delete Safety:** Audio assets currently attached to a Wrapped project are protected from accidental deletion until detached.

---

## 4. Copyright & Video Export Rights Enforcement
- **No Stream Extraction:** A Year of Us never downloads, proxies, records, or extracts audio streams from YouTube videos.
- **Dual-Layer Rights Gate:** Before `mp4Renderer.ts` renders a video with audio, both `validateAudioExportMix()` (client) and `POST /api/music/validate-export` (server) verify:
  1. Source is **never** `youtube-discovery` or `public-chart-discovery`.
  2. Licensed and original tracks have `audiovisualSync === true`, `userGeneratedExport === true`, non-expired licence dates, and matching territory rights (`GLOBAL` or requested region).
  3. User-local tracks have explicit `userRightsConfirmed === true`.
- Any unverified or discovery audio blocks the MP4 export immediately with a clear explanation directing the user to Licensed Music, Original Sounds, or confirmed My Audio.
