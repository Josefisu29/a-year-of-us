# Changelog — A Year of Us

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
