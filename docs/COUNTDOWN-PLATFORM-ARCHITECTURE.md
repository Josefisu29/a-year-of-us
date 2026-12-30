# A Year of Us — Living Countdown & Celebration Platform Architecture

**Concept:** *Moments We Count Together*

## 1. Architecture Overview

The Living Countdown Platform extends the existing **A Year of Us** React + TypeScript + Vite + Express + Firebase architecture without replacing any pre-existing modules or workspace data.

- **Living Countdown Engine (`src/lib/countdowns/countdownEngine.ts`)**: Pure, DST-accurate IANA timezone engine using `Intl.DateTimeFormat` convergence (zero manual UTC-offset hour math). Supports all 5 timing modes (`fixed-global`, `local-time`, `selected-location`, `multi-day`, `recurring`) and 11 live stages (`distant` through `arrival`, `live`, `afterglow`, and `completed`).
- **Smart Notification Engine (`src/lib/countdowns/notificationEngine.ts`)**: Curated 9-category encouragement library, configurable milestones (`7d`..`post-event`), timezone-aware quiet hours with overnight wrap, idempotent delivery keys (`eventId:milestone:occurrenceKey`), and capped retry handling.
- **Authoritative Backend Store & API (`server/countdownStore.ts`, `server/routes/countdowns.routes.ts`)**:
  - Atomic JSON file persistence (`.ayou-data/countdowns.json`) mounted on `/api/countdowns/*` with sliding-window rate limiting.
  - Authoritative server clock endpoint (`GET /api/countdowns/time`) for drift-free countdown synchronization.
  - Genuine server-verified metrics (`verifiedParticipants`, `activeMembers`, `liveViewers` via 90-second heartbeat window, `wishCount`, `reactionCount`, `shareCount`, `stageVisits`) — zero fabricated counts; metric fields cannot be modified via client `PATCH`.
  - Cryptographic invitation links (`crypto.randomBytes(24)`) with expiry & usage limits for Private/Unlisted countdowns.
  - Server-side RBAC for Event Administration (`COUNTDOWN_ADMIN_SECRET` env var override or first-run `scrypt` hashed passcode claim) issuing in-memory HMAC-SHA256 `Bearer` tokens + immutable Audit Log.
- **Firestore Schema & Hardened Security Rules (`firebase-blueprint.json`, `firestore.rules`)**:
  - Added 4 collections (`/users/{userId}/countdownPrefs/{prefId}`, `/countdownEvents/{eventId}`, `/countdownEvents/{eventId}/members/{memberId}`, `/countdownEvents/{eventId}/wishes/{wishId}`) following Eight Pillars security principles while preserving all 8 existing collections.

## 2. Deployment Environment Variables

Add the following server-only secret to your hosting environment before broad public deployment (documented in `.env.example`):

- `COUNTDOWN_ADMIN_SECRET`: Long random administrator passcode (min 12 characters). Never prefix with `VITE_`; read exclusively by the Express server. When unset in local development, the Event Admin Console provides a locked first-run passcode claim flow (`POST /api/countdowns/admin/claim`).

## 3. Data Migration & Rollback Strategy

- **Zero-downtime Additive Schema**: All new backend data is stored under `.ayou-data/countdowns.json` and all new Firestore paths are additive. Existing IndexedDB workspace records (`memories`, `people`, `experiences`, `wrappedProjects`, `soundStudio`) remain untouched.
- **Rollback**:
  1. Keep `.ayou-data/countdowns.json` backed up before upgrades.
  2. Firestore rules can be rolled back to the previous revision from Firebase Console -> Firestore -> Rules -> Version History.
  3. Frontend `#countdown=<id>` hash links gracefully fall back to Home if disabled.
