# Master Implementation Specification — A Year of Us Sound Studio

**Project:** A Year of Us  
**Brand:** An experience by The TechSpace  
**Module:** Sound Studio, Music Discovery & Licensed Audio Integration  
**Target Release:** v3.3.0 (extending A Year of Us v3.2.0)

---

## 1. Mission & Architectural Boundary

Integrate a complete, production-grade **Sound Studio** directly into the existing **A Year of Us** application without replacing its architecture, visual identity, IndexedDB persistence, or Wrapped Studio workflows.

### Non-Negotiable Rules
1. **Treat `ytmusicapi` strictly as research material.** Never import the Python package into the React/Node app and never recreate unofficial YouTube Music internal endpoints.
2. **Use official, documented APIs only.**
   - Server-proxied **YouTube Data API v3** (`YOUTUBE_API_KEY` server-only) for embeddable music video search and regional Most Popular Music Videos charts.
   - **Apple Music Public RSS Charts** for live territory chart discovery metadata (defaulting to Nigeria `NG`, with 17 supported territories).
   - **Visible Official YouTube IFrame Player** (`youtube-nocookie.com/embed/{videoId}`) with standard controls and attribution.
3. **Separate discovery from licensed export audio.**
   - Discovered YouTube and chart tracks are always labelled *Discovery Preview Only — Not Licensed for Video Export*.
   - Actual background music, sound effects, and MP4 video export mixes must come exclusively from the verified **Licensed Music** catalogue, **Original Sounds** SFX library, or user-imported **My Audio** assets with explicit rights confirmation.
4. **Never fabricate rankings or fake results.** When `YOUTUBE_API_KEY` is unset or an upstream provider is unreachable or quota-limited, show an honest unconfigured/unavailable state.

---

## 2. Core Functional Modules

1. **Discover (`SoundStudio.tsx` + `server/musicDiscoveryService.ts`)**
   - Region selector defaulting to **Nigeria (`NG`)** with African, European, Americas, and Asia-Pacific territories.
   - Live YouTube Data API v3 Most Popular Music Videos + embeddable music search (when configured) and Apple Music Public RSS regional charts.
   - Provider status strip and explicit licensing notice.
2. **Visible Official YouTube Preview (`YouTubePreviewPlayer.tsx`)**
   - Unobstructed 16:9 `youtube-nocookie.com/embed/{videoId}` player.
   - Automatic pause of local Sound Studio playback whenever a YouTube preview opens.
   - Direct links to YouTube and YouTube Music plus clear *Licensing & Export Boundary* explanation.
3. **Licensed Music Engine (`licensedAudioService.ts` + `audioSynthEngine.ts`)**
   - 14 original compositions by *The TechSpace Studio* covering all 12 story moods (including *Nigerian Vibes* Afro-Acoustic & Highlife collections).
   - Full `AudioLicence` and `AudioRights` inspection modal and offline stereo 44.1 kHz WAV synthesis.
4. **Original Sound Effects (`originalSoundService.ts`)**
   - 16 original studio sound effects across all 13 categories (Celebration, Birthday, New Year, Cinematic Transitions, Emotional Transitions, Memory Reveal, Camera Shutter, Page Turn, Notifications, Ambient Backgrounds, Intro & Outro, Gratitude & Appreciation, Short Instrumental Themes).
5. **My Audio (`audioMetadataService.ts` + `mediaStore.ts`)**
   - Private local import for MP3, WAV, M4A, OGG, WebM, FLAC, and AAC up to 30 MB with binary magic-byte header validation, metadata extraction, IndexedDB blob storage, delete protection while attached to a Wrapped project, and explicit user rights confirmation.
6. **Favourites, Collections & Persistent Player (`audioLibraryService.ts` + `audioPlaybackService.ts` + `SoundPlayerBar.tsx`)**
   - 10 starter collections + custom collection management persisted in workspace IndexedDB.
   - Coordinated single-instance floating player bar (Play, Pause, Stop, Seek, Timecode, Volume/Mute, Repeat, Shuffle, Queue Prev/Next, and one-click *Use in Wrapped*).
7. **Wrapped Studio Soundtrack Editor & MP4 Mixing (`StorySoundtrackPanel.tsx` + `audioExportAdapter.ts` + `Mp4ExportPanel.tsx` + `mp4Renderer.ts`)**
   - Mood selector, transparent template/mood recommendations, trim start/end, volume, fade-in/out, loop, optional narration with music ducking, and per-scene SFX cues.
   - Client- and server-side export rights validation prior to mixing verified audio into stereo 48 kHz AAC in WebCodecs MP4 exports.

---

## 3. Staged Delivery & Verification Mandate

Implement in independently testable stages, maintain automated unit/integration tests covering backend endpoints, rights enforcement, audio header checks, and workspace migration, verify live rendering across desktop and mobile viewports, and track verified status in `IMPLEMENTATION_PROGRESS.md`.
