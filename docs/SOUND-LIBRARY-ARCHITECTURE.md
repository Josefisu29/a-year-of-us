# Sound Library & Universal Audio Discovery Architecture

**Project:** A Year of Us (*An experience by The TechSpace*)  
**Scope:** Sound Studio & Universal Audio Discovery (v5.0 upgrade layered on Wrapped Studio v4.7.0)  
**Operating Model:** Local-first, guest-friendly, four-source unified audio studio with optional backend discovery routes.

---

## 1. Architectural Overview

Sound Studio unifies four independently operating audio sources behind shared TypeScript contracts (`src/audio/contracts/`) so discovery, rights evaluation, preview playback, project attachment, and pre-export attribution behave consistently regardless of where an audio track originates.

| Source | Provider ID | Storage / Execution | Offline Support |
| --- | --- | --- | --- |
| **The TechSpace Sound Library** | `techspace` | Verified manifest (`src/audio/manifests/techspace-audio-manifest.json`) + deterministic 44.1 kHz PCM WAV synthesis (`src/lib/sound/audioSynthEngine.ts`) | Full offline |
| **My Audio (This Device)** | `local` | Private IndexedDB (`ayou_media_vault_v1`, schema v2) | Full offline |
| **Openverse Audio Discovery** | `openverse` | Express backend adapter (`server/providers/openverse.server.ts`) calling `https://api.openverse.org/v1/audio/` | Online discovery + explicit local acquisition |
| **Wikimedia Commons Audio** | `wikimedia` | Express backend adapter (`server/providers/wikimedia.server.ts`) calling `https://commons.wikimedia.org/w/api.php` | Online discovery + explicit local acquisition |

---

## 2. Core Modules & File Map

### Shared Contracts (`src/audio/contracts/`)
- `licence.types.ts` — Canonical `AudioLicence`, `AudioRights` (ternary `boolean | 'unknown'`), `RightsStatus`, `RecordingRightsInfo`, `CompositionRightsInfo`, `RightsEvaluationResult`.
- `audio.types.ts` — `AudioSearchResult`, `LocalAudioAssetRecord`, `AudioCategory`, `AudioProviderId`.
- `provider.types.ts` — `AudioProviderStatus`, `AudioProviderSearchOutcome`, `AudioSearchRequest`, `UnifiedAudioSearchResponse`, `AudioProviderAdapter`.
- `audio-project.types.ts` — `AudioProjectReference`, `ProjectAttributionEntry`, `ProjectAttributionReport`.

### Frontend Services & Providers (`src/audio/`)
- **Rights & Attribution**:
  - `src/audio/services/audio-rights.service.ts` — Conservative licence normalization and rights evaluation engine.
  - `src/audio/services/audio-attribution.service.ts` — Generates pre-export project attribution reports and plain-text credit blocks.
- **Local Audio Pipeline**:
  - `src/audio/services/audio-validation.service.ts` — Extension, MIME, magic-byte container signature, MIDI rejection, 100 MB size cap, SHA-256 checksum, and `HTMLAudioElement.canPlayType()` browser capability probing.
  - `src/audio/services/audio-metadata.service.ts` — Zero-RAM RIFF/WAVE binary header parser and tag normalization.
  - `src/audio/services/audio-import.service.ts` — End-to-end validation, quota headroom checks, SHA-256 duplicate detection, and IndexedDB persistence with rollback.
  - `src/audio/services/audio-storage.service.ts` — Typed CRUD over IndexedDB v2 stores (`audioAssets`, `audioBlobs`, `audioCache`, `audioProjectReferences`) plus `navigator.storage.estimate()` reporting.
  - `src/audio/services/audio-backup.service.ts` — Workspace Backup v4 serialization/validation of local audio blobs (`audioPayloads`) with magic-byte verification and rollback.
- **Provider Registry & Unified Search**:
  - `src/audio/providers/techspace-library.provider.ts`
  - `src/audio/providers/local-library.provider.ts`
  - `src/audio/providers/openverse.provider.ts`
  - `src/audio/providers/wikimedia.provider.ts`
  - `src/audio/providers/audio-provider.registry.ts`
  - `src/audio/services/universal-audio-search.ts` — Runs enabled providers in parallel via `Promise.allSettled()` so one failing provider never blocks the others.
- **Audio Engine & Hooks**:
  - `src/audio/engine/audio-context.ts`, `audio-cleanup.ts`, `audio-mixer.ts`, `audio-engine.ts` — Shared AudioContext lifecycle, Object URL cleanup registry, fade-in/fade-out/ducking gain envelopes, and playback orchestration.
  - `src/hooks/useAudioSearch.ts`, `useAudioPlayer.ts`, `useAudioStorage.ts`.

### IndexedDB Schema (`src/lib/mediaStore.ts` & `src/database/migrations/audio-library.migration.ts`)
Upgraded `ayou_media_vault_v1` additively from version `1` to version `2` without altering existing `media` blobs:
- `media` (existing v1 store — preserved intact for photos, videos, and legacy `user-audio-*` blobs)
- `audioAssets` (v2 — structured metadata with indexes `by_provider`, `by_category`, `by_checksum`, `by_updatedAt`)
- `audioBlobs` (v2 — binary audio payloads keyed by `id`)
- `audioCache` (v2 — TTL-bounded discovery metadata cache with `by_expiresAt` index)
- `audioProjectReferences` (v2 — maps Wrapped project IDs to audio asset references for missing-file recovery and attribution)

### Backend Express API (`server/`)
Mounted in `server.ts` via `registerAudioDiscoveryRoutes(app, ...)` alongside all existing `/api/audio/universal/*`, `/api/music/*`, `/api/audio/extract*`, and `/api/audio/transform-for-wrap` endpoints:
- `GET /api/audio/providers` — Lists all 4 providers and safe status without leaking secrets.
- `GET /api/audio/providers/openverse/status` — Safe Openverse configuration & OAuth cache status.
- `GET /api/audio/providers/wikimedia/status` — Safe Wikimedia Commons MediaWiki status.
- `GET /api/audio/search` — Allowlisted multi-provider search (`openverse`, `wikimedia`) with `Promise.allSettled()` isolation, deduplication, and per-IP rate limiting.
- `GET /api/audio/openverse/:id` — Single Openverse item lookup & normalization.
- `GET /api/audio/wikimedia/:id` — Single Wikimedia Commons file lookup & normalization.

### UI Components (`src/components/`)
- `SoundStudio.tsx` — Hosts Discover, AI Music Import, Sound Library, My Audio (with `AudioStorageManager`, library search, inline Rename/Tag editor, and `AudioDetailsPanel`), and Audio Studio.
- `UniversalAudioSearch.tsx` — Displays unified multi-provider search, rights badges, animated preview waveform, and the mandatory Openverse disclosure notice.
- `src/components/sound-studio/AudioStorageManager.tsx` — Displays device IndexedDB count/size, browser quota progress bar, and supported playback formats.
- `src/components/sound-studio/AudioDetailsPanel.tsx` & `LicenceDetails.tsx` — Centered dialog displaying Recording vs Composition rights and the conservative 6-row rights matrix.
- `src/components/sound-studio/AttributionPanel.tsx` — Pre-export attribution credits and verification notices embedded in both `StorySoundtrackPanel.tsx` and `Mp4ExportPanel.tsx`.

---

## 3. Wrapped Studio & Backup Integration

- **Recoverable Missing Audio Handling**: `StorySoundtrackPanel.tsx` detects when a Wrapped project references a local audio asset whose IndexedDB blob is absent on the current device and renders a clear recovery warning instead of silently substituting another track.
- **Workspace Backup v4 (`src/App.tsx`)**:
  - Exports local `My Audio` blobs into `audioPayloads` alongside `mediaPayloads`.
  - Never serializes remote Openverse/Wikimedia URLs as offline blobs.
  - Validates MIME types and binary container signatures before restoring, with rollback on failure, while remaining backward-compatible with v1–v3 backups.
