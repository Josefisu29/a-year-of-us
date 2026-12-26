# A Year of Us — Free-First Sound Studio Architecture

**Project:** A Year of Us (An experience by The TechSpace)  
**Version:** 3.4.0  
**Architecture Mode:** Free-First, Local-First, Open-Source & Browser-Native

---

## 1. Non-Negotiable Cost & Compliance Principles

1. **Zero Mandatory Paid APIs:** No Google Lyria, no paid Gemini music subscription, no paid ACE Music developer API, no paid audio-processing APIs, and no paid cloud media storage are required for core Sound Studio functionality.
2. **Official Discovery Only:** Music discovery uses the official free-tier YouTube Data API v3 (`YOUTUBE_DATA_API_KEY`, server-side only) and Apple Music Public RSS regional charts. `ytmusicapi` is never embedded, replicated, or scraped.
3. **Strict Separation of Discovery vs Exportable Audio:** Discovered YouTube/chart tracks play exclusively inside the visible official YouTube IFrame Player (`youtube-nocookie.com/embed/{videoId}`) and can never enter Wrapped video exports.
4. **Local-First Private Storage:** Personal audio uploads, imported ACE-Step 1.5 AI tracks, extracted local video audio, edited WAV exports, and procedural sound effects are stored privately in the user's browser IndexedDB (`mediaStore.ts`) with zero automatic cloud upload.

---

## 2. Five Primary Sound Studio Sections

| Section | UI Component | Key Capabilities |
| :--- | :--- | :--- |
| **1. Discover** | `SoundStudio.tsx` + `YouTubePreviewPlayer.tsx` | Territory switcher (Nigeria `NG` default + African & Global markets), official YouTube Data API v3 search, live regional popular music charts, Apple Music Public RSS charts, and visible official YouTube IFrame Player inline preview. |
| **2. AI Music Import** | `AiMusicImportPanel.tsx` + `aiMusicProvider.ts` | Free external **ACE-Step 1.5** (`https://acemusic.ai`) generation workflow, 10 copyable storytelling prompt templates, local MP3/WAV import with provenance (`generationModel`, `generationDate`, commercial-terms status, rights confirmation), and a disabled-by-default self-hosted open-source provider adapter slot. |
| **3. Sound Library** | `SoundStudio.tsx` + `licensedAudioService.ts` + `originalSoundService.ts` | 14 verified first-party studio compositions, 16 built-in original sound effects, 10 curated collections + custom collections, favourites, and full 5-state licence & rights inspection modal. |
| **4. My Audio** | `SoundStudio.tsx` + `localVideoAudioExtractor.ts` + `ffmpegAudioExtractor.ts` | Private IndexedDB audio upload (MP3/WAV/M4A/AAC/OGG/WebM/FLAC up to 30 MB with magic-byte checks) plus **Extract Audio from My Video** (user-owned local MP4/MOV/WebM/M4V/MKV up to 60 MB via browser Web Worker or local open-source FFmpeg). |
| **5. Audio Studio** | `AudioStudioPanel.tsx` + `wavEncoderWorker.ts` + `proceduralSfxGenerator.ts` | Interactive browser track editor (visual timeline, Play/Pause/Stop/Seek, Trim Start/End, Story Start Offset, Volume, Fade-in/out, non-blocking Web Worker WAV export, Apply to Wrapped) plus **Original Procedural Sound Effects Generator** (8 Web Audio DSP effect types). |

---

## 3. Data & Audio Processing Pipeline

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Browser (React + Vite)                          │
│                                                                         │
│  [Discover] ───────► /api/music/charts & /api/music/search              │
│       └────────────► Visible youtube-nocookie.com IFrame Player         │
│                                                                         │
│  [AI Music Import] ► External https://acemusic.ai (ACE-Step 1.5)        │
│       └────────────► Local MP3/WAV Import ─► Magic-Byte Check ─► IDB    │
│                                                                         │
│  [My Audio] ───────► Local Audio Upload ───► Magic-Byte Check ─► IDB    │
│       └────────────► Local Video File ──┬──► Web Audio + Web Worker WAV │
│                                         └──► POST /api/audio/extract... │
│                                                                         │
│  [Audio Studio] ───► Web Audio Preview + wavEncoderWorker.ts ─► WAV/IDB │
│       └────────────► proceduralSfxGenerator.ts (8 DSP types) ─► WAV/IDB │
│                                                                         │
│  [Wrapped Studio] ─► StorySoundtrackPanel.tsx (trim/offset/ducking/SFX) │
│       └────────────► POST /api/music/validate-export ─► Mp4ExportPanel  │
└─────────────────────────────────────────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      Node / Express Backend (server.ts)                 │
│                                                                         │
│  • server/musicDiscoveryService.ts (YouTube Data API v3 + Apple RSS,    │
│    in-memory TTL cache, sliding-window rate limiter, export rights gate)│
│  • server/ffmpegAudioExtractor.ts (execFile ffprobe + ffmpeg, magic-    │
│    byte checks, 60 MB & 20 min caps, isolated mkdtemp cleanup)          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Key Source Modules

- **Types:** `src/types/soundStudio.ts` (`LicenceLifecycleState`, `AudioAsset`, `AudioLicence`, `SoundtrackSelection`, `PendingSoundtrackApply`)
- **Rights & Lifecycle:** `src/lib/sound/audioRightsService.ts`, `src/lib/sound/audioExportAdapter.ts`
- **AI Workflow:** `src/lib/sound/aiMusicProvider.ts`, `src/components/AiMusicImportPanel.tsx`
- **Browser Audio & Workers:** `src/lib/sound/wavEncoderWorker.ts`, `src/lib/sound/localVideoAudioExtractor.ts`, `src/lib/sound/proceduralSfxGenerator.ts`, `src/components/AudioStudioPanel.tsx`
- **Library & Playback:** `src/lib/sound/audioLibraryService.ts`, `src/lib/sound/audioPlaybackService.ts`, `src/lib/sound/soundtrackEditorService.ts`
- **Wrapped Integration:** `src/components/StorySoundtrackPanel.tsx`, `src/components/Mp4ExportPanel.tsx`, `src/components/WrappedStudio.tsx`
- **Backend Services:** `server/musicDiscoveryService.ts`, `server/ffmpegAudioExtractor.ts`, `server.ts`
