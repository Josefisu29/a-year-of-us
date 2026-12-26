# Security and privacy notes — A Year of Us v3.3.0

## Threat model and design

A Year of Us remains **local-first by default** (IndexedDB workspace + separate IndexedDB media store), and v3.2.0–v3.3.0 add an optional, controlled Express backend (`server.ts`) for Cloud Media Synchronisation, Guest Cloud Media Hosting, Hosted Link Revocation, Password-Protected Sharing, AI-Assisted Storytelling, and compliant Music Discovery.

### v3.3.0 Sound Studio, Music Discovery & Audio Rights Enforcement

- **No unofficial scraping or stream extraction**: Production code never embeds unofficial `ytmusicapi` scrapers, never extracts YouTube audio streams, never hides YouTube players, and never collects browser cookies or unnecessary Google OAuth scopes.
- **Server-only YouTube Data API key & rate limiting**: `YOUTUBE_API_KEY` is read exclusively server-side inside `server/musicDiscoveryService.ts` and never sent to the browser or requested in the UI. Music discovery routes (`/api/music/*`) validate region codes, video IDs, and query lengths, cache responses with TTLs, and apply per-IP sliding-window rate limiting.
- **Visible official YouTube embeds only**: YouTube previews render strictly inside visible, unobstructed 16:9 `youtube-nocookie.com/embed/{videoId}` frames with `Referrer-Policy: strict-origin-when-cross-origin` and clear *Discovery Preview Only — Not Licensed for Video Export* notices.
- **Private user audio validation**: Locally uploaded audio files in *My Audio* are checked against an allowlist of audio MIME types, a 30 MB ceiling, and binary magic-byte header signatures (`ID3`/MPEG sync, `RIFF....WAVE`, `OggS`, `ftyp`, `fLaC`, EBML/WebM), and stored privately in the local IndexedDB media store.
- **Export rights enforcement**: Before MP4 rendering, `audioExportAdapter.ts` and `POST /api/music/validate-export` block any YouTube discovery item, unverified source, or user audio without explicit rights confirmation.

### v3.2.0 Hosted Link Security, Password Protection & Revocation

- **Hosted vs. static links**: Only server-hosted links (`#hosted=<shareId>`) support server-enforced passwords, expiration and revocation. Legacy `#share=` URL-fragment links embed text directly in the URL and cannot be revoked remotely; the interface states this clearly.
- **Unpredictable identifiers & hashed owner tokens**: Hosted links use 128-bit random `base64url` share IDs and 192-bit owner management tokens stored server-side exclusively as SHA-256 hashes verified with `crypto.timingSafeEqual`.
- **Password storage & verification**: Link passwords are never stored in plaintext and are never verified in client code. The server hashes passwords using `crypto.scryptSync` with a unique 16-byte random salt per password and compares digests with `crypto.timingSafeEqual`.
- **Brute-force protection**: Password unlock attempts (`POST /api/hosted/:shareId/unlock`) enforce per-`(clientIp, shareId)` rate limiting with progressive lockout windows and uniform error messages so attackers cannot enumerate valid links or passwords.
- **Short-lived in-memory access tokens**: Unlocking a protected link returns a short-lived HMAC-SHA256 Bearer token bound to `(shareId, passwordVersion, exp)`. The client holds this token strictly in React memory (never `localStorage`) and presents it on **both** the story manifest request and every hosted media request.
- **Immediate invalidation**: Revoking, expiring, deleting, or changing/removing a link's password immediately blocks subsequent manifest and media fetches (`410 Gone` or `401 Unauthorized`) and invalidates all previously issued unlock tokens via `passwordVersion` rotation.
- **Server-side media validation & path confinement**: Every uploaded hosted or cloud media file is verified server-side against allowed MIME types, size limits and file-header magic bytes, and all filesystem paths are strictly confined inside `HOSTED_STORAGE_DIR` using `path.resolve` + `path.sep` boundary checks.

### v3.2.0 Cloud Media Synchronisation

- Cloud media uploads use SHA-256 integrity verification, deduplication and resumable chunked transfer for larger files.
- Project sync enforces optimistic version checks (`baseVersion`): stale writes never silently overwrite newer work; instead the server returns `409 Conflict` and preserves a recoverable conflict snapshot for explicit user resolution.
- `deriveProjectSyncState()` never marks a Wrapped project as `Synced` while any referenced media asset is still pending, uploading or failed.

### v3.2.0 AI-Assisted Storytelling Privacy

- AI storytelling is strictly opt-in: every request to `POST /api/ai/story` requires `consentGranted: true` and only sends the explicit text/context submitted by the user (never background media blobs or unshared workspace records).
- API keys (`GEMINI_API_KEY`) stay exclusively on the server and are never exposed to the browser or requested in the UI.
- Prompts instruct the model never to fabricate memories, dates or names, and all suggestions are presented as editable drafts alongside the user's original text.

### Data storage

- Workspace records are stored in IndexedDB.
- Photographs, videos and attachments are stored as blobs in a separate IndexedDB database.
- The browser may evict site data, especially under storage pressure or in private browsing. Requesting persistent storage is best-effort and is not a backup guarantee.
- Workspace records/media are not encrypted at rest by this release. Protect the operating-system account and device, and do not use shared/public profiles for sensitive content.

### Encrypted backups

- Backup packages use AES-256-GCM with a random salt and IV.
- Key derivation uses PBKDF2-SHA256 with 310,000 iterations.
- A passphrase of at least 12 characters is required by the application. Prefer a unique longer passphrase.
- The authentication tag detects tampering. A wrong passphrase or modified ciphertext should fail decryption.
- The passphrase is not stored in the backup. Losing it means the backup cannot be decrypted.
- Backups can contain personal information and media. Store them securely and share them intentionally.

### Circle signatures and encryption

- Local device signing identity uses ECDSA P-256.
- Signed payloads detect changes and demonstrate that a signer possesses the private key corresponding to the included public key.
- The fingerprint is self-presented. It is not a verified human identity, certificate authority or server-backed account.
- Circle roles are client-side workflow controls. A modified client or a person with an exported package can bypass local UI restrictions.
- Encrypted contribution packages require sharing a passphrase out-of-band. Never send the passphrase in the same public channel as the package.
- Recipients can retain copies of data already received. No-server revocation cannot delete copies on another offline device.

### 2026 Wrapped Studio media and sharing

- Wrapped Studio only processes media that the user explicitly selects. It does not scan the device gallery in the background.
- Selected photographs and videos receive client-side and (when hosted/synced) server-side magic-byte checks against the declared media type.
- JPEG imports through Wrapped Studio remove common EXIF/XMP APP1, IPTC/Photoshop APP13 and comment segments. PNG, WebP, AVIF, GIF and video metadata are not stripped automatically.
- Self-contained HTML keepsakes embed selected photos/videos (24 MB source-media ceiling). Treat exported files as copies of the included media.
- Static `#share=` public URL-fragment links contain text only and are not password-protected or revocable. Use Hosted Cloud Links (`#hosted=`) whenever password protection, photo/video delivery, expiration or revocation is required.
- Note that recipients who already downloaded or screenshotted media before a link was revoked can still retain their local copy; revocation stops all future access via the hosted link and hosted media endpoints.

### Public keepsake links

Static `#share=` public links encode a limited selected message in a URL fragment. They are not encrypted or server-revocable. Anyone who obtains the URL can read the text. Use `#hosted=` links when access control is required.

### Direct transfer

WebRTC DataChannels use DTLS encryption in transit. The current implementation exchanges session descriptions manually. Host-candidate discovery is the default; users can opt in to a public STUN service for cross-network connection discovery. No TURN relay is bundled. A direct path may fail behind restrictive NATs/firewalls. STUN can expose connection metadata such as the public network address to its provider, but it does not carry the file contents. Use encrypted file export/import as a fallback. File transfer is limited to 100 MB by the interface.

### Notifications and delivery

Local reminder checks require the app to be active and permission to display notifications. Browser notification and service-worker behaviour varies. Remote Web Push requires an independently operated trusted sender with the private VAPID key. The frontend only handles subscription setup; it cannot send remote pushes securely on its own. Email, SMS and campaign delivery are not implemented.

## Recommended user practices

1. Keep the device operating-system account protected.
2. Export encrypted backups regularly and keep more than one copy.
3. Store the recovery passphrase separately from the backup archive.
4. Share Circle invitations/packages only with intended recipients.
5. Treat all shared copies as persistent: leaving a Circle does not recall previously downloaded data.
6. Review public keepsake content before sharing a link.
7. Do not treat a device signing fingerprint as proof of someone's real identity.

## Release security work still required

- Full dependency audit and software composition review after installation.
- Semantic typecheck, production build and source-map/secrets review.
- Browser security review, CSP/headers on the static host and dependency vulnerability scan.
- Import fuzzing and large-file/quota tests.
- E2E tests for data deletion, failed restore rollback, media orphan cleanup and multi-tab concurrency.
- Physical-device tests on Android/iOS and supported desktop browsers.
