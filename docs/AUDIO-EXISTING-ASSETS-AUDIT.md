# Existing Audio Assets & Architecture Audit

**Project:** A Year of Us (*An experience by The TechSpace*)  
**Audit Date:** 2026-12-29  
**Baseline Version:** `4.7.0`  
**Audit Method:** Direct repository filesystem scan, source-code inspection, and live test/build verification.

---

## 1. Baseline Build & Test Status (Pre-Upgrade)

All baseline verification checks were executed directly against the repository prior to modifying any code:

| Check | Command | Outcome | Observed Result |
|---|---|---|---|
| Unit & Regression Tests | `npm test` | **PASS** | All 16 test suites passed (including `sound-studio.test.ts`, `free-sound-studio.test.ts`, `universal-audio.test.ts`, `hardcoded-sound-library.test.ts`, `platform-v47.test.ts`, `server-hardening.test.ts`, `firestore.rules.test.ts`). |
| Typecheck & Syntax Lint | `npm run lint` | **PASS** | `tsc --noEmit` clean; `98 TypeScript/TSX files, 0 syntax diagnostics`. |
| Production Build | `npm run build` | **PASS** | `tsc -b && vite build` succeeded in 1.64s (1711 modules transformed). |

---

## 2. Discovered Binary Audio Files in Repository

A recursive scan of the entire repository (excluding `node_modules/` and `dist/`) for `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.aac`, `.opus`, `.webm`, `.mid`, and `.midi` files returned **zero (0) binary audio files**.

| Relative Path | Format | MIME Type | File Size | Duration | Existing References | Currently Used | Licence Info |
|---|---|---|---|---|---|---|---|
| *(None found)* | — | — | — | — | — | No static binary audio files exist under `public/` or `src/`. | N/A |

### How Existing Built-In Audio Works Instead

Rather than shipping static MP3/WAV binaries in `public/`, the repository currently generates **60 deterministic offline stereo 44.1 kHz RIFF/WAVE assets** in memory on demand through two first-party synthesis modules:

1. **14 Original Instrumental Tracks** (`src/lib/sound/licensedAudioService.ts` + `src/lib/sound/audioSynthEngine.ts`):
   - Format: Synthesized 16-bit Stereo PCM WAV (`audio/wav`, 44.1 kHz), 20.0s each.
   - Referenced in: `SoundStudio.tsx`, `StorySoundtrackPanel.tsx`, `HardcodedSoundBrowser.tsx`, `audioExportAdapter.ts`, `universalAudioClient.ts`, `audioPlaybackService.ts`.
   - Licence: First-party original compositions owned by *The TechSpace Studio* (`TTS-AYOU-001` through `TTS-AYOU-014`, `verificationStatus: "verified"`, `audiovisualSync: true`, `userGeneratedExport: true`).
2. **16 Original Studio Sound Effects** (`src/lib/sound/originalSoundService.ts` + `src/lib/sound/audioSynthEngine.ts`):
   - Format: Synthesized 16-bit Stereo PCM WAV (`audio/wav`, 44.1 kHz), 0.45s–6.0s each.
   - Referenced in: `SoundStudio.tsx`, `StorySoundtrackPanel.tsx`, `HardcodedSoundBrowser.tsx`, `SoundEffectsPickerModal.tsx`, `audioExportAdapter.ts`, `audioPlaybackService.ts`.
   - Licence: First-party original sound effects owned by *The TechSpace* (`TTS-SFX-001` through `TTS-SFX-016`, `verificationStatus: "verified"`).
3. **24 Procedural SFX Templates & 6 Seamless Ambient Soundscapes** (`src/lib/sound/proceduralSfxGenerator.ts` + `src/lib/sound/hardcodedSoundLibrary.ts`):
   - Format: Procedurally synthesized 16-bit Stereo PCM WAV (`audio/wav`, 44.1 kHz), 0.25s–120s.
   - Referenced in: `AudioStudioPanel.tsx`, `HardcodedSoundBrowser.tsx`, `StorySoundtrackPanel.tsx`, `audioExportAdapter.ts`.
   - Licence: First-party procedural audio owned locally in-app (`owner-created`, `verificationStatus: "verified"`).

---

## 3. Existing Core Infrastructure Audit

### 3.1 Package & Runtime Stack (`package.json`, `bun.lock`)
- **Frontend:** React 19, TypeScript 5.7, Vite 8, Tailwind CSS 3.4, `lucide-react`, `mp4-muxer`, `qrcode`.
- **Backend:** Express 5 (`server.ts`) with `tsx` in dev (`npm run dev`), Vite middleware mounted in development, static `dist/` served in production.
- **Optional Cloud:** Firebase 13.5 (`src/lib/firebase.ts`, `firestore.rules`) — optional opt-in cloud sync; guest local-first mode works with zero sign-in.

### 3.2 IndexedDB Storage
Two IndexedDB databases currently exist:
1. `ayou-workspace` (version `2`, object store `documents`, key `workspace-v1`) in `src/lib/localStore.ts` — stores serialized `Workspace` JSON including `soundStudio` metadata and `wrappedProjects`.
2. `ayou-media` (version `1`, object store `assets`, `keyPath: "id"`) in `src/lib/mediaStore.ts` — stores raw `Blob` payloads for photos, videos, and local user audio (`soundblob-*`).

**Audit Gap:** There are no dedicated IndexedDB object stores for `audioAssets`, `audioCollections`, `audioFavourites`, `audioProjectReferences`, `audioAttributions`, or `audioImportJobs`, nor transactional import rollback or quota pre-checks before saving large audio files.

### 3.3 Existing Audio & Discovery Backend (`server.ts`, `server/universalAudioService.ts`, `server/musicDiscoveryService.ts`, `server/ffmpegAudioExtractor.ts`)
- Existing routes:
  - `/api/audio/universal/status`, `/api/audio/providers/health`, `/api/audio/universal/search`, `/api/audio/universal/metadata`, `/api/audio/universal/acquire`
  - `/api/audio/extract/status`, `/api/audio/extract-from-video`, `/api/audio/transform-for-wrap`
  - `/api/music/status`, `/api/music/charts`, `/api/music/search`, `/api/music/video/:videoId`, `/api/music/validate-export`
- **Audit Gaps:**
  - Missing clean REST routes `/api/audio/providers`, `/api/audio/search`, `/api/audio/providers/openverse/status`, `/api/audio/providers/wikimedia/status`, `/api/audio/openverse/:id`, and `/api/audio/wikimedia/:id`.
  - Openverse adapter lacks `filter_dead=true`, optional backend OAuth2 client-credentials token acquisition/refresh (`OPENVERSE_AUTH_ENABLED`, `OPENVERSE_CLIENT_ID`, `OPENVERSE_CLIENT_SECRET`), and env-driven enable/disable/base URL/timeout/cache TTL configuration.
  - Wikimedia adapter lacks `formatversion=2`, `maxlag=5`, configurable `WIKIMEDIA_USER_AGENT`, explicit exclusion of MIDI/unplayable MIME formats, and `AttributionRequired`/`Copyrighted` metadata parsing.

### 3.4 My Audio & Metadata Extraction (`src/lib/sound/audioMetadataService.ts`, `src/lib/sound/audioLibraryService.ts`)
- Currently validates MP3, WAV, OGG, M4A, WebM, FLAC, AAC via magic-byte headers (`hasExpectedAudioSignature`), capped at 30 MB.
- **Audit Gaps:**
  - `extractAudioMetadata` decodes the full file into memory via `AudioContext.decodeAudioData` *before* trying lightweight `HTMLAudioElement` metadata loading.
  - Missing `audio/opus` MIME/signature support and `HTMLMediaElement.canPlayType()` playback capability verification.
  - Configurable max file size should default to 100 MB with live `navigator.storage.estimate()` quota checks and low-storage warnings.
  - Missing My Audio rename, category assignment, tags editing, search/filter, duplicate SHA-256 detection on manual import, and storage usage breakdown UI.

### 3.5 TechSpace Sound Library Manifest
- **Audit Gap:** No canonical `src/audio/manifests/techspace-audio-manifest.json` exists yet separating approved shared first-party TechSpace catalogue items from user-owned files and online discovery results.

### 3.6 Backup & Restore (`src/App.tsx`, `src/lib/backupCrypto.ts`)
- Currently exports format `a-year-of-us-backup` version `3` with `workspace` JSON + `mediaPayloads` (images/videos/PDFs/text from `data.mediaAssets`).
- **Audit Gap:** Local user audio blobs (`soundStudio.userAudioAssets[].mediaBlobId`) are **not** included in `mediaPayloads`, and the restore data-URL validator rejects `audio/*` MIME types.

### 3.7 Wrapped Studio, Export & PWA
- **Wrapped Studio (`WrappedStudio.tsx`, `StorySoundtrackPanel.tsx`, `ProTimelineWorkspace.tsx`, `MobileEditorWorkspace.tsx`):** Supports soundtrack attachment, volume, trim, start offset, fade-in/fade-out, narration ducking, scene SFX, and ambient layers. Real WebCodecs H.264 MP4 rendering (`mp4Renderer.ts`) mixes verified audio buffers (`renderVerifiedAudioMixBuffer`) into AAC when `AudioEncoder` is available.
- **Audit Gaps:** Missing explicit recoverable "missing audio file" warning UI when a referenced local IndexedDB blob is absent, missing dedicated pre-export attribution report viewer in Wrapped Studio, and missing explicit Openverse legal disclosure banner in Explore Online.
- **PWA (`public/sw.js`, `public/manifest.json`):** Same-origin cache-first for static assets, network-first for navigation, `/api/*` bypassed, cross-origin media never cached. Compatible and must remain untouched or safely version-bumped only if shell changes.
