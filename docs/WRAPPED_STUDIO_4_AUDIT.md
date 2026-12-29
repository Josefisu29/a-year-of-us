# A Year of Us — Wrapped Studio 4.0 Source Audit

## Existing Architecture Preserved
- **Template Registry (`src/data/wrappedTemplates.ts`)**: Retained all **18 original template IDs** verbatim and upgraded them with full `design` defaults and data-driven `sceneRecipe` definitions alongside **18 new templates** (total **36 built-in templates** across **8 collections**).
- **Persistence & Migration (`src/lib/localStore.ts`, `src/data/seed.ts`)**: Preserved guest local-first storage, IndexedDB media blobs, HTML/PDF exports, QR codes, and hosted links. Extended workspace schema with `customWrappedTemplates`, project `design`, non-destructive `photoEdits`, extended `videoEdits`, and scene-level `design` overrides.
- **Migration Fixes Applied**:
  - Fixed `soundStudio.userAudioAssets[].source` normalization so real source identifiers (`acquired-open-licence`, `original-sound`, `ai-imported`, `extracted-local`, etc.) are preserved across migrations instead of being overwritten to `user-local`.
  - Preserved `soundStudio.rightsAuditLog` and `soundStudio.onboarding` during workspace migration.
  - Added `sanitizeCustomTemplates` to validate and safely migrate custom template HEX colours, typography, and scene recipes.
- **Audio & Rights Integrity**: Preserved strict separation between preview-only external discovery (YouTube/public charts) and attachable/exportable rights-cleared audio (`licensed-catalogue`, `original-sound`, `acquired-open-licence`, `user-local`, `ai-imported`, `extracted-local`).

## Key Modules Added / Upgraded
| Area | Files |
| --- | --- |
| Template Engine (36 templates, 8 collections, 20 archetypes, 12 compositions) | `src/data/seed.ts`, `src/data/wrappedTemplates.ts`, `src/lib/sceneHistory.ts` |
| Custom Design & My Templates | `src/lib/wrapped/customTemplates.ts`, `src/components/DesignStudioPanel.tsx` |
| Mixed-Media Composer & Multi-Track Timeline | `src/components/MixedMediaComposer.tsx`, `src/components/SceneEditorWorkspace.tsx` |
| Photo Editor, Video Speed/Filter & Voice-Over Recorder | `src/components/VideoEditorStudio.tsx` |
| Full-Story Recipient Player | `src/components/WrappedStoryPlayer.tsx` |
| MP4 & HTML Export | `src/lib/mp4Renderer.ts`, `src/components/WrappedStudio.tsx` |
| Procedural Audio Engine (24 SFX + 30–120s Ambient Loops) | `src/lib/sound/proceduralSfxGenerator.ts`, `src/lib/sound/audioLibraryService.ts`, `src/components/AudioStudioPanel.tsx` |
| Responsive Styling | `src/index.css` |
| Verification | `tests/wrapped-studio-v4.test.ts`, `tests/run-tests.mjs`, `tests/free-sound-studio.test.ts` |
