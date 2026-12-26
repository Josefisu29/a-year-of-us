# Release verification report — A Year of Us v3.2.0

## Summary

Upgraded **A Year of Us** from `v3.1.0` to `v3.2.0` while preserving all existing modules, data structures, design language and backward compatibility.

## Automated tests & verification status

| Check | Result |
|---|---|
| Legacy test suite (`tests/run-tests.mjs`) | PASS — 31/31 tests |
| v3.2.0 feature & security suite (`tests/v32-features.test.ts`) | PASS — 9/9 tests |
| Workspace analytics suite (`src/lib/workspaceAnalytics.test.ts`) | PASS — 5/5 tests |
| Firestore security rules suite (`firestore.rules.test.ts`) | PASS — 1/1 test |
| Dependency audit (`bun audit`) | PASS — 0 vulnerabilities across 450 packages |
| Production build & TypeScript check (`compile_applet` / `lint_applet`) | PASS — clean `tsc -b`, `tsc --noEmit`, `vite build`, and syntax check |
| Live browser verification (`playwright-cli` desktop 1440×900 & mobile 390×844) | PASS — verified Home, Wrapped Studio 8-tab editor, Scene DnD, Video Studio, MP4 H.264 capability detection, Guest Cloud password-protected publishing, QR modal, `#hosted=` password gate/unlock/revocation, Appreciation Campaigns, Cloud Sync/Hosted Links Manager, and responsive mobile layout |

## External configuration required for full live services

1. **`GEMINI_API_KEY`** (server-side environment variable): Required to activate live AI storytelling generation on `POST /api/ai/story`. Without it, `/api/ai/status` reports `configured: false` and the UI remains functional without fabricating outputs.
2. **`HOSTED_STORAGE_DIR`** (optional, defaults to `.data/hosted`): Controls where hosted guest/registered links and cloud synced media files are stored on disk. For multi-node deployments, point this at durable shared storage or implement a cloud object-storage `MediaStorageProvider`.
3. **Firebase project configuration** (`firebase-applet-config.json`): Already provisioned for optional Google Sign-In and Firestore workspace/live-circle sync.

## Known boundaries & honest engineering notes

- Genuine `.mp4` rendering uses browser WebCodecs (`VideoEncoder` H.264 + `AudioEncoder` AAC + `mp4-muxer`); browsers without WebCodecs H.264 fall back transparently to `.webm` via `MediaRecorder` or self-contained HTML keepsake export (never mislabelled as `.mp4`).
- Static `#share=` URL-fragment links cannot be revoked remotely; use `#hosted=` links for password protection, photo/video hosting, expiration and true server-side revocation.
- Appreciation Campaigns track honest operational statuses (`draft`, `ready`, `published`, `shared`, `archived`) and do not fabricate recipient open or read analytics.
