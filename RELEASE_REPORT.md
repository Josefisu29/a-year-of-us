# Release verification report — A Year of Us v3.1.0

## Source

Base: `a-year-of-us-main.zip`, uploaded in this conversation. The application was upgraded in the extracted working copy; the original uploaded archive was not modified. The resulting source release is version `3.1.0`.

## Checks executed in this environment

| Check | Result |
|---|---|
| `npm test` | PASS — 31/31 automated tests |
| `npm run check:syntax` | PASS — 35 TypeScript/TSX files, 0 syntax diagnostics |
| `node --check public/sw.js` | PASS — service-worker JavaScript syntax |
| Workspace migration tests | PASS — older workspace records receive an empty Wrapped collection; malformed projects are normalised |
| Wrapped template tests | PASS — 18 unique template IDs and all three theme palettes are present |
| Public Wrapped payload tests | PASS — bounded payload accepted; malformed values rejected |
| JPEG metadata tests | PASS — common APP1/APP13/COM segments removed while APP2 ICC and image stream are retained; malformed/non-JPEG input remains unchanged |
| Dependency installation | BLOCKED — `npm install --ignore-scripts --no-audit --no-fund --no-package-lock` timed out; `node_modules` is absent |
| `npm run typecheck` | BLOCKED — React, Firebase, Lucide and their type declarations are not installed; TypeScript reports unresolved modules and cascading JSX typing errors |
| `npm run build` | BLOCKED — `tsc -b` cannot complete without installed dependencies; Vite production bundling did not run |
| Browser E2E / real Android/iOS testing | NOT RUN in this environment |

The passing tests exercise data migration, helper logic, template definitions, payload validation, JPEG metadata processing, backup cryptography, calendar/date helpers and Circle signatures. They do not replace a dependency-enabled production build, browser testing or physical-device QA.

## v3.1.0 implementation summary

- Added a dedicated 2026 Wrapped Studio to the existing React application and primary navigation.
- Added `WrappedProject` workspace records with backwards-compatible migration. New projects persist in the existing local workspace and are included in workspace backup/export. Existing optional Firestore workspace-record sync can sync the Wrapped text/settings; the separate IndexedDB media blobs are not synced by that current integration.
- Added 18 original template definitions across Wrapped, Creator, People, Gratitude and New Year collections. Template story styles control scene ordering and content treatment through one shared renderer.
- Added the guided story editor for personal, creator, family, friendship, relationship, appreciation and community experiences.
- Added user-selected image/video import and selection from the existing image/video Media Library; lightweight file-signature checks run before saving, and local media is stored in the existing IndexedDB media store. Import limits are 25 MB per image and 100 MB per video. SHA-256 duplicate checking runs for files up to 25 MB; larger videos skip full-file hashing to limit memory use.
- Added manual people selection and integration with the existing People Directory.
- Added opening, media, statistics, milestone, reflection, people, appreciation, future and closing scenes. The local preview can be navigated scene by scene. Shared text-only recipients can also navigate story scenes without an account.
- Added three functional theme palettes (Midnight, Warm and Celebration) to preview, HTML keepsake and shared recipient views. Updated the Memory Library to block deletion of media still referenced by a Wrapped project, and updated workspace record counts to include Wrapped projects. Added 9:16, 16:9, 1:1 and print-oriented preview choices.
- Added self-contained HTML keepsake export that follows the selected template scene order and embeds selected media up to a 24 MB total source-media limit. Missing media now stops export with a clear message. PDF is opened through the browser print flow; video elements are hidden in the print stylesheet.
- Added bounded, validated text-only fragment sharing. The share confirmation explains that photos/videos are not carried in the URL and that anyone receiving the link can read its text.
- Added common JPEG EXIF/XMP, IPTC/Photoshop and comment-segment stripping for JPEGs selected through Wrapped Studio. Other image formats and videos are not stripped automatically.
- Added a Wrapped campaign entry point to the homepage and Wrapped Studio to desktop/mobile navigation. Existing Memory Library, Celebration Engine, Creative Studio, Letters & Journal, Our Circle, Year in Review and other workspace features remain in place.

## Important limitations

- Guest and signed-in creators both use the local editor; no new account system was created. Existing Google sign-in and optional Firestore workspace-record sync are reused, but were not live-verified here.
- Cloud sync does not include the separate IndexedDB media blobs. Media files do not automatically follow a project to another device.
- Public Wrapped links contain written text only. There is no guest cloud media-hosting service, hosted gallery, server-managed link revocation, password protection or public media link in this release.
- There is no full frame-by-frame editor, drag-and-drop timeline, video trimming, background music/narration editor, AI media analysis, QR generator, MP4 renderer, ZIP project exporter, or individual recipient campaign/link manager in this release.
- The 18 templates are implemented as original data-driven story configurations with style-specific ordering and themes; they are not 18 independent hand-authored animation/video rendering pipelines.
- The HTML keepsake can embed up to 24 MB total source media. Larger stories need to be reduced or shared through another file-transfer method. PDF printing hides video elements.
- JPEG metadata stripping is limited to common JPEG APP1/APP13/COM segments; PNG, WebP, AVIF, GIF and video metadata are not automatically stripped.
- Browser storage is local to the current origin/profile and is not encrypted at rest by this release. The encrypted backup feature remains the recommended portable backup.

## Final source-integrity checks

- `npm test`: PASS — 31/31 tests, 0 failures.
- `npm run check:syntax`: PASS — 35 TypeScript/TSX files, 0 syntax diagnostics.
- `node --check public/sw.js`: PASS.
- Relative source import scan: PASS — 36 TypeScript source files checked, 0 missing relative imports.
- Stylesheet integrity: PASS — `src/index.css` brace balance is zero.
- `package.json` and PWA manifest: PASS — valid JSON; package version is 3.1.0.
- Service-worker shell references: PASS — all referenced shell assets exist; cache name is `a-year-of-us-shell-v3.1.0`.

The A4 preview/export styling and year-aware media tags were also checked in the source. These static checks do not replace a dependency-backed typecheck, production bundle, browser E2E run or real-device test.

## Release decision

**Upgraded source candidate — not production verified.** The 31 automated tests and TypeScript/TSX syntax validation pass. Dependency installation timed out, so a full semantic typecheck and Vite production build could not be completed. Browser and physical-device QA also remain outstanding. Do not describe this archive as production-verified or deployed until those checks pass.
