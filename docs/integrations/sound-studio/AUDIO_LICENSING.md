# A Year of Us — Audio Licensing, Rights Lifecycle & Attribution Policy

**Version:** 3.4.0

---

## 1. Strict Five-Category Audio Rights Model

Every audio item in A Year of Us carries an explicit `source` classification and an `AudioLicence` record:

| Source Classification | In-App Play | Story Sync | Video Export | Attribution & Disclaimers |
| :--- | :---: | :---: | :---: | :--- |
| `licensed-catalogue` (First-Party Studio Originals) | Yes | Yes | Yes | Attribution metadata preserved when `attributionRequired` is true. |
| `original-sound` (Built-in SFX & Procedural Web Audio SFX) | Yes | Yes | Yes | First-party synthesized audio cleared for Wrapped stories & exports. |
| `ai-imported` (External ACE-Step 1.5 Local Import) | Yes | After confirmation | After confirmation | Records `generationModel`, `generationDate`, `generationTermsUrl`, and `commercialAuthorised`. Explicitly discloses that AI-generated music does not guarantee copyright ownership, exclusivity, or universal clearance. |
| `extracted-local` (Extracted from User's Own Video) | Yes | After confirmation | After confirmation | Records source video name and extraction engine. User confirmation is a local declaration and does not prove third-party copyright ownership. |
| `user-local` (Personal Imported Audio) | Yes | After confirmation | After confirmation | Stored privately in browser IndexedDB. User confirmation enables Wrapped sync locally without claiming third-party legal clearance. |
| `youtube-discovery` / `public-chart-discovery` | Visible IFrame Only | **Blocked** | **Blocked** | Discovery and inspiration only. Never extracted, downloaded, or mixed into exports. |

---

## 2. Five-State Licence Lifecycle Enforcement

Implemented in `src/lib/sound/audioRightsService.ts` (`resolveLicenceLifecycleState`, `checkAudioRights`) and mirrored on the server in `server/musicDiscoveryService.ts` (`validateServerAudioExportRequest`):

1. **`pending`**: Asset requires rights confirmation or licence approval before entering Wrapped stories or video exports.
2. **`approved`**: Asset has verified rights (or user-confirmed declaration for personal/AI/extracted files) and valid territory/expiry terms.
3. **`restricted`**: Discovery-only items or territory-restricted tracks; blocked from audiovisual sync and video exports.
4. **`expired`**: Tracks whose `expiresAt` timestamp has passed are automatically transitioned to `expired` and blocked from export.
5. **`revoked`**: Tracks marked `revoked` are immediately blocked from playback, sync, and export on both client and server.

---

## 3. ACE-Step 1.5 Free External Workflow Disclaimers

- ACE Music's free web generator (`https://acemusic.ai`) and paid developer API are distinct services; A Year of Us integrates only the free external manual workflow and never scrapes or automates ACE Music.
- Users may check **"Generated under ACE-Step 1.5 free commercial-use terms"** only if their output is covered by ACE Music's published commercial terms at the time of generation.
- Every `ai-imported` licence summary explicitly notes that AI-generated outputs do not guarantee copyright ownership or exclusivity.

---

## 4. Attribution Preservation

- Whenever a track or sound effect carries `attributionRequired: true` and `attributionText`, both client (`buildAudioExportRequest`) and server (`validateServerAudioExportRequest`) collect and return `attributions[]`.
- `Mp4ExportPanel.tsx` displays verified attribution lines directly inside the export verification bar prior to video rendering.
