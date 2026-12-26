# A Year of Us — Sound Studio API & Environment Setup Guide

**Version:** 3.4.0  
**Cost Policy:** Core Sound Studio features work at **$0/month** using free-tier APIs, open-source tools, and browser-native Web Audio processing.

---

## 1. Environment Variables (`.env`)

Copy `.env.example` to `.env` on the server (never commit `.env` and never prefix secrets with `VITE_`):

```env
# Optional: Official YouTube Data API v3 (Free Tier — 10,000 quota units/day)
YOUTUBE_DATA_API_KEY=your_server_side_youtube_data_v3_key

# Legacy alias automatically checked if YOUTUBE_DATA_API_KEY is unset:
# YOUTUBE_API_KEY=

# Optional: Discovery response cache TTL in milliseconds (default: 15 minutes)
MUSIC_CACHE_TTL_MS=900000
```

### What works with ZERO API keys configured?
- All 14 verified first-party Licensed Studio Music themes
- All 16 built-in Original Sound Effects + 10 curated collections
- **AI Music Import** workflow via free external ACE-Step 1.5 (`https://acemusic.ai`) + 10 prompt templates
- **My Audio** private local imports (MP3, WAV, M4A, AAC, OGG, WebM, FLAC)
- **Extract Audio from My Video** (Browser Web Worker WAV + local open-source FFmpeg MP3/WAV/M4A)
- **Audio Studio** (trimming, fading, start offset, Web Worker WAV export)
- **Original Procedural Sound Effects Generator** (8 Web Audio DSP templates)
- **Wrapped Studio** soundtrack syncing, narration ducking, scene cues, and rights-gated video export
- Apple Music Public RSS regional charts (no API key required)

---

## 2. Enabling Official YouTube Data API v3 (Free Tier)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create a project.
2. Navigate to **APIs & Services → Library** and enable **YouTube Data API v3**.
3. Navigate to **APIs & Services → Credentials** and create an **API Key**.
4. Restrict the API Key to **YouTube Data API v3** only (and server IP if deployed on a static host).
5. Add `YOUTUBE_DATA_API_KEY=...` to your server environment and restart the server.
6. Verify `/api/music/status` reports `configured: true` and `available: true` for YouTube Data API v3.

---

## 3. Open-Source FFmpeg for Local Video-to-Audio Extraction

- **WAV extraction** runs natively in the browser using Web Audio + `wavEncoderWorker.ts` whenever the browser can decode the user's video container.
- **MP3 and M4A extraction** (and fallback for containers the browser cannot decode) uses open-source `ffmpeg` and `ffprobe` on the Node server via safe `execFile` (zero shell invocation).
- On Debian/Ubuntu containers: `apt-get install -y ffmpeg` (verified present at `/usr/bin/ffmpeg` v4.4.2 with `libmp3lame`, `aac`, and `pcm_s16le`).
- Health check endpoint: `GET /api/audio/extract/status` reports FFmpeg availability, version string, and supported output formats.

---

## 4. Backend Endpoints Summary

| Method & Route | Purpose | Rate Limit / Guard |
| :--- | :--- | :--- |
| `GET /api/health` | Reports server health, `freeFirstMode: true`, and `ffmpegExtractionAvailable`. | Public |
| `GET /api/music/status` | Discovery providers configuration status & supported regions (`NG` default). | Rate-limited |
| `GET /api/music/charts?region=NG&limit=15` | Official YouTube Data API v3 popular music + Apple RSS regional charts. | 60 req / 15m + TTL cache |
| `GET /api/music/search?q=...&region=NG` | Official YouTube Data API v3 embeddable music video search. | 60 req / 15m + TTL cache |
| `GET /api/music/youtube/video/:videoId` | Metadata & embeddability check for a single 11-char YouTube video ID. | Strict regex validation |
| `POST /api/music/validate-export` | Server-side 5-state licence lifecycle & export rights validation + attribution check. | Strict rights gate |
| `GET /api/audio/extract/status` | Reports open-source FFmpeg/FFprobe availability and limits (60 MB / 20 min). | Public |
| `POST /api/audio/extract-from-video` | Extracts MP3/WAV/M4A from an explicitly uploaded local user video file. | 12 req / 15m, magic-byte & audio-stream check |
