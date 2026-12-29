# A Year of Us — Outstanding Work & Known Platform Boundaries (v4.7.0)

This register documents honest, verified platform boundaries and optional future enhancements that remain outside the current browser-native client architecture.

| Area | Current Status in v4.7.0 | Known Boundary / Future Work |
| --- | --- | --- |
| **MP4 Encoding Engine** | Genuine ISO-BMFF H.264/AAC MP4 via WebCodecs + `mp4-muxer`, verified by ISO-BMFF box check (`ftyp`/`moov`/`mdat`) and `ffprobe` in Chromium. | Browsers without WebCodecs H.264 support (e.g., older Firefox or restricted WebViews) transparently fall back to genuine `.webm` via `MediaRecorder` and never mislabel WebM as `.mp4`. |
| **Maximum Browser Render Duration** | Capped at 5 minutes (`300s`) in-browser with bounded frame/audio queues to prevent mobile/desktop tab OOM crashes. | Projects longer than 5 minutes or 4K 60fps exports would require an optional server-side cloud FFmpeg worker queue. |
| **Embedded Video Track Audio Mixing** | Background soundtrack, narration/voice-over, original/procedural SFX, and ambient soundbeds are mixed via `OfflineAudioContext` into AAC. | Extracting and time-stretching embedded audio tracks from multiple user-uploaded `.mov`/`.mp4` clips simultaneously during offline canvas rendering is not yet demuxed in-browser (live preview plays original video audio directly). |
| **Direct Canvas Drag-and-Drop Repositioning** | Layers are selected on canvas and positioned with precision X/Y/Scale/Rotation sliders + keyframes in the right inspector. | Pointer-drag handles directly on the canvas with visual snap guides can be added as a future Pro Timeline refinement. |
| **YouTube Audio Export** | Enforced preview-only policy via official YouTube embed/search; never downloaded or muxed into exports. | Permanent restriction by design and terms of service. |
| **Multi-Device Cloud Media Sync** | Opt-in encrypted Cloud Media Sync & revocable Hosted Links exist for signed-in and guest users. | Large raw video libraries remain local-first in IndexedDB unless explicitly uploaded by the user. |
