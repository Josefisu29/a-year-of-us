# Changelog — A Year of Us

## v3.4.0 — Free-First Sound Studio, ACE-Step 1.5 Workflow, Local Video Extraction & Audio Production Studio

### Added
- **5-Section Free-First Sound Studio (`SoundStudio.tsx`)**: Reorganized into **Discover** (with inline visible YouTube Preview), **AI Music Import**, **Sound Library** (Licensed Music, Original Sound Effects, and Collections), **My Audio**, and **Audio Studio**, operating with zero mandatory paid APIs.
- **ACE-Step 1.5 Free External AI Music Workflow (`AiMusicImportPanel.tsx`, `aiMusicProvider.ts`)**: Step-by-step free external workflow linking to `https://acemusic.ai`, 10 copyable storytelling prompt templates (including *Nigerian instrumental fusion*), private IndexedDB MP3/WAV import with provenance (`generationModel`, `generationDate`, commercial-terms status, non-exclusivity disclaimer), and a disabled-by-default self-hosted open-source provider adapter slot.
- **Local Video-to-Audio Extraction (`server/ffmpegAudioExtractor.ts`, `localVideoAudioExtractor.ts`)**: Extract MP3, WAV, or M4A audio from explicitly selected local video files (MP4/MOV/WebM/M4V/MKV up to 60 MB, zero YouTube URLs) using browser-native Web Audio + Web Worker WAV encoding or open-source FFmpeg (`execFile` only, magic-byte & audio-stream probing, isolated temp cleanup).
- **Browser Audio Studio & Procedural SFX Generator (`AudioStudioPanel.tsx`, `wavEncoderWorker.ts`, `proceduralSfxGenerator.ts`)**: Interactive visual timeline editor with trim start/end, story start offset, volume, fade-in/out, non-blocking Web Worker WAV export, and an 8-template first-party Web Audio procedural sound effects synthesizer (*Soft Chime*, *Simple Notification Tone*, *Short Whoosh*, *Gentle Transition*, *Celebration Tone*, *Ambient Pad*, *Memory Reveal*, *Simple Cinematic Impact*).
- **5-State Audio Rights Lifecycle & Attribution Gate (`audioRightsService.ts`, `musicDiscoveryService.ts`, `StorySoundtrackPanel.tsx`, `Mp4ExportPanel.tsx`)**: Enforces `pending`, `approved`, `restricted`, `expired`, and `revoked` lifecycle states on both client and server, preserves attribution lines on export, adds `startOffsetSec` to Wrapped soundtracks, and prefers `YOUTUBE_DATA_API_KEY` (with `YOUTUBE_API_KEY` fallback).
- **Tests & Documentation**: Added `tests/free-sound-studio.test.ts` (bringing total verified automated tests to 57/57 including live FFmpeg extraction) and the complete 6-file documentation suite under `docs/integrations/sound-studio/`.

## v3.3.0 — Sound Studio, Official Music Discovery & Rights-Enforced Soundtrack Integration

### Added
- **Sound Studio (`SoundStudio.tsx`)**: Complete 6-section music and soundtrack studio integrated directly into A Year of Us: **Discover**, **Licensed Music**, **Original Sounds**, **My Audio**, **YouTube Preview**, and **Favourites & Collections**.
- **Compliant Backend Music Discovery Gateway (`server/musicDiscoveryService.ts` + `/api/music/*`)**: Official YouTube Data API v3 proxy (`videos.list` Most Popular Music Videos + `search.list` embeddable music videos, server-only `YOUTUBE_API_KEY`), live Apple Music Public RSS regional charts (defaulting to Nigeria `NG` with Ghana, South Africa, Kenya, UK, US, Canada, and global territories), TTL caching, per-IP rate limiting, strict input/ID validation, and honest unavailable states with zero fabricated chart data.
- **Visible Official YouTube Preview (`YouTubePreviewPlayer.tsx`)**: Standard visible 16:9 YouTube IFrame Player (`youtube-nocookie.com/embed`) with standard controls, auto-pausing of local audio, direct YouTube / YouTube Music links, and explicit discovery-only licensing notices.
- **Licensed Music & Original Sound Effects (`licensedAudioService.ts`, `originalSoundService.ts`, `audioSynthEngine.ts`)**: 14 original studio compositions across all 12 story moods (including *Nigerian Vibes* Afro-Acoustic & Highlife collections) and 16 categorized original sound effects across all 13 categories, backed by complete `AudioLicence` / `AudioRights` metadata and offline stereo WAV synthesis.
- **My Audio (`audioMetadataService.ts` + `mediaStore.ts`)**: Private IndexedDB local audio import (MP3, WAV, M4A, OGG, WebM, FLAC, AAC up to 30 MB) with magic-byte header validation, duration/channel extraction, explicit user rights confirmation, and delete protection when attached to a Wrapped project.
- **Coordinated Audio Player (`SoundPlayerBar.tsx` + `audioPlaybackService.ts`)**: Single-instance audio playback dock with play/pause, stop, seek scrubber, tabular timecodes, volume/mute, repeat, shuffle, queue navigation, and one-click "Use in Wrapped".
- **Wrapped Studio Soundtrack & Rights-Enforced Video Export (`StorySoundtrackPanel.tsx`, `audioExportAdapter.ts`, `mp4Renderer.ts`, `Mp4ExportPanel.tsx`)**: Story mood recommendations, start/end trim, volume, fade-in/out, optional narration with music ducking, per-scene sound effects, client- and server-side (`POST /api/music/validate-export`) rights enforcement blocking discovery-only items, and stereo 48 kHz `OfflineAudioContext` mixing into WebCodecs MP4 exports.
- **Tests & Documentation**: Added `tests/sound-studio.test.ts` (7 automated suites) and `SOUND_STUDIO_GUIDE.md`.

## v3.2.0 — Wrapped Studio, Cloud Sync, Media Intelligence & Secure Sharing Upgrade

### Added
- **Full Cloud Media Synchronisation**: Pluggable `MediaStorageProvider` architecture (`LocalIndexedDbProvider` + `CloudApiStorageProvider`) with single and resumable chunked uploads, SHA-256 verification and duplicate detection, explicit sync states, versioned project sync and recoverable `409 Conflict` snapshots (`CloudMediaSyncPanel`).
- **Guest Cloud Media Hosting**: Controlled server-side Express hosting routes (`/api/hosted/*`) allowing unauthenticated guests to publish photo/video Wrapped stories with explicit consent, configurable retention (1–30 days), upload progress, cancellation, deletion and automatic expiry sweeping.
- **QR Code Generation**: Local scannable PNG and SVG QR code generator (`qrService.ts` + `QrCodeModal.tsx`) with High error correction, safe centered brand mark, quiet zones, Light/Dark/Editorial themes and printable keepsake cards across Wrapped Studio, Appreciation experiences, Hosted Links and Appreciation Campaigns.
- **Video Trimming & Advanced Editing (`VideoEditorStudio`)**: Real HTML5 playback preview, start/end trim controls with frame-nudge buttons, cover-frame capture, mute/volume, 90° rotation, aspect ratio selection, clip captions, background soundtrack upload with fade-in/fade-out, codec capability indicator and undo/redo.
- **MP4 Video Rendering (`mp4Renderer.ts` + `Mp4ExportPanel`)**: Real client-side Canvas 2D + WebCodecs (`VideoEncoder` H.264 + `AudioEncoder` AAC) + `mp4-muxer` renderer producing genuine `.mp4` (`video/mp4`) files, with upfront capability detection and honest `.webm` (`MediaRecorder`) fallback (never renames `.webm` to `.mp4`).
- **Advanced Scene Drag-and-Drop (`SceneEditorWorkspace`)**: Three-area workspace (scene & media library, live scene stage, selected scene properties) + horizontal timeline with drag-and-drop scene reordering and media assignment, insert/duplicate/delete/lock/hide/group/transition/duration controls, keyboard `Alt+Arrow` reordering, 50-step undo/redo and autosave.
- **AI-Assisted Storytelling (`server/aiStoryService.ts` + `AiStoryAssistant`)**: Provider-independent server-side `/api/ai/story` endpoint backed by `@google/genai` (`ai.interactions.create`), offering 15 storytelling tasks and 10 writing tones with explicit opt-in consent, strict anti-fabrication guardrails, side-by-side comparison/restore and honest unconfigured fallback when `GEMINI_API_KEY` is unset.
- **Individual Recipient Campaign Manager (`AppreciationCampaignManager`)**: Dedicated personal appreciation campaign workflow ("My Appreciation Campaigns") linked to My People and Wrapped templates, with per-recipient personalization, strictly isolated hosted/fragment links + QR codes, HTML keepsake and CSV export, and honest status states (`draft`, `ready`, `published`, `shared`, `archived`).
- **Hosted Link Revocation (`HostedLinksManager` + `HostedExperienceViewer`)**: Full server-side hosted link lifecycle (`draft`, `published`, `active`, `password-protected`, `expired`, `revoked`, `deleted`) with unpredictable share IDs, SHA-256 hashed owner tokens, immediate blocking of both story manifest and hosted media upon revocation/expiry/deletion, and republishing with version increment.
- **Password-Protected Sharing**: Server-side `crypto.scryptSync` + 16-byte salt + `crypto.timingSafeEqual` verification, per-(IP, shareId) progressive brute-force rate limiting, uniform error responses, short-lived HMAC-SHA256 Bearer tokens held strictly in memory (never `localStorage`) enforced on both manifest and hosted media fetches, and instant `passwordVersion` invalidation on password change/removal.

### Improved
- Express backend (`server.ts`) serves `/api/*` alongside Vite middleware in development and `dist/` in production on port 3000.
- `MemoryLibrary` protects campaign-attached media from accidental deletion and surfaces sync states.
- `migrateWorkspace()` preserves all legacy v2/v3.1 records while normalizing `appreciationCampaigns`, `hostedLinks` and `syncConflicts`.
- Added `tests/v32-features.test.ts` (9 new unit/integration tests covering all backend security controls, sync conflicts, AI consent, QR generation, scene history and migration).

### Explicit limitations & external configuration
- Live AI storytelling requires `GEMINI_API_KEY` configured in the server environment; without it, `/api/ai/status` reports `configured: false` and the UI remains honest and non-blocking.
- Client-side genuine `.mp4` rendering requires browser WebCodecs H.264 support; browsers without WebCodecs fall back transparently to `.webm` via `MediaRecorder` or self-contained HTML keepsake export.
- Local `#share=` URL-fragment links remain static client-side links and cannot be revoked remotely; only server-hosted `#hosted=` links support revocation, expiration and server-enforced passwords.
- Cloud media and hosted link storage uses the server filesystem directory configured by `HOSTED_STORAGE_DIR` (defaults to `.data/hosted`); for multi-instance production deployments, attach durable shared storage or an object-storage adapter implementing `MediaStorageProvider`.

## v3.1.0 — 2026 Wrapped Studio

### Added
- Dedicated 2026 Wrapped Studio integrated into the existing workspace and homepage.
- Original 18-template registry across Wrapped, Creator, People, Gratitude and New Year collections, with template-specific scene ordering and visual treatments.
- Wrapped project records with safe legacy-workspace migration; projects are included in local workspace saves, workspace backups and optional workspace record sync.
- Guided story editor for personal, creator, family, friendship, relationship, appreciation and community experiences.
- Photo/video selection from the device and existing Media Library, media reordering, file limits, signature checks, SHA-256 duplicate checks for files up to 25 MB and local IndexedDB persistence.
- Recipient/people selection from the existing directory and user-entered names.
- Recipient-style scene preview with opening, media, statistics, milestones, reflection, people, gratitude and closing scenes; shared recipients can navigate the text-only story scene by scene.
- Shareable text-only Wrapped fragment links with payload validation and a dedicated recipient page; the share flow warns that media is not carried in the link.
- Self-contained HTML keepsake export that follows the template scene order and embeds selected local media (24 MB source-media ceiling), plus browser print-to-PDF.
- Local JPEG metadata stripping for common EXIF/XMP, IPTC/Photoshop and comment segments while preserving image data and ICC profiles.

### Improved
- Home page now features the 2026 Wrapped campaign entry point.
- Mobile navigation includes direct access to Wrapped Studio.
- Workspace migration defaults older records to an empty Wrapped collection without discarding existing data.
- Service-worker shell cache is versioned to v3.1.0 so clients request the upgraded application shell.
- Imported media tags and Memory Library usage labels now follow the Wrapped project year; print-oriented previews use the A4 page ratio.
- Media Library usage checks now protect photos/videos still referenced by a Wrapped project from deletion; workspace record counts include Wrapped projects.
- Three functional palettes are applied consistently to editor previews, recipient links and HTML keepsakes.
- Export stops with a visible error if selected media is missing instead of silently omitting it.
- Tests cover Wrapped project migration, public Wrapped payload validation, all 18 template IDs, theme palettes and JPEG metadata stripping.

### Explicit limitations
- Guest and signed-in creation both work locally. Existing Google sign-in and optional workspace sync are reused; cloud media hosting is not added by this release.
- Workspace cloud sync can carry Wrapped project text/metadata when enabled, but the existing IndexedDB media blobs remain on the current browser/device.
- Public Wrapped links contain bounded text only. Photographs and videos must be shared through the self-contained HTML keepsake or another user-controlled file-sharing method.
- QR-code generation, hosted guest media, server-managed link revocation, collaborative Wrapped editing, AI-assisted media analysis, scene-level drag-and-drop, MP4 rendering and ZIP project packages are not implemented in this release.
- JPEG metadata removal is limited to common JPEG metadata segments. Other image formats and video files are not metadata-stripped automatically.
- Full semantic typecheck, production Vite build and browser/device QA remain unverified because dependency installation timed out in this environment.

## v3.0.0 — Local-first major rebuild

### Added
- Memory Library with albums, folders, stories, tags, people/location metadata, multi-asset photo/video attachments, search, collection export and a cross-module media shelf with safe deletion of unreferenced files.
- Celebration Engine with event management, downloadable invitations, guest lists, guestbook, RSVP exchange and calendar files.
- Creative Studio with editable card layouts, typography, alignment, image placement, frames, colours, saved designs and PNG/JPG/HTML/print-to-PDF exports.
- Letters & Journal with complete letter content, entries, tags, local attachments, local date reminders and standalone exports.
- Our Circle package exchange with ECDSA P-256 device-key signatures, encrypted contribution packages and optional WebRTC transfer. Corrected contribution/snapshot export so signed content is encrypted exactly once before sharing.
- Year in Review with monthly chapters, annual summaries, optional private journal inclusion and standalone HTML yearbooks.
- Moments Calendar month/week/agenda views and ICS import/export.
- Business Appreciation with recipient CSV handling, deduplication, per-recipient approval and exportable communications.
- Separate IndexedDB media store and encrypted AES-256-GCM backup format. Concurrent media preview requests share one cached object URL to avoid duplicate URL creation/revocation races.

### Improved
- First launch starts with a clean personal workspace rather than seeded demo activity.
- Workspace migration preserves the v2 data structure and adds new module collections.
- Storage read failures fail closed rather than silently becoming a new empty workspace.
- Backup validation and restore rollback handling were strengthened.
- Calendar calculations use local date parsing and anchored recurrence rules to avoid UTC shifts and month-end drift.
- Service-worker shell cache, PWA PNG icons and mobile layouts were updated.
- Default direct transfer uses local network ICE candidates only; public STUN discovery is optional and off by default.
- Removed bundled demo-record fixtures so the application starts clean and personal.

### Explicit limitations
- No application server or hosted database is required for core usage.
- No automatic cloud sync or guaranteed remote notification delivery.
- Circle signatures verify device-key possession, not real-world identity.
- WebRTC transfer may fail without a TURN relay; encrypted file exchange is the fallback.
- Local browser records are not encrypted at rest by this release.
- Production build, full typecheck and physical-device QA remain to be run in a dependency-enabled environment.
