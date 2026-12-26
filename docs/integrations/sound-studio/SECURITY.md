# A Year of Us — Sound Studio Security & Privacy Specification

**Version:** 3.4.0

---

## 1. Threat Model & Implemented Controls

| Risk Area | Safeguard Implemented | Verification |
| :--- | :--- | :--- |
| **API Key Leakage** | `YOUTUBE_DATA_API_KEY` (and legacy `YOUTUBE_API_KEY`) is read exclusively in `server/musicDiscoveryService.ts`. Zero `VITE_` exposure; client calls `/api/music/*` proxy routes only. | Verified by codebase inspection & `tests/free-sound-studio.test.ts`. |
| **Command Injection in FFmpeg** | `server/ffmpegAudioExtractor.ts` invokes `ffprobe` and `ffmpeg` strictly via `child_process.execFile` with fixed argument arrays — zero shell interpolation, zero user-controlled CLI flags or filenames passed into commands. | Verified in `server/ffmpegAudioExtractor.ts` & automated extraction test. |
| **Spoofed Uploads / Malicious Files** | Both audio uploads (`audioMetadataService.ts`) and video uploads (`ffmpegAudioExtractor.ts`) validate MIME allowlists, size limits (30 MB audio / 60 MB video), and binary magic-byte signatures (`ftyp`, `EBML`, `ID3`, `RIFF/WAVE`, `OggS`, `fLaC`). | Verified by spoofed-signature rejection tests (`400 INVALID_VIDEO_SIGNATURE`). |
| **Silent / Corrupt / Oversized Videos** | `ffprobe` verifies an active audio stream before transcoding (rejects silent videos with `422 NO_AUDIO_STREAM`), enforces 60 MB size and 20-minute duration ceilings, and applies timeouts (`15s` probe / `60s` extract). | Verified with synthetic silent MP4 test (`422 NO_AUDIO_STREAM`). |
| **Server Temp File Persistence** | Every FFmpeg extraction creates an isolated `fs.mkdtemp` directory and deletes it unconditionally inside a `finally` block. Extracted audio is returned once to the browser and stored privately in IndexedDB. | Verified in `server/ffmpegAudioExtractor.ts`. |
| **YouTube ToS & Copyright Abuse** | Zero `ytmusicapi` code, zero cookies/SAPISID/OAuth harvesting, zero YouTube URL downloader, zero hidden IFrames, and hard client + server blocks rejecting discovery sources from export. | Verified in `tests/sound-studio.test.ts` & `tests/free-sound-studio.test.ts`. |
| **Abuse / Quota Exhaustion** | In-memory TTL response caching (default 15 minutes) and sliding-window per-IP rate limiting (`60 req / 15m` for discovery, `12 req / 15m` for FFmpeg extraction). | Verified in `server/musicDiscoveryService.ts` & `server/ffmpegAudioExtractor.ts`. |
| **Rights Bypass on Export** | Server endpoint `POST /api/music/validate-export` independently re-validates source classification, 5-state lifecycle (`pending`, `approved`, `restricted`, `expired`, `revoked`), territory, expiry, and trim ranges before video export. | Verified in `tests/free-sound-studio.test.ts`. |

---

## 2. Privacy Guarantees

- Personal audio files, imported ACE-Step 1.5 AI tracks, extracted video audio, trimmed WAVs, and procedural sound effects remain **local-first in browser IndexedDB** (`privateLocalOnly: true`).
- YouTube previews load exclusively from the privacy-enhanced `https://www.youtube-nocookie.com/embed/{videoId}` domain after validating the 11-character video ID.
- User rights declarations are stored transparently in local workspace metadata and never misrepresent legal ownership of third-party works.
