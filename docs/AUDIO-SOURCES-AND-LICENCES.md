# Audio Sources, Rights Model & Licences

**Project:** A Year of Us (*An experience by The TechSpace*)

---

## 1. The Four Independent Audio Sources

### 1.1 The TechSpace Sound Library (`techspace`)
- **Manifest:** `src/audio/manifests/techspace-audio-manifest.json`
- **Inventory:** 30 verified first-party audio entries (14 licensed original themes + 16 studio sound effects), synthesized deterministically as stereo 44.1 kHz PCM WAV via `src/lib/sound/audioSynthEngine.ts`. Zero fabricated or broken file references.
- **Rights:** First-party A Year of Us original licence (`techspace-first-party`). Verified for in-app preview, offline use, editing/trimming, audiovisual sync in Wrapped stories, and personal/commercial export.

### 1.2 My Audio (`local`)
- **Storage:** Private device-local IndexedDB (`ayou_media_vault_v1`). Files are never uploaded automatically to any remote server.
- **Rights Model:** Conservative user-declared rights (`user-declared` once the user explicitly checks the ownership/permission confirmation; `pending-review` before confirmation). Confirming enables local Wrapped syncing and export, while explicitly noting that local confirmation does not legally prove third-party copyright clearance.

### 1.3 Openverse Audio Discovery (`openverse`)
- **API:** Official Openverse Audio API (`https://api.openverse.org/v1/audio/`) with `filter_dead=true`.
- **Operation:** Works out of the box in anonymous public discovery mode; supports optional server-side OAuth2 `client_credentials` token authentication when configured.
- **Mandatory Attribution & Non-Endorsement Disclosure (displayed in UI and API responses):**
  > *"Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse."*
- **Format Normalization:** Normalizes provider aliases such as Jamendo's `mp32` to `mp3` (`audio/mpeg`) and excludes unplayable MIDI entries.

### 1.4 Wikimedia Commons Audio (`wikimedia`)
- **API:** Official MediaWiki Action API (`https://commons.wikimedia.org/w/api.php`) querying File namespace (`gsrnamespace=6`) with `formatversion=2`, `maxlag=5`, descriptive `User-Agent`, and automatic `intitle:` CirrusSearch fallback if Wikimedia returns `cirrussearch-too-busy-error`.
- **Filtering & Safety:** Strictly excludes `.mid`/`.midi`, documents, images, and video containers; strips all HTML tags from `extmetadata` fields before rendering; marks missing, ambiguous, or "fair use"/"copyrighted" licences as `pending-review`.

---

## 2. Conservative Rights & Licence Engine

Implemented in `src/audio/services/audio-rights.service.ts`.

### Core Rules
1. **Never coerce `"unknown"` to `true`.** Every right (`playback`, `download`, `audiovisualSync`, `modification`, `commercialUse`, `exportEligible`) is typed as `boolean | 'unknown'`.
2. **Distinguish Recording Rights vs Composition Rights.** Every `AudioLicence` carries separate `recordingRights` and `compositionRights` descriptors so users understand that a Creative Commons recording of a copyrighted musical work may require separate composition clearance.
3. **Strict Licence Classification:**

| Licence Category | Preview | Save Local | Wrapped Sync | Trim/Edit | Commercial Use | Export Eligible | Attribution Required |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `techspace-first-party` | `true` | `true` | `true` | `true` | `true` | `true` | Optional credit |
| `cc0` / `public-domain` | `true` | `true` | `true` | `true` | `true` | `true` | No |
| `cc-by` | `true` | `true` | `true` | `true` | `true` | `true` | **Yes** |
| `cc-by-sa` | `true` | `true` | `true` | `true` | `true` | `true` (with ShareAlike notice) | **Yes** |
| `cc-by-nc` / `cc-by-nc-sa` | `true` | `true` | `true` | `true` | `false` | `true` (non-commercial warning) | **Yes** |
| `cc-by-nd` / `cc-by-nc-nd` | `true` | `false` | `false` | `false` | `false` (`nc-nd`) / `'unknown'` | **`false` (blocked)** | **Yes** |
| `user-declared` (confirmed) | `true` | `true` | `true` | `true` | `'unknown'` | `true` (user responsibility) | No |
| `unknown` / `restricted` / `all-rights-reserved` | `true` (preview only) | `false` | `'unknown'` / `false` | `'unknown'` / `false` | `'unknown'` / `false` | **`false` (blocked)** | Review required |

---

## 3. Prohibited & Explicitly Disabled Sources

- **YouTube Audio Downloading / Extraction:** Explicitly prohibited and not implemented. YouTube discovery remains strictly limited to official visible playback / external links.
- **SaveFrom.net / Arbitrary Proxy Scrapers:** Strictly prohibited and blocked by the server provider allowlist (`openverse`, `wikimedia` only).
- **Freesound:** Remains disabled unless explicit commercial licensing approval is obtained and configured.
