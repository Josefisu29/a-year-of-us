# Sound Studio & Audio Discovery Security Architecture

**Project:** A Year of Us (*An experience by The TechSpace*)

---

## 1. Credential & Secret Isolation

- `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET` are read **strictly on the Node/Express server** (`server/services/openverse-auth.service.ts`) via `process.env`.
- Zero audio provider secrets are prefixed with `VITE_`, bundled into `dist/`, logged to stdout/stderr, or returned by `/api/audio/providers*`.
- `redactSensitiveValues()` in `server/middleware/audio-security.middleware.ts` strips bearer tokens, client secrets, and API keys from any error string before returning HTTP responses.

---

## 2. SSRF Protection & Strict Provider Allowlist

- `GET /api/audio/search` enforces an explicit remote provider allowlist (`openverse`, `wikimedia` only). Any unrecognized or prohibited provider (e.g., `savefrom`, `youtube`, arbitrary hostnames) returns **HTTP 400** (`Unsupported audio provider(s)`).
- `sanitizeExternalUrl()` rejects `javascript:`, `data:`, `file:`, `ftp:`, non-HTTPS/HTTP schemes, credentials in URLs, loopback addresses (`127.0.0.1`, `localhost`, `::1`), link-local / cloud metadata IPs (`169.254.169.254`), and private RFC 1918 ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
- No open URL proxy or arbitrary audio downloader endpoint exists.

---

## 3. Input Validation, Rate Limiting & Fault Isolation

- **Query Sanitization (`sanitizeAudioSearchQuery`):** Strips control characters, caps query length, and rejects empty search terms (`HTTP 400`).
- **Provider Item ID Validation (`isValidProviderItemId`):** Validates Openverse UUIDs and Wikimedia numeric page IDs / safe `File:` titles before calling upstream APIs (`HTTP 400` on malformed IDs).
- **Bounded Pagination & Per-IP Rate Limiting (`AudioRequestLimitService`):** Bounds `page` (1–20) and `pageSize` (1–25); returns `HTTP 429` with `Retry-After` header when per-IP limits are exceeded.
- **Provider Fault Isolation:** `Promise.allSettled()` ensures a timeout, rate limit, or outage on one provider never breaks search results from the other providers.

---

## 4. Untrusted Metadata & XSS Prevention

- Wikimedia Commons `extmetadata` fields (`Artist`, `Credit`, `ObjectName`, `ImageDescription`, `UsageTerms`, `LicenseShortName`) frequently contain raw HTML markup. `stripHtmlToPlainText()` sanitizes every field server-side into plain text before JSON serialization.
- All UI components (`LicenceDetails`, `AudioDetailsPanel`, `AttributionPanel`, `AudioStorageManager`, `UniversalAudioSearch`, `SoundStudio`) render metadata strictly through React JSX text interpolation — zero `dangerouslySetInnerHTML`.
- All external links include `target="_blank" rel="noopener noreferrer"`.

---

## 5. Local File Upload & Backup Restore Hardening

- **Container Signature Verification (Magic Bytes):** Both My Audio imports (`audio-validation.service.ts`) and Workspace Backup v4 restores (`audio-backup.service.ts`) inspect binary file headers (`RIFF/WAVE`, `ID3` / MPEG sync, `OggS`, `fLaC`, ISO-BMFF `ftyp`, ADTS, EBML) and reject spoofed payloads, MIDI files, and oversized files (>100 MB).
- **Local-First Privacy:** Personal audio files are stored exclusively in browser IndexedDB (`ayou_media_vault_v1`) and are never uploaded automatically to any server.
- **Atomic Rollback:** Failed IndexedDB writes during import or backup restoration roll back partially written blobs so local storage never accumulates orphaned files.
