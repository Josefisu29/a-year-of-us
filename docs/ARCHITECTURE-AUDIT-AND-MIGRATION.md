# A Year of Us — Codebase Audit, Security Hardening & Migration Notes (v5)

## 1. Architecture Summary

This release upgrades the existing **A Year of Us** Living Countdown, Celebration Animation, and Storytelling platform in place while preserving Wrapped Studio 4.0, Sound Studio, Memory Library, Live Circles, Letters, and all 30 hard-coded Celebration Motion modules.

### Key Architectural Upgrades
- **Direct Event Routing (`/e/:slugOrId`)**: Supports direct shareable URLs (`/e/new-year-2027`, `/e/:slug?invite=<token>`) with `popstate` + `hashchange` synchronization alongside legacy `#countdown=<id>` links.
- **13 Configurable Milestones & Global Celebration Wave**: Expanded default milestones to `30d`, `14d`, `7d`, `3d`, `1d`, `12h`, `6h`, `1h`, `30m`, `10m`, `1m`, `arrival`, `post-event`, and added `computeGlobalCelebrationWave()` across 13 IANA timezone hubs from `Pacific/Kiritimati` to `Pacific/Honolulu`.
- **Full Story Profile & Multi-Locale Delivery**: Added `CountdownStoryProfile` (`purpose`, `intro`, `welcomeMessage`, `journeyMessages`, `encouragementMessages`, `finalAnticipationMessage`, `completionStory`, `postEventMessage`, `translations`, `versions`) wired directly into `AnimationDirector` and `CinematicCountdownStage`.
- **Six-Studio Admin Console**:
  1. `Event Studio` (with explicit admin-only `POST /api/countdowns/admin/seed-catalog` sync)
  2. `Motion Studio (30)`
  3. `Message Studio` (versioned story editor, multi-locale translations, 7-stage preview, snapshot restore)
  4. `Media Studio` (theme assignment including `Dawn Lilac`, artwork presets, cover URLs, and Sound Studio licensed tracks)
  5. `Moderation`
  6. `Analytics & Audit`
- **Autoplay-Safe Web Audio Synth (`AtmosphereSynth`)**: Optional browser-synthesized ambient pads and arrival chords paired alongside licensed Sound Studio tracks.
- **Cached Multi-Format Share Cards**: Offscreen static canvas cache keyed by `eventId:themeId:format` compositing dynamic countdown readouts for `16:9` (1200x630), `1:1` (1080x1080), and `9:16` (1080x1920) PNG exports.

## 2. Security & Privacy Hardening

- **Salted Scrypt Event Passcodes**: Optional private event passcodes are hashed server-side using `crypto.scryptSync` with random 16-byte salts and verified with `crypto.timingSafeEqual`. Plaintext passcodes and hashes are never serialized in client responses. Unlocking via rate-limited `POST /api/countdowns/:id/unlock` issues an in-memory HMAC-SHA256 unlock token (6h TTL) stored strictly in JS module memory (never `localStorage`/`sessionStorage`).
- **Backend-Enforced Private Group Wish Walls**: Private group wishes (`groupScope: 'group'`, `groupId`) are strictly excluded from public/global `GET /api/countdowns/:id/wishes` queries. Reading or posting to a group requires verified membership (via `timingSafeEqual` join code) or event owner/admin privileges, returning `403` to unauthorized callers.
- **Wish Self-Delete & Moderation RBAC**: `DELETE /api/countdowns/:id/wishes/:wishId` enforces author, event owner, or admin authorization server-side.
- **Invitation Lifecycle Management**: Owners and admins can list active invitations (`GET /api/countdowns/:id/invitations`) and revoke tokens (`DELETE /api/countdowns/:id/invitations/:token`), immediately blocking revoked tokens.
- **Server-Throttled Live Reactions**: `POST /api/countdowns/:id/reactions` validates emojis against an allow-list and enforces a sliding window of 12 reactions per 60 seconds per participant per event (`429` on excess).
- **Genuine Zero-Default Metrics**: Removed the stage fallback `Math.max(1, liveViewers)` so live viewer counts and participant metrics strictly reflect real server records.

## 3. Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `COUNTDOWN_ADMIN_SECRET` | Optional (Recommended in production) | Sets the production admin passphrase directly via environment instead of first-run claim. |
| `COUNTDOWN_SESSION_SECRET` | Optional (Recommended in production) | Signing key for HMAC-SHA256 admin session tokens and passcode unlock tokens. |
| `PORT` | Optional (Default `3000`) | HTTP server listen port. |

## 4. Storage Schema & Rollback Notes

- `CountdownStore` (`data/countdown-store.json`) is backward-compatible with existing v4 data files: missing keys (`passcodeSecrets`, `groups`, `groupMembers`, `stageReactions`) initialize safely to empty maps/arrays on load.
- Rolling back requires no destructive database migration; existing events, memberships, wishes, and invitations continue working unchanged.
