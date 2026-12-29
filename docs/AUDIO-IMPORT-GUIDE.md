# My Audio — Local Audio Import & Management Guide

**Project:** A Year of Us (*An experience by The TechSpace*)

---

## 1. Supported Formats & Limits

| Format | Extensions | Validated Container Signature (Magic Bytes) | Notes |
| --- | --- | --- | --- |
| **MP3** | `.mp3` | `ID3` tag or MPEG frame sync (`0xFF 0xE0+`) | Broadest cross-browser support |
| **WAV** | `.wav` | `RIFF....WAVE` | Zero-RAM WAV header duration parsing supported |
| **M4A / AAC** | `.m4a`, `.aac` | ISO-BMFF `ftyp` box or ADTS sync (`0xFF 0xF0+`) | Native playback in Chromium, Safari, Firefox |
| **OGG / OPUS** | `.ogg`, `.oga`, `.opus` | `OggS` capture pattern | Supported in Chromium/Firefox; browser capability shown in Storage Manager |
| **FLAC** | `.flac` | `fLaC` stream marker | Lossless; mind file size limits on mobile |
| **WebM Audio** | `.webm` | EBML header (`0x1A 0x45 0xDF 0xA3`) | Audio-only WebM container |

- **Excluded Formats:** MIDI (`.mid`, `.midi`) and non-audio/spoofed files (such as renamed text, HTML, images, or executables) are rejected before storage.
- **Maximum File Size:** Configurable up to **100 MB** (`MAX_USER_AUDIO_BYTES` in `src/lib/sound/audioMetadataService.ts`).

---

## 2. Import Pipeline (Step by Step)

1. **Pre-Flight Checks (`audio-validation.service.ts`):**
   - Verifies file is non-empty and within the 100 MB limit.
   - Rejects `.mid`/`.midi` and disallowed extensions/MIME types.
   - Reads only the leading header bytes (`file.slice(0, 64)`) to verify the true container signature (prevents spoofed extensions such as plain text renamed to `.mp3`).
   - Checks `HTMLAudioElement.canPlayType()` to warn or prevent storing unplayable formats on the current browser.
2. **Metadata Extraction (`audio-metadata.service.ts` & `audioMetadataService.ts`):**
   - Uses lightweight `HTMLAudioElement` (`loadedmetadata`) and direct RIFF/WAVE binary header parsing first so large files do not exhaust mobile RAM via full `AudioContext.decodeAudioData()`.
3. **Quota & Duplicate Protection (`audio-import.service.ts`):**
   - Checks `navigator.storage.estimate()` headroom before writing.
   - Computes a Web Crypto **SHA-256 checksum** (`crypto.subtle.digest('SHA-256', ...)`) to detect duplicate imports and avoid wasting device storage.
4. **Private Persistence (`audio-storage.service.ts` & `mediaStore.ts`):**
   - Stores the audio blob and structured metadata in IndexedDB (`ayou_media_vault_v1`, schema v2) with rollback if metadata persistence fails.
   - Files remain strictly private on the user's device and are never uploaded automatically.

---

## 3. Managing Your Audio Library

Inside **Sound Studio → My Audio**:
- **Device Audio Storage Manager (`AudioStorageManager.tsx`):** Shows total local audio file count, total MB used, overall browser storage quota bar, max file limit, and live browser format playback capabilities.
- **Search & Filter:** Filter saved tracks by title, creator/artist, filename, category, or tags.
- **Rename / Tag:** Inline editor updates track title, creator, category, and comma-separated normalized tags in both workspace state and IndexedDB (`audioAssets`).
- **Details (`AudioDetailsPanel.tsx`):** Opens the full metadata and conservative `LicenceDetails` dialog.
- **Rights Confirmation:** Checking *"I confirm that I own this audio or have permission to use it"* unlocks attaching the track to a Wrapped story and exporting video.
- **Backup & Restore (Workspace Backup v4):** Local `My Audio` blobs are included in encrypted/portable workspace backups (`audioPayloads`) and verified by magic-byte signature before restore.
