# A Year of Us — Free-First Sound Studio Implementation Progress

**Version:** 3.4.0  
**Last Updated:** 2026-12-26

---

## Feature Checklist & Verification Status

| # | Workstream | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| 1 | Non-Negotiable Free-First Cost Policy (zero Lyria, zero paid ACE API, zero paid audio APIs) | **VERIFIED** | Removed abandoned `server/lyriaSoundtrackService.ts`; `.env.example` requires zero paid music keys; verified in `tests/free-sound-studio.test.ts`. |
| 2 | Official YouTube Data API v3 (`YOUTUBE_DATA_API_KEY` primary + `YOUTUBE_API_KEY` legacy fallback) + Apple RSS Charts | **VERIFIED** | Server-side secret only, `regionCode=NG` default, caching, rate limits, honest unconfigured state without fabricated charts. |
| 3 | Visible Official YouTube IFrame Player (`youtube-nocookie.com`) | **VERIFIED** | Accessible inline inside Discover tab; auto-opens on Preview click; never hidden, never extracts audio. |
| 4 | Free External ACE-Step 1.5 AI Music Workflow + 10 Storytelling Prompt Templates | **VERIFIED** | `AiMusicImportPanel.tsx` + `aiMusicProvider.ts`; 10 copyable templates, provenance & commercial-terms recording, honest external-generator disclosure, disabled-by-default self-hosted slot. |
| 5 | Sound Library (14 Licensed Themes + 16 Built-in SFX + 10 Curated Collections + Custom Collections) | **VERIFIED** | Full 5-state lifecycle & Section 9 rights inspection modal; Trim shortcut into Audio Studio; Apply to Wrapped. |
| 6 | My Audio Private Local Upload + **Extract Audio from My Video** | **VERIFIED** | Local-only file picker (zero YouTube URLs), browser Web Audio + Web Worker WAV path + open-source FFmpeg `/api/audio/extract-from-video` (MP3/WAV/M4A), tested end-to-end with real synthetic MP4 files. |
| 7 | Browser Audio Studio (Timeline Scrubber, Trim, Start Offset, Volume, Fade-in/out, Web Worker WAV Export) | **VERIFIED** | Non-blocking `wavEncoderWorker.ts`; Save to My Audio, Download WAV, or Apply directly to Wrapped with trim/offset/fade overrides. |
| 8 | Original Procedural Web Audio SFX Generator (8 Effect Types) | **VERIFIED** | Synthesizes real stereo 44.1 kHz 16-bit PCM WAV across all 8 templates (`Soft Chime`, `Simple Notification Tone`, `Short Whoosh`, `Gentle Transition`, `Celebration Tone`, `Ambient Pad`, `Memory Reveal`, `Simple Cinematic Impact`); Preview, Download WAV, and Save to IndexedDB. |
| 9 | Section 9 5-State Audio Rights Lifecycle & Server Export Gate | **VERIFIED** | Enforces `pending`, `approved`, `restricted`, `expired`, `revoked` on client (`audioRightsService.ts`) and server (`validateServerAudioExportRequest`); preserves attributions; blocks discovery & revoked/expired tracks. |
| 10 | Wrapped Studio Soundtrack Panel (`startOffsetSec`, AI/Extracted/Procedural selection & scene cues) | **VERIFIED** | `StorySoundtrackPanel.tsx` + `Mp4ExportPanel.tsx` + `WrappedStudio.tsx` integrated end-to-end. |

---

## Known Boundaries & Honest Disclosures

- **YouTube Live Data Requires Optional Key:** When `YOUTUBE_DATA_API_KEY` is not set on the server, the YouTube Data API v3 feed honestly reports unconfigured status and never displays fabricated chart rankings. Apple Music Public RSS charts continue to operate without an API key where reachable.
- **ACE-Step 1.5 Is External:** AI music generation happens externally on ACE Music's free web interface (`https://acemusic.ai`). A Year of Us does not scrape ACE Music or invoke the paid ACE developer API.
- **MP4 Video Rendering:** True H.264 MP4 rendering depends on browser WebCodecs support (`mp4-muxer`); browsers without WebCodecs H.264 fall back transparently to `.webm` and never mislabel WebM files as `.mp4`.
