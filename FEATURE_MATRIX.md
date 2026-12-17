# Feature and verification matrix — v3.0.0

Status vocabulary: **Implemented locally** means source workflows exist; **Automated-tested** means an included automated test covers the relevant helper/contract; **Not integration-verified** means a live browser, device, remote service or complete build check is still required.

| Module / capability | v3.0.0 status | Boundaries / remaining verification |
|---|---|---|
| Overview, appreciation and greetings | Implemented locally | Browser workflow and responsive QA required |
| People directory | Implemented locally | Calendar/contact integration not connected |
| Memory Library | Implemented locally | Browser QA for image/video lifecycle, quota and large collections required |
| Albums and folders | Implemented locally | Multi-tab concurrent edits need browser testing |
| Celebration Engine | Implemented locally | No automatic email/SMS; RSVP exchange is a file workflow |
| Creative Studio | Implemented locally | PNG/JPG Canvas export; PDF is browser print-to-PDF |
| Letters and Journal | Implemented locally | Local reminder checks only while app is active; no automatic delivery |
| Our Circle | Implemented locally | Signed/encrypted packages; client-managed roles, no identity authority or live cloud sync |
| WebRTC transfer | Implemented locally | Requires manual signaling; STUN only, no TURN; network compatibility not guaranteed |
| Year in Review | Implemented locally | HTML yearbook; PDF through browser print; media size limits apply |
| Moments Calendar | Implemented locally | ICS import/export; external calendar account sync not connected |
| Business Appreciation | Implemented locally | Draft/approval/export only; does not send campaigns |
| IndexedDB workspace | Implemented locally | IndexedDB quota, persistence and private browsing behaviour require device testing |
| Media IndexedDB | Implemented locally | Browser storage limits and deletion lifecycle require device testing |
| Encrypted backups | Automated-tested | AES-GCM, wrong-passphrase and tamper tests pass; cross-browser restore QA required |
| Circle signatures | Automated-tested | Valid signatures verify and changed content is rejected; trust/identity still requires out-of-band verification |
| Calendar/date helpers | Automated-tested | Test suite covers date parsing, recurrence and ICS basics |
| PWA shell/offline reopening | Implemented locally | Real install/offline/update testing required on supported browsers |
| Local notifications | Implemented locally | Permission and OS/browser behaviour not verified on physical devices |
| Web Push | Foundation only | Requires VAPID sender service; intentionally not presented as active |
| Authentication/cloud sync | Not implemented | Excluded by the no-mandatory-server architecture |
| Production Vite build | Not verified | Dependency installation unavailable in build environment |
| Full semantic TypeScript typecheck | Not verified | Requires project dependencies and type declarations |
| Browser E2E/accessibility/device QA | Not verified | Must be run against a built app on actual browsers/devices |
