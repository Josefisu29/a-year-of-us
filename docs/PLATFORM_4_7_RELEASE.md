# A Year of Us — Platform v4.7.0 Release Report

**Brand:** A Year of Us (*An experience by The TechSpace*)  
**Release Version:** `4.7.0`  
**Previous Verified Baseline:** `4.0.0` (package `3.4.0` codebase with 36 templates & arranged 60-sound library)

---

## Release Architecture (4.0.0 → 4.7.0)

1. **Five Primary Destinations (`src/App.tsx`, `src/components/MyProjectsHub.tsx`)**
   - Reorganised the global sidebar and 5-tab mobile bottom navigation around **Home**, **Create**, **Memories**, **My Projects**, and **My Circle** while preserving every existing module (Memory Library, People Directory, Moments Calendar, Year in Review, Celebration Engine, Letters & Journal, Creative Studio, Business Appreciation, Circle, Backup & Restore, and Cloud Sync).
   - Added **My Projects** (`MyProjectsHub.tsx`) to resume, duplicate, archive/restore, or open any Wrapped project directly in **Guided Edit** or **Pro Timeline**, alongside quick links to Creative Studio designs and Appreciation campaigns.

2. **Three Seamless Editor Modes + Draft Recovery (`src/components/WrappedStudio.tsx`)**
   - Added **Guided Edit**, **Advanced Edit**, and **Pro Timeline** mode switching inside the editor without losing scenes, media, layers, or audio state.
   - Added local autosave recovery banners (`loadDraftRecoverySnapshot` / `saveDraftRecoverySnapshot`) for interrupted sessions, exit confirmation banners, and `beforeunload` guards.
   - Heavy editor panels (`ProTimelineWorkspace`, `MobileEditorWorkspace`, `SceneEditorWorkspace`, `VideoEditorStudio`, `DesignStudioPanel`, `Mp4ExportPanel`) are lazy-loaded via `React.lazy` + `Suspense`.

3. **Canonical Timeline, Multi-Layer Composition & Keyframe Engine (`src/lib/wrapped/timelineEngine.ts`)**
   - One canonical timeline builder (`buildCanonicalTimeline`) powers **Pro Timeline**, **Mobile Editor**, **WrappedStoryPlayer**, and **`mp4Renderer.ts`**.
   - Supports independent `SceneLayer` items (`text`, `shape`, `overlay`, `image`, `video`) with keyframed `x`, `y`, `scale`, `rotation`, and `opacity` across 5 easing curves (`linear`, `ease-in`, `ease-out`, `ease-in-out`, `spring`).
   - Added scene split at playhead (`splitSceneAtPlayhead`), timeline snapping (`snapTime`), 7-track visibility/lock/mute state (`normalizeTrackStates`), and non-destructive colour adjustments (`brightness`, `contrast`, `saturation`, `warmth`).

4. **Pro Timeline Desktop Workspace (`src/components/ProTimelineWorkspace.tsx`)**
   - 4-zone desktop studio: top playback/undo/redo/split/snap/zoom toolbar, left media & layer palette, centre synchronised live preview canvas with clickable layer overlays, right Scene/Layer/Keyframe inspector, and bottom 7-track canonical timeline (`Video`, `Images`, `Text`, `Overlays & Shapes`, `Music`, `Sound Effects`, `Narration / Voice`).

5. **Dedicated Touch-First Mobile Editor (`src/components/MobileEditorWorkspace.tsx`)**
   - Responsive `< 768px` editing studio featuring a full-width canvas stage, horizontal touch scene strip with `+ Add` and `Split`, a compact 6-tool bottom toolbar (`<= 60px`), and slide-up bottom-sheet property drawers with `>= 44px` touch targets.

6. **36 Templates with Creative Profiles & Multitrack Audio (`src/data/wrappedTemplates.ts`, `src/lib/sound/audioExportAdapter.ts`)**
   - Preserved all 18 original template IDs and upgraded all 36 templates with `TemplateCreativeProfile` (`artDirection`, `recommendedDurationSec`, `supportedRatios`, `animationProfile`, `transitionProfile`, `mediaStates`).
   - Upgraded `audioExportAdapter.ts` and `StorySoundtrackPanel.tsx` to support all 60 arranged built-in sounds (original themes, original SFX, procedural SFX, and looping ambient soundbeds) with track mute controls and narration ducking.

7. **Media Pipeline & Verified MP4 Rendering (`src/lib/mediaPipeline.ts`, `src/lib/mp4Renderer.ts`, `src/components/Mp4ExportPanel.tsx`)**
   - Added IndexedDB thumbnail proxy generation (`createImageBitmap` + `OffscreenCanvas`), hardware export profiling (`1080p 30fps` on capable desktops, `720p 24fps` on mobile/constrained devices), and storage quota display.
   - `mp4Renderer.ts` renders canonical timeline layers, keyframes, transitions, colour adjustments, and multitrack audio, then validates the resulting ISO-BMFF container (`ftyp`, `moov`, `mdat`) via `validateMp4Blob` before declaring completion.
