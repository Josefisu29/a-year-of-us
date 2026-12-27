# Security and privacy notes — A Year of Us v3.1.0

## Threat model and design

The default product is a local personal workspace. The browser profile and device are the primary trust boundary. A Year of Us does not operate an account server or a central application database.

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
- Selected photographs and videos receive a lightweight client-side magic-byte check against the declared media type and are stored in the browser's separate IndexedDB media store. This is format sanity checking, not antivirus scanning or a substitute for server-side validation if cloud uploads are added later. Existing Firestore workspace-record sync does not transfer these media blobs to another device.
- JPEG imports through Wrapped Studio remove common EXIF/XMP APP1, IPTC/Photoshop APP13 and comment segments. This is not a universal metadata scrubber: PNG, WebP, AVIF, GIF and video metadata are not stripped automatically. Do not assume every uploaded file is free of location or identifying metadata.
- Self-contained HTML keepsakes embed selected photos/videos. Treat the exported file as a copy of the included personal media and share it only with intended recipients. The exporter has a 24 MB total source-media limit.
- Public Wrapped URL-fragment links contain text only, not selected photos/videos. They are not encrypted, password-protected, server-revocable or private. Anyone who receives or is forwarded the URL can read the included text.
- Guest media hosting, server-managed media retention, link revocation and remote access control are not implemented in v3.1.0.
- The browser print/PDF stylesheet hides video elements. Use the standalone HTML keepsake when the recipient needs the playable selected video clips.

### Public keepsake links

Public links encode a limited selected message in a URL fragment. They are not encrypted, revocable server records, or a private album system. Anyone who obtains the URL can read the content. Do not include sensitive information.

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
