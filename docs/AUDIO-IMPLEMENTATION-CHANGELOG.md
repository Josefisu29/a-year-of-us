# Sound Studio & Universal Audio Discovery — Implementation Changelog

**Project:** A Year of Us (*An experience by The TechSpace*)  
**Date:** 2026-12-29

---

## Summary of Changes

### 1. Audit & Environment Configuration
- Added `docs/AUDIO-EXISTING-ASSETS-AUDIT.md` recording the verified repository inventory (zero binary audio files; 30 deterministic PCM WAV first-party presets).
- Updated `.env.example` with server-only `AUDIO_*`, `OPENVERSE_*`, and `WIKIMEDIA_*` configuration keys (no secrets).

### 2. Shared Audio Contracts & Additive IndexedDB v2
- Created canonical TypeScript contracts in `src/audio/contracts/`:
  - `licence.types.ts`
  - `audio.types.ts`
  - `provider.types.ts`
  - `audio-project.types.ts`
- Added `src/database/migrations/audio-library.migration.ts` and upgraded `src/lib/mediaStore.ts` additively from IndexedDB schema v1 to v2 (`audioAssets`, `audioBlobs`, `audioCache`, `audioProjectReferences` alongside preserved `media` store), plus `audio/opus` signature validation and `checkBrowserAudioPlaybackSupport()`.

### 3. TechSpace Manifest & My Audio Pipeline
- Created `src/audio/manifests/techspace-audio-manifest.json` indexing all 30 verified first-party compositions and studio sound effects.
- Upgraded `src/lib/sound/audioMetadataService.ts` (100 MB default limit, `audio/opus`, `canPlayType()`, lightweight `HTMLAudioElement` duration probing).
- Implemented `src/audio/services/audio-validation.service.ts`, `audio-metadata.service.ts`, `audio-import.service.ts`, `audio-storage.service.ts`, and `audio-backup.service.ts`.
- Upgraded `src/lib/sound/audioLibraryService.ts` with `updateUserAudioMetadata()` and IndexedDB sync for imports and deletes.

### 4. Rights Engine, Providers, Search & Audio Engine
- Implemented conservative `src/audio/services/audio-rights.service.ts` (Recording vs Composition separation, ternary `boolean | 'unknown'` permissions), `audio-attribution.service.ts`, `audio-cache.service.ts`, and `universal-audio-search.ts`.
- Implemented client adapters: `techspace-library.provider.ts`, `local-library.provider.ts`, `openverse.provider.ts`, `wikimedia.provider.ts`, and `audio-provider.registry.ts`.
- Implemented `src/audio/engine/` (`audio-context.ts`, `audio-cleanup.ts`, `audio-mixer.ts`, `audio-engine.ts`) and React hooks (`useAudioSearch.ts`, `useAudioPlayer.ts`, `useAudioStorage.ts`).

### 5. Backend Express Discovery Routes (`server/`)
- Added `server/middleware/audio-security.middleware.ts`, `server/services/audio-provider-cache.service.ts`, `server/services/audio-request-limit.service.ts`, `server/services/openverse-auth.service.ts`.
- Added `server/providers/openverse.server.ts` (anonymous + optional OAuth2, `filter_dead=true`, `mp32 -> mp3` normalization) and `server/providers/wikimedia.server.ts` (`gsrnamespace=6`, `formatversion=2`, `maxlag=5`, HTML sanitization, MIDI exclusion, `intitle:` fallback on `cirrussearch-too-busy-error`).
- Mounted `server/routes/audio.routes.ts` in `server.ts` preserving all existing routes.

### 6. Sound Studio, Wrapped Studio & Backup v4 UI
- Added `src/components/sound-studio/AudioStorageManager.tsx`, `AudioDetailsPanel.tsx`, `LicenceDetails.tsx`, and `AttributionPanel.tsx`, styled with bespoke `.ss-*` design-system rules in `src/index.css`.
- Updated `src/components/UniversalAudioSearch.tsx` with the mandatory Openverse attribution/non-endorsement disclosure.
- Upgraded `src/components/SoundStudio.tsx` My Audio tab with 100 MB + OPUS import, category/tags inputs, storage manager, search filter, inline Rename/Tag editor, and Details modal.
- Updated `src/components/StorySoundtrackPanel.tsx` (missing local audio recovery banner, project audio reference sync, `AttributionPanel`) and `src/components/Mp4ExportPanel.tsx` (pre-export `AttributionPanel`).
- Upgraded `src/App.tsx` Workspace Backup & Restore to v4 (`audioPayloads` with magic-byte validation and rollback; backward-compatible with v1–v3).

### 7. Automated Tests & Documentation
- Added `tests/sound-studio-v5.test.ts` (10 tests) and registered it in `package.json`.
- Completed all 8 documentation files in `docs/`.
