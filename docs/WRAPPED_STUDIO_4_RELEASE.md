# A Year of Us — Wrapped Studio 4.0 Release Notes

## What's New
- **36 Built-In Story Templates across 8 Collections**: All 18 original templates preserved and upgraded with distinct scene recipes, palettes, typography pairings, and frame treatments, joined by 18 new templates across *Wrapped & Personal*, *Creator & Career*, *Family & Relationships*, *Friends & Community*, *Gratitude & Appreciation*, *Travel & Adventures*, *Celebrations & Milestones*, and *New Chapters*.
- **Search & Media Focus Filtering**: Filter templates by name/mood/collection, media focus (*Photo*, *Video*, *Mixed*, *Letter / Text*), or switch straight to *My Templates*.
- **Design Studio (`06 · Design`)**:
  - **Quick Customise**: 8 colour palette presets, 6 typography pairings, aspect ratios, image treatments, frame styles, motion styles, and soundtrack moods.
  - **Advanced Design**: Global or per-scene overrides for HEX colours, typography scale/weight/spacing/alignment/placement, borders, animations, camera motion, colour grading, vignette, grain, light leak, and blur.
  - **My Templates**: Save current design and scene flow, duplicate built-in templates, rename/apply/delete custom templates, or restore the original built-in style.
- **Mixed-Media Composition & Multi-Track Timeline (`04 · Scenes`)**: 20 reusable scene archetypes, 12 layouts (*full photo*, *full video*, *split screen*, *photo collage*, *photo with video PiP*, *video with photo strip*, *filmstrip*, *memory grid*, *stacked scrapbook*, *before & after*, *chronological timeline*, *full montage*), layer reordering, playhead scrubbing, zoom (`60%–250%`), `0.5s` snap, and 4 timeline tracks (*Scenes*, *Music*, *SFX*, *Voice*).
- **Non-Destructive Photo Editor, Video Controls & Voice-Over (`05 · Video & Audio`)**: Non-destructive photo edits (filter, frame, fit, rotation, zoom, focal point, caption), video playback speed (`0.5×–2.0×`) and filters, plus optional in-browser voice-over recording saved locally to My Audio.
- **24 Original Procedural SFX & Seamless Ambient Soundscapes**: Expanded Sound Studio Audio Studio with 24 categorized deterministic stereo SFX profiles (up to `12s`, pitch/variation/fade controls) and 6 seamless circular-crossfaded stereo ambient soundscapes (`30–120s`).
- **Full-Story Automated Preview & Upgraded Exports**: New `WrappedStoryPlayer` auto-plays scenes to exact durations with continuous soundtrack, narration ducking, and timed SFX cues; `mp4Renderer.ts` and self-contained HTML keepsake export honor custom design settings and multi-media layouts.

## Verification Status
- `npm run build` / `compile_applet`: passed
- `npm run lint` (`tsc --noEmit && node tests/check-syntax.mjs`): passed (90 TS/TSX files, 0 diagnostics)
- Automated test suites: all passing including `tests/wrapped-studio-v4.test.ts` (8/8), `tests/run-tests.mjs` (31/31), `tests/v32-features.test.ts` (9/9), `tests/sound-studio.test.ts` (9/9), `tests/free-sound-studio.test.ts` (5/5), `tests/universal-audio.test.ts` (9/9), and `firestore.rules.test.ts`
- Live Playwright checks (desktop `1440×900` & mobile `390×844`): 36 templates, all 8 collections, search filter, 6-scene recipe generation, multi-track timeline, Design Studio & My Templates save, Full-Story Player (6 segments), Sound Studio 24 SFX tabs & Ambient Soundscape panel, 0 console errors, 0 horizontal overflow on desktop and mobile.
