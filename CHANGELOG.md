# Changelog — A Year of Us

## v3.1.0 — 2026 Wrapped Studio

### Added
- Dedicated 2026 Wrapped Studio integrated into the existing workspace and homepage.
- Original 18-template registry across Wrapped, Creator, People, Gratitude and New Year collections, with template-specific scene ordering and visual treatments.
- Wrapped project records with safe legacy-workspace migration; projects are included in local workspace saves, workspace backups and optional workspace record sync.
- Guided story editor for personal, creator, family, friendship, relationship, appreciation and community experiences.
- Photo/video selection from the device and existing Media Library, media reordering, file limits, signature checks, SHA-256 duplicate checks for files up to 25 MB and local IndexedDB persistence.
- Recipient/people selection from the existing directory and user-entered names.
- Recipient-style scene preview with opening, media, statistics, milestones, reflection, people, gratitude and closing scenes; shared recipients can navigate the text-only story scene by scene.
- Shareable text-only Wrapped fragment links with payload validation and a dedicated recipient page; the share flow warns that media is not carried in the link.
- Self-contained HTML keepsake export that follows the template scene order and embeds selected local media (24 MB source-media ceiling), plus browser print-to-PDF.
- Local JPEG metadata stripping for common EXIF/XMP, IPTC/Photoshop and comment segments while preserving image data and ICC profiles.

### Improved
- Home page now features the 2026 Wrapped campaign entry point.
- Mobile navigation includes direct access to Wrapped Studio.
- Workspace migration defaults older records to an empty Wrapped collection without discarding existing data.
- Service-worker shell cache is versioned to v3.1.0 so clients request the upgraded application shell.
- Imported media tags and Memory Library usage labels now follow the Wrapped project year; print-oriented previews use the A4 page ratio.
- Media Library usage checks now protect photos/videos still referenced by a Wrapped project from deletion; workspace record counts include Wrapped projects.
- Three functional palettes are applied consistently to editor previews, recipient links and HTML keepsakes.
- Export stops with a visible error if selected media is missing instead of silently omitting it.
- Tests cover Wrapped project migration, public Wrapped payload validation, all 18 template IDs, theme palettes and JPEG metadata stripping.

### Explicit limitations
- Guest and signed-in creation both work locally. Existing Google sign-in and optional workspace sync are reused; cloud media hosting is not added by this release.
- Workspace cloud sync can carry Wrapped project text/metadata when enabled, but the existing IndexedDB media blobs remain on the current browser/device.
- Public Wrapped links contain bounded text only. Photographs and videos must be shared through the self-contained HTML keepsake or another user-controlled file-sharing method.
- QR-code generation, hosted guest media, server-managed link revocation, collaborative Wrapped editing, AI-assisted media analysis, scene-level drag-and-drop, MP4 rendering and ZIP project packages are not implemented in this release.
- JPEG metadata removal is limited to common JPEG metadata segments. Other image formats and video files are not metadata-stripped automatically.
- Full semantic typecheck, production Vite build and browser/device QA remain unverified because dependency installation timed out in this environment.

## v3.0.0 — Local-first major rebuild

### Added
- Memory Library with albums, folders, stories, tags, people/location metadata, multi-asset photo/video attachments, search, collection export and a cross-module media shelf with safe deletion of unreferenced files.
- Celebration Engine with event management, downloadable invitations, guest lists, guestbook, RSVP exchange and calendar files.
- Creative Studio with editable card layouts, typography, alignment, image placement, frames, colours, saved designs and PNG/JPG/HTML/print-to-PDF exports.
- Letters & Journal with complete letter content, entries, tags, local attachments, local date reminders and standalone exports.
- Our Circle package exchange with ECDSA P-256 device-key signatures, encrypted contribution packages and optional WebRTC transfer. Corrected contribution/snapshot export so signed content is encrypted exactly once before sharing.
- Year in Review with monthly chapters, annual summaries, optional private journal inclusion and standalone HTML yearbooks.
- Moments Calendar month/week/agenda views and ICS import/export.
- Business Appreciation with recipient CSV handling, deduplication, per-recipient approval and exportable communications.
- Separate IndexedDB media store and encrypted AES-256-GCM backup format. Concurrent media preview requests share one cached object URL to avoid duplicate URL creation/revocation races.

### Improved
- First launch starts with a clean personal workspace rather than seeded demo activity.
- Workspace migration preserves the v2 data structure and adds new module collections.
- Storage read failures fail closed rather than silently becoming a new empty workspace.
- Backup validation and restore rollback handling were strengthened.
- Calendar calculations use local date parsing and anchored recurrence rules to avoid UTC shifts and month-end drift.
- Service-worker shell cache, PWA PNG icons and mobile layouts were updated.
- Default direct transfer uses local network ICE candidates only; public STUN discovery is optional and off by default.
- Removed bundled demo-record fixtures so the application starts clean and personal.

### Explicit limitations
- No application server or hosted database is required for core usage.
- No automatic cloud sync or guaranteed remote notification delivery.
- Circle signatures verify device-key possession, not real-world identity.
- WebRTC transfer may fail without a TURN relay; encrypted file exchange is the fallback.
- Local browser records are not encrypted at rest by this release.
- Production build, full typecheck and physical-device QA remain to be run in a dependency-enabled environment.
