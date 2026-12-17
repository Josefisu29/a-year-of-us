# Release verification report — A Year of Us v3.0.0

## Source

Base: `a-year-of-us-updated.zip` from the user's Library (58,302 bytes, dated 7 December 2026). The source was upgraded in place; the original archive remains unchanged.

## Checks executed in this environment

| Check | Result |
|---|---|
| `npm test` | PASS — 23/23 tests |
| `npm run check:syntax` | PASS — 20 TypeScript/TSX files, 0 syntax diagnostics |
| Unreferenced import scan | PASS — 64 imports checked; 0 missing relative imports and 0 unused imported identifiers |
| CSS structural scan | PASS — balanced braces |
| Service worker syntax | PASS — Node syntax check |
| PWA manifest and icons | PASS — valid manifest JSON and all referenced icons present |
| Source archive integrity | PASS — `unzip -t` reported no compressed-data errors; 49 files packaged |
| `npm install` | BLOCKED — package registry request timed out in this environment |
| `npm run typecheck` | BLOCKED — React, Lucide and Vite packages/type declarations are not installed; TypeScript consequently reports unresolved modules and cascading JSX typing errors |
| `npm run build` | BLOCKED — `tsc -b` cannot complete without the project dependencies/type declarations, so Vite bundling did not run |
| Browser E2E / physical-device tests | NOT RUN in this environment |

## Automated test coverage

The 23 Node tests cover local date parsing and invalid-date rejection; yearly, monthly and weekly recurrence; leap-day recurrence; month-end anchoring; range filtering; ICS import/export; encrypted backup round-trip; weak/wrong passphrase rejection; modified-ciphertext rejection; KDF bounds; malformed Base64 rejection; v2 workspace migration; malformed legacy data handling; notification settings normalization; partial memory/celebration migration; signed Circle payload verification; signed-payload tamper rejection; and clean empty-workspace creation with no injected demo records.

These tests exercise helper logic and package validation. They do not prove every React screen, browser API, storage quota, media workflow, WebRTC network path, notification behaviour or real-device interaction.

## Important release boundaries

- The app is local-first and does not require an application server, Firebase or hosted database for its core personal features.
- The first launch creates an empty workspace; there are no auto-loaded demo records.
- Circle packages can be encrypted and digitally signed. A signature proves possession of the included device key and detects modification; it does not verify a real-world identity or provide server-enforced access control.
- Direct WebRTC transfer uses manual offer/answer exchange. Public STUN is optional; no TURN relay is included, so some networks will not connect. Encrypted file exchange is the fallback.
- Local browser data is not encrypted at rest by this release. Encrypted backup exports are available; the user must retain the passphrase.
- Remote push, email/SMS delivery, automatic cloud sync and hosted public galleries are not active.

## Release decision

**Source release candidate only — not production verified.** The focused automated tests, source syntax scan and package-integrity checks pass. A clean dependency install, semantic type check, Vite production build, browser E2E and physical-device QA are still required in a network-enabled environment. Do not describe this archive as a production-verified or deployed release until those checks pass.
