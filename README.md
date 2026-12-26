# A Year of Us — v3.2.0

**Every moment. Every person. Every reason to be grateful.**

A Year of Us is a personal, year-round storytelling and memory-keeping platform in collaboration with **The TechSpace** — combining local-first IndexedDB resilience with optional cloud media sync, guest cloud hosting, secure password-protected/revocable sharing, QR keepsake cards, scene drag-and-drop editing, video trimming, real MP4 rendering, AI-assisted storytelling and individual recipient appreciation campaigns.

## Release status

**v3.2.0** upgrades v3.1.0 with all 10 platform features while preserving full backward compatibility with existing v2/v3.1 workspaces and local-first operation. See `FEATURE_MATRIX.md` and `RELEASE_REPORT.md` for transparent verification results and external configuration notes (`GEMINI_API_KEY` for live AI storytelling; `HOSTED_STORAGE_DIR` for persistent hosted/cloud storage).

## Product modules

0. **2026 Wrapped Studio (v3.2.0)** — 18 original storytelling templates, 8-step studio (`Story` + AI Assistant, `Media`, `People`, `Scenes` drag-and-drop workspace, `Video` trimming & soundtrack studio, `Theme`, `MP4` WebCodecs renderer, `Share & QR`), guest & registered cloud hosting, password protection, link revocation, QR code cards, HTML keepsakes and print-to-PDF.
1. **My Appreciation Campaigns** — multi-recipient personal appreciation campaign manager linked to My People & Wrapped templates, per-recipient customization, strictly isolated hosted/fragment links + QR codes, HTML keepsake and CSV export.
2. **Memory Library** — albums, folders, stories, multiple photo/video attachments, people names, tags, location, search, collection export and a cross-module media shelf with sync states and reference-safe deletion.
3. **Celebration Engine** — birthdays, graduations, weddings, anniversaries, reunions, achievements and custom occasions; invitations, guest lists, RSVP exchange, guestbook and calendar files.
4. **Creative Studio** — editable card composition, typography, alignment, frame, accent colour, themes, photographs, saved designs, PNG/JPG export, HTML keepsakes and print-to-PDF.
5. **Letters & Journal** — full letters (including sealed time-capsule dates), private journal entries, tags, attachments, local scheduled-date reminders and standalone exports.
6. **Our Circle** — local shared spaces, signed invitations/contribution packages, encrypted package exchange, optional WebRTC transfer and optional live collaborative circles.
7. **Year in Review** — annual chapters assembled from saved experiences, memories, occasions, celebrations and optionally private journal entries; exports a standalone HTML yearbook suitable for browser printing to PDF.
8. **Moments Calendar** — month, week and agenda views, birthdays, recurring occasions, event management and ICS import/export.
9. **Business Appreciation** — recipient lists, CSV import/export, personalised campaign drafts, per-recipient approval and downloadable communication files.

### Optional server configuration (`.env.example`)

- `GEMINI_API_KEY` — enables live AI-assisted storytelling via server-side `/api/ai/story` (`@google/genai`). Without this variable, the assistant remains transparently marked unconfigured and never fabricates responses.
- `HOSTED_STORAGE_DIR` — directory for hosted links, guest cloud uploads and registered cloud media sync (defaults to `.data/hosted`).
- `HOSTED_MAX_IMAGE_MB`, `HOSTED_MAX_VIDEO_MB`, `GUEST_DEFAULT_RETENTION_DAYS`, `GUEST_MAX_RETENTION_DAYS`, `GUEST_QUOTA_MB`, `CLOUD_USER_QUOTA_MB` — configurable storage limits and guest retention bounds.

## No-server architecture

The application does not require an application server, Firebase, a hosted database, an account or a continuously running backend for its core personal features.

- **React + TypeScript + Vite** — application and build tooling.
- **IndexedDB** — workspace records and separate media blobs.
- **Web Crypto API** — encrypted backup packages and device-key signatures.
- **Service Worker** — app-shell caching and offline reopening after the first successful visit.
- **Web Share / file downloads** — portable sharing and transfer. The new Wrapped text link intentionally excludes photographs/videos; a self-contained HTML keepsake can embed selected media within the documented export limit.
- **WebRTC DataChannel** — optional direct browser-to-browser file transfer when the network permits it.
- **Static hosting** — serves the built HTML/CSS/JavaScript. It does not run application APIs or own user data.

### What works without an application server

Creating and editing local records, albums, designs, celebrations, letters, journal entries, calendars and yearbooks; local media storage; encrypted backups; manual Circle package exchange; ICS import/export; and local reminders while the application is open or active.

### What is deliberately not claimed

There is no guaranteed guest media hosting, hosted public Wrapped gallery, server-managed Wrapped link revocation, server-enforced Circle role, remote email/SMS delivery, or guaranteed push delivery. Optional Google sign-in and Firestore workspace-record sync are present but have not been live-verified in this source environment. A static web application cannot reliably deliver background notifications to arbitrary devices without a push sender. The optional Web Push subscription support is only a registration foundation; a trusted sender and private VAPID key would still be needed.

WebRTC file transfer uses manual offer/answer exchange. The default is host-candidate discovery only (no STUN/TURN service). Users can opt in to a public STUN service for some cross-network paths; this shares connection metadata with that provider but does not relay the file. No TURN relay is included, so direct connections may still fail on restrictive networks. DTLS protects the WebRTC data channel in transit, but it does not by itself validate who the other participant is. Use the encrypted package fallback for portable transfers.

## Local storage and privacy

- The first launch creates an **empty personal workspace**. Demo fixtures are not generated or loaded in this release.
- Workspace records are stored in IndexedDB. Media files are stored separately as blobs in a second IndexedDB database.
- If IndexedDB is unavailable, the app has a small localStorage fallback for basic workspace data. The media library requires IndexedDB.
- Browser storage belongs to the current browser profile and origin. It is not automatically shared with another browser, computer or phone.
- Browser storage is **not encrypted at rest by this release**. Device login, full-disk encryption and physical-device security remain important. Do not use a shared/public device for sensitive personal records.
- The encrypted `.ayou` backup uses AES-256-GCM with a PBKDF2-SHA256-derived key. Choose a strong passphrase and keep it separately. Losing the passphrase means the encrypted backup cannot be recovered.
- Circle package signatures prove possession of the signing device's private key and detect content modification. They do **not** prove a person's real-world identity, establish a trusted identity authority or stop a malicious person from creating a different key.
- Circle permissions are local workflow rules, not server-enforced access controls. Share only with people you trust. A recipient can retain an exported copy after leaving a Circle; revocation cannot erase an offline copy already received.
- Public keepsake links carry their selected text in the URL fragment. Treat a link as public to anyone who obtains it. The payload is not a private encrypted gallery and contains no selected workspace or attached media.
- Use **My Space → Export backup** regularly. The browser may clear storage, a device can be lost, and a PWA cache is not a backup.

## 2026 Wrapped Studio

- Guest users can create without registration; signed-in users can use the same editor. Existing Google sign-in and optional workspace-record sync are exposed from My Space.
- Wrapped project text and settings are saved in the local workspace and included in workspace backups. When optional Firestore sync is enabled, the workspace record can sync; local IndexedDB media blobs do not sync through the current cloud-sync implementation.
- The 18 original templates share a reusable story model but use different visual configurations and scene ordering. The current editor supports story fields, photo/video selection and reordering, people selection, three functional theme palettes, four output-format previews and a navigable scene-by-scene recipient preview. The exported HTML follows the same generated scene order. It is not yet a frame-by-frame video editor or drag-and-drop timeline editor.
- Text-only share links contain no media and are readable by anyone who obtains the link. The recipient view is a public unlisted text experience, not a private encrypted gallery.
- The self-contained HTML keepsake follows the selected template scene order and embeds selected photos/videos up to 24 MB total source media. Missing selected media now stops export with an explicit error instead of being silently omitted. Larger projects should be split or shared through the encrypted workspace backup. PDF uses the browser print dialog; video elements are hidden in print output and should be shared in the HTML keepsake. MP4, QR generation, ZIP project export, guest cloud media hosting, individual recipient-link management and server-managed link revocation are not in this release.
- Common JPEG EXIF/XMP, IPTC/Photoshop and comment segments are removed when JPEGs are added through Wrapped Studio. Media Library deletion is blocked while an asset remains referenced by a Wrapped project. Other image formats and videos are not metadata-stripped automatically.

## Media and export limits

Media is stored as local blobs, not embedded into every workspace record. Exports that embed media can become large; individual exporters skip or limit oversized items and report omissions. Direct file transfer currently accepts files up to 100 MB. For larger archives, use the backup/export flow and split content into smaller packages.

- Creative Studio: PNG and JPG via Canvas; PDF via the browser print dialog; standalone HTML export.
- Year in Review: standalone HTML with supported attached media; open the file and choose Print → Save as PDF.
- Letters and Journal: standalone HTML exports; supported attachments may be embedded, subject to size limits.
- Celebration: downloadable invitation/guestbook and RSVP/ICS exchange; it does not send invitations automatically.
- Business Appreciation: campaign drafts and per-recipient HTML/CSV exports; it does not send emails or messages.

## Run locally

Requires Node.js 20.19+ (or a compatible current LTS) and npm.

```bash
npm install
npm run dev
```

Other commands:

```bash
npm test             # Node-based automated tests
npm run check:syntax # TypeScript/TSX syntax validation
npm run typecheck    # Full TypeScript type check (after npm install)
npm run build        # Type check and Vite production build
npm run preview      # Preview the production build
```

The project dependencies must be installed before `typecheck`, `build` or `preview` can run. This source archive intentionally does not include `node_modules`.

## Static deployment

```bash
npm run build
```

Deploy the generated `dist/` directory to any static HTTPS host that supports SPA fallback to `index.html`. No application server is required. HTTPS (or localhost during development) is required for many secure-browser capabilities such as Web Crypto, service workers, clipboard access and WebRTC.

If deployed below a subpath, retain the relative Vite base configuration and ensure the static host serves the app shell for the deployment path. Test the installed PWA and all share/return URLs on the real deployed URL before launch.

## Backups and migration

1. Export a backup before changing browsers, reinstalling, clearing site data or upgrading a significant release.
2. Prefer the encrypted `.ayou` backup. Use a passphrase of at least 12 characters; a longer unique passphrase is better.
3. Keep the backup and passphrase in separate safe locations.
4. On the new device, install/open the same application origin, choose Restore and select the backup.
5. Confirm the workspace and media counts after restore. Do not clear the old device until the new copy has been checked.
6. The importer validates package shape and integrity before applying it. Import/restore is still a user-controlled operation; keep a separate pre-restore backup.

The importer maintains backward-compatible workspace fields for v2 archives. It cannot recover media that was never included in the source backup or that was previously deleted from the browser.

## Manual release checklist

- [ ] Install dependencies in a network-enabled environment.
- [ ] Run `npm test`, `npm run check:syntax`, `npm run typecheck` and `npm run build`.
- [ ] Test first launch and confirm the workspace is empty, not populated with demo records.
- [ ] Create, edit, search, export and delete memories with several image/video attachments.
- [ ] Confirm deleting a memory/album does not leave orphan media blobs.
- [ ] Test recurring birthdays, leap-day handling, month-end recurrence and ICS round-trip.
- [ ] Create a celebration, export an invitation, import an RSVP and inspect the guestbook.
- [ ] Save/edit/export a design in PNG/JPG/HTML and print to PDF.
- [ ] Create/edit/export a letter and journal entry with attachments and check local reminder behaviour.
- [ ] Generate a yearbook with and without private journal entries; inspect exported media and privacy.
- [ ] Import/export Business recipient CSV; verify recipient approvals and the generated per-recipient files.
- [ ] Test encrypted backup with correct/wrong passphrase and tampered archive; restore on another browser profile.
- [ ] Test Circle invite and contribution exchange using two separate browser profiles and separate passphrase sharing.
- [ ] Test WebRTC on same Wi-Fi and at least two different networks; confirm file fallback works when direct transfer fails.
- [ ] Test offline reopening, quota/storage-denied states, backup recovery and multi-tab database upgrades.
- [ ] Test responsive layout, keyboard navigation, screen-reader labels, reduced motion and real Android/iOS devices.

## Project identity

A personal project in collaboration with **The TechSpace**.
