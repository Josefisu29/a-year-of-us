# Sound Studio Data Models & Persistence Schema

**Source of Truth:** `/src/types/soundStudio.ts`  
**Workspace Persistence:** `/src/data/seed.ts` + `/src/lib/localStore.ts` (IndexedDB)  
**Binary Audio Storage:** `/src/lib/mediaStore.ts` (separate IndexedDB blob store)

---

## 1. Enumerations & Source Classification

- **`StoryMood` (12 moods):** `'emotional' | 'nostalgic' | 'happy' | 'romantic' | 'inspirational' | 'cinematic' | 'peaceful' | 'celebration' | 'friendship' | 'family' | 'gratitude' | 'new-year'`
- **`SoundEffectCategory` (13 categories):** `'celebration' | 'birthday' | 'new-year' | 'cinematic-transitions' | 'emotional-transitions' | 'memory-reveal' | 'camera-shutter' | 'page-turn' | 'notifications' | 'ambient-backgrounds' | 'intro-outro' | 'gratitude-appreciation' | 'short-themes'`
- **`AudioSourceKind`:**
  - `'youtube-discovery'` — Discovery preview only (**never exportable**)
  - `'public-chart-discovery'` — Discovery metadata only (**never exportable**)
  - `'licensed-catalogue'` — Verified studio original composition (**exportable**)
  - `'original-sound'` — Verified studio sound effect (**exportable**)
  - `'user-local'` — Private user-uploaded audio (**exportable only when `userRightsConfirmed === true`**)
- **`VerificationStatus`:** `'verified' | 'pending' | 'user-declared' | 'unlicensed-discovery'`

---

## 2. Core Licensing & Track Models

### `AudioRights` & `AudioLicence`
Every track, sound effect, and user audio asset carries explicit rights metadata:
- `AudioRights`: `websitePlayback`, `audiovisualSync`, `download`, `socialSharing`, `userGeneratedExport`, `attributionRequired`, `attributionText?`, `commercialRestrictions`, `explicitContent`, `verificationStatus`.
- `AudioLicence`: `licenceId`, `provider`, `reference`, `permittedTerritories` (`['GLOBAL']` or ISO-3166 codes), `expiresAt?`, `summary`, `rights`.

### `MusicTrack`, `MusicArtist`, `MusicAlbum`, `MusicChart`, `MusicTrend`
- `MusicTrack`: Unified discovery and licensed track descriptor (`id`, `title`, `artist`, `artists?`, `album?`, `collection?`, `genre`, `moods`, `durationSec`, `format`, `source`, `regionCode?`, `youtubeVideoId?`, `embeddable?`, `rank?`, `chartLabel?`, `licence`, `bpm?`, `synthPresetId?`).
- `MusicChart`: Territory chart wrapper (`id`, `providerId`, `providerName`, `title`, `attributionLabel`, `regionCode`, `regionName`, `fetchedAt`, `cached`, `available`, `unavailableReason?`, `tracks`).

### `SoundEffect`
Studio SFX descriptor (`id`, `title`, `category`, `categoryLabel`, `description`, `durationSec`, `moods`, `sceneCompatibility`, `synthPresetId`, `source: 'original-sound'`, `licence`).

### `AudioAsset` (Private *My Audio*)
Private local upload record (`id`, `mediaBlobId`, `title`, `artist`, `fileName`, `mimeType`, `sizeBytes`, `durationSec`, `sampleRate?`, `channels?`, `createdAt`, `source: 'user-local'`, `privateLocalOnly: true`, `userRightsConfirmed`, `userRightsConfirmedAt?`, `licence`).

---

## 3. Collections, Soundtrack Editing & Export Mixing

### `AudioCollection` & `SoundStudioState`
Stored optionally on `Workspace.soundStudio` and migrated safely in `src/lib/localStore.ts`:
- `favouriteIds: string[]`
- `collections: AudioCollection[]` (seeded with 10 default collections: *My Favourite Sounds*, *Family Memories*, *Friends*, *Romantic Moments*, *Celebration*, *Gratitude*, *New Year*, *Cinematic Stories*, *Nigerian Vibes*, *International Sounds*)
- `userAudioAssets: AudioAsset[]`
- `recentPreviewVideoIds: string[]`
- `preferredRegion: string` (default `'NG'`)

### `SoundtrackSelection`, `SceneSoundCue`, `AudioMixConfiguration` & `AudioExportRequest`
Stored on `WrappedProject.soundtrack` (and optional per-scene `soundEffectId` / `soundEffectVolume` on `WrappedScene`):
- `SoundtrackSelection`: Selected verified track (`'licensed-catalogue' | 'user-local'`), `trimStartSec`, `trimEndSec`, `volume`, `fadeInSec`, `fadeOutSec`, `loop`, optional `narrationAssetId`, `narrationVolume`, `musicDuckingVolume`, `sceneCues`, `licenceSummary`, `rightsVerified`.
- `AudioMixConfiguration`: Normalized mix plan passed to `audioExportAdapter.ts` (`totalDurationSec`, `sampleRate: 44100 | 48000`, `channels: 2`, `soundtrack?`, `narration?`, `sceneCues`) and wrapped in `AudioExportRequest` for server validation via `POST /api/music/validate-export`.
