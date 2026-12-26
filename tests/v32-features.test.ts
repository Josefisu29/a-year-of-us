import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  HostedStore,
  hashPassword,
  verifyPassword,
  validateServerMediaSignature,
  sha256Hex,
  type HostedPayload,
} from '../server/hostedStore.ts';
import {
  AI_STORY_TASKS,
  AI_WRITING_TONES,
  GeminiAiStoryProvider,
  validateAiStoryRequest,
} from '../server/aiStoryService.ts';
import {
  buildPrintableQrSheetHtml,
  generateQrSvg,
  validateQrUrl,
} from '../src/lib/qrService.ts';
import {
  buildDefaultScenes,
  createHistory,
  deleteScene,
  duplicateScene,
  insertScene,
  moveSceneByDelta,
  pushHistory,
  redoHistory,
  reorderScenes,
  totalScenesDuration,
  undoHistory,
} from '../src/lib/sceneHistory.ts';
import { deriveProjectSyncState } from '../src/lib/storageProvider.ts';
import { migrateWorkspace } from '../src/lib/localStore.ts';
import { createEmptyWorkspace, type MediaAsset, type WrappedProject } from '../src/data/seed.ts';

// Minimal valid 1x1 PNG buffer (genuine PNG signature)
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fe0dcce5150000000049454e44ae426082',
  'hex'
);

const SAMPLE_PAYLOAD: HostedPayload = {
  kind: 'hosted-wrapped',
  version: 1,
  title: 'Our 2026 Year Together',
  ownerName: 'Jordan',
  recipient: 'Maya',
  year: 2026,
  theme: 'warm',
  templateId: 'champagne-gold',
  outputFormat: 'vertical',
  story: {
    openingNote: 'Thank you for every warm evening this year.',
    closingWish: 'Here is to another bright year ahead.',
    signature: 'With gratitude, Jordan',
  },
  scenes: [
    { id: 'sc_1', kind: 'opening', title: '2026 Together', body: 'Hello Maya', durationSec: 5 },
    { id: 'sc_2', kind: 'closing', title: 'Forever Grateful', body: 'Thank you', durationSec: 5 },
  ],
  mediaIds: ['img_1'],
};

async function makeTempStore() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayou-v32-test-'));
  const store = new HostedStore({ baseDir: dir, defaultGuestRetentionDays: 14, maxGuestRetentionDays: 30 });
  await store.init();
  return { dir, store };
}

test('HostedStore: scrypt password hashing uses per-password salt and verifies accurately', () => {
  const h1 = hashPassword('MySecretPass123!');
  const h2 = hashPassword('MySecretPass123!');
  assert.notEqual(h1, h2, 'Identical passwords must produce distinct salted hashes');
  assert.equal(verifyPassword('MySecretPass123!', h1), true);
  assert.equal(verifyPassword('WrongPassword!', h1), false);
});

test('HostedStore: magic-byte validation accepts real PNG and rejects spoofed files', () => {
  assert.equal(validateServerMediaSignature(VALID_PNG, 'image/png'), true);
  const spoofed = Buffer.from('<script>alert(1)</script>', 'utf8');
  assert.equal(validateServerMediaSignature(spoofed, 'image/png'), false);
  assert.equal(validateServerMediaSignature(spoofed, 'video/mp4'), false);
});

test('HostedStore: guest cloud hosting, password protection, rate limiting, media gating & revocation', async () => {
  const { dir, store } = await makeTempStore();
  try {
    // Reject creation without explicit consent
    await assert.rejects(
      () =>
        store.createHostedLink({
          storageMode: 'guest-cloud',
          consentAccepted: false,
          retentionDays: 7,
          payload: SAMPLE_PAYLOAD,
        }),
      /consent/i
    );

    const created = await store.createHostedLink({
      storageMode: 'guest-cloud',
      consentAccepted: true,
      retentionDays: 7,
      password: 'Cedar-2026-Key',
      payload: SAMPLE_PAYLOAD,
    });

    assert.ok(created.record.shareId.length >= 16);
    assert.equal(created.record.status, 'password-protected');
    assert.equal(store.toPublicMeta(created.record).passwordProtected, true);

    // Upload genuine image using ownerToken
    const uploaded = await store.uploadHostedMedia({
      shareId: created.record.shareId,
      ownerToken: created.ownerToken,
      mediaId: 'img_1',
      name: 'sunset.png',
      mimeType: 'image/png',
      buffer: VALID_PNG,
    });
    assert.equal(uploaded.checksum, sha256Hex(VALID_PNG));

    // Reject spoofed file masquerading as PNG
    await assert.rejects(
      () =>
        store.uploadHostedMedia({
          shareId: created.record.shareId,
          ownerToken: created.ownerToken,
          mediaId: 'bad_1',
          name: 'fake.png',
          mimeType: 'image/png',
          buffer: Buffer.from('not a png at all'),
        }),
      /signature|invalid|match/i
    );

    // Media MUST be blocked without a verified unlock token
    const blockedMedia = await store.readHostedMedia(created.record.shareId, 'img_1');
    assert.ok('error' in blockedMedia);
    assert.equal(blockedMedia.statusCode, 401);

    // Wrong password returns uniform 401
    const bad1 = await store.unlockHostedLink(created.record.shareId, 'wrong-1', '127.0.0.9');
    assert.equal(bad1.ok, false);
    if (!bad1.ok) assert.equal(bad1.statusCode, 401);

    // Unlock with correct password from clean IP
    const unlocked = await store.unlockHostedLink(created.record.shareId, 'Cedar-2026-Key', '10.0.0.1');
    assert.equal(unlocked.ok, true);
    if (!unlocked.ok) return;

    // Now media read succeeds with valid Bearer token
    const okMedia = await store.readHostedMedia(created.record.shareId, 'img_1', unlocked.accessToken);
    assert.ok(!('error' in okMedia));
    assert.equal(okMedia.buffer.equals(VALID_PNG), true);

    // Changing password rotates passwordVersion and immediately invalidates old token
    await store.updateHostedLinkPassword(created.record.shareId, created.ownerToken, 'New-Cedar-999');
    const staleTokenMedia = await store.readHostedMedia(created.record.shareId, 'img_1', unlocked.accessToken);
    assert.ok('error' in staleTokenMedia);
    assert.equal(staleTokenMedia.statusCode, 401);

    // Rate limiting lockout after consecutive wrong guesses
    let lockedOut = false;
    for (let i = 0; i < 7; i++) {
      const attempt = await store.unlockHostedLink(created.record.shareId, `guess-${i}`, '192.0.2.55');
      if (!attempt.ok && attempt.statusCode === 429) {
        lockedOut = true;
        break;
      }
    }
    assert.equal(lockedOut, true, 'Repeated wrong passwords must trigger 429 lockout');

    // Unauthorized revocation attempt fails
    await assert.rejects(
      () => store.revokeHostedLink(created.record.shareId, 'wrong-owner-token'),
      /owner|unauthorized|invalid/i
    );

    // Authorized revocation immediately blocks BOTH unlock and media delivery
    const revoked = await store.revokeHostedLink(created.record.shareId, created.ownerToken);
    assert.equal(revoked.status, 'revoked');

    const newUnlockWhileRevoked = await store.unlockHostedLink(created.record.shareId, 'New-Cedar-999', '10.0.0.2');
    assert.equal(newUnlockWhileRevoked.ok, false);
    if (!newUnlockWhileRevoked.ok) assert.equal(newUnlockWhileRevoked.statusCode, 410);

    const mediaWhileRevoked = await store.readHostedMedia(created.record.shareId, 'img_1');
    assert.ok('error' in mediaWhileRevoked);
    assert.equal(mediaWhileRevoked.statusCode, 410);

    // Republish restores access with incremented version
    const republished = await store.republishHostedLink(created.record.shareId, created.ownerToken);
    assert.equal(republished.version, 2);
    const unlockAfterRepublish = await store.unlockHostedLink(created.record.shareId, 'New-Cedar-999', '10.0.0.3');
    assert.equal(unlockAfterRepublish.ok, true);

    // Permanent delete scrubs payload/media and records deleted tombstone
    await store.deleteHostedLink(created.record.shareId, created.ownerToken);
    const afterDelete = await store.getHostedLink(created.record.shareId);
    assert.ok(afterDelete);
    assert.equal(afterDelete.status, 'deleted');
    assert.equal(afterDelete.media.length, 0);
    assert.deepEqual(afterDelete.payload.story, {});
    const mediaAfterDelete = await store.readHostedMedia(created.record.shareId, 'img_1');
    assert.ok('error' in mediaAfterDelete);
    assert.equal(mediaAfterDelete.statusCode, 410);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('HostedStore: guest expiration sweeper purges expired links and recipient isolation holds', async () => {
  const { dir, store } = await makeTempStore();
  try {
    const linkA = await store.createHostedLink({
      storageMode: 'guest-cloud',
      consentAccepted: true,
      retentionDays: 1,
      password: 'Alpha-Password',
      payload: { ...SAMPLE_PAYLOAD, recipient: 'Alice' },
    });
    const linkB = await store.createHostedLink({
      storageMode: 'guest-cloud',
      consentAccepted: true,
      retentionDays: 1,
      password: 'Beta-Password',
      payload: { ...SAMPLE_PAYLOAD, recipient: 'Bob' },
    });

    await store.uploadHostedMedia({
      shareId: linkA.record.shareId,
      ownerToken: linkA.ownerToken,
      mediaId: 'alice_photo',
      name: 'alice.png',
      mimeType: 'image/png',
      buffer: VALID_PNG,
    });

    // Unlock Bob and verify Bob's token CANNOT access Alice's media
    const unlockB = await store.unlockHostedLink(linkB.record.shareId, 'Beta-Password', '10.0.1.1');
    assert.equal(unlockB.ok, true);
    if (unlockB.ok) {
      const crossRead = await store.readHostedMedia(linkA.record.shareId, 'alice_photo', unlockB.accessToken);
      assert.ok('error' in crossRead);
      assert.equal(crossRead.statusCode, 401);
    }

    // Sweep 2 days in the future — both guest links expire and are purged
    const futureMs = Date.now() + 2 * 24 * 60 * 60 * 1000;
    const purged = await store.sweepExpiredGuestLinks(futureMs);
    assert.equal(purged, 2);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('HostedStore: cloud media deduplication, resumable chunked upload & versioned project conflict detection', async () => {
  const { dir, store } = await makeTempStore();
  try {
    const ownerId = 'user_sync_test_01';
    const secret = 'sync-secret-token-very-long-12345';

    // Single upload + SHA-256 deduplication
    const first = await store.uploadCloudMedia({
      ownerId,
      secret,
      mediaId: 'media_a',
      name: 'first.png',
      mimeType: 'image/png',
      buffer: VALID_PNG,
    });
    const second = await store.uploadCloudMedia({
      ownerId,
      secret,
      mediaId: 'media_b',
      name: 'duplicate.png',
      mimeType: 'image/png',
      buffer: VALID_PNG,
    });
    assert.equal(first.deduplicated, false);
    assert.equal(second.deduplicated, true);
    assert.equal(second.record.checksum, first.record.checksum);

    // Resumable chunked upload assembles exact bytes
    const half = Math.floor(VALID_PNG.length / 2);
    const chunk1 = VALID_PNG.subarray(0, half);
    const chunk2 = VALID_PNG.subarray(half);
    const session = await store.initResumableUpload({
      ownerId,
      secret,
      mediaId: 'media_resumable',
      name: 'chunked.png',
      mimeType: 'image/png',
      expectedSize: VALID_PNG.length,
      expectedChecksum: sha256Hex(VALID_PNG),
    });
    await store.appendResumableChunk({ ownerId, secret, uploadId: session.uploadId, offset: 0, chunk: chunk1 });
    await store.appendResumableChunk({ ownerId, secret, uploadId: session.uploadId, offset: chunk1.length, chunk: chunk2 });
    const completed = await store.completeResumableUpload({ ownerId, secret, uploadId: session.uploadId });
    assert.equal(completed.record.checksum, sha256Hex(VALID_PNG));

    const downloaded = await store.downloadCloudMedia(ownerId, secret, 'media_resumable');
    assert.ok(downloaded);
    assert.equal(downloaded.buffer.equals(VALID_PNG), true);

    // Project sync v1 -> v2 -> stale conflict
    const v1 = await store.syncCloudProject({
      ownerId,
      secret,
      projectId: 'wrap_sync_1',
      baseVersion: 0,
      data: { title: 'Draft v1' },
    });
    assert.equal(v1.status, 'synced');

    const v2 = await store.syncCloudProject({
      ownerId,
      secret,
      projectId: 'wrap_sync_1',
      baseVersion: 1,
      data: { title: 'Updated on Laptop v2' },
    });
    assert.equal(v2.status, 'synced');

    // Stale edit from another device (baseVersion: 1 instead of 2) MUST return conflict & preserve snapshot
    const conflict = await store.syncCloudProject({
      ownerId,
      secret,
      projectId: 'wrap_sync_1',
      baseVersion: 1,
      data: { title: 'Offline Phone Edit' },
    });
    assert.equal(conflict.status, 'conflict');
    if (conflict.status === 'conflict') {
      assert.equal(conflict.serverRecord.version, 2);
      assert.ok(conflict.conflict.conflictId);
    }

    const conflicts = await store.listCloudConflicts(ownerId, secret);
    assert.equal(conflicts.length, 1);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('AI Story Service: enforces consent, validates 15 tasks & 10 tones, and reports unconfigured cleanly', async () => {
  assert.equal(AI_STORY_TASKS.length, 15);
  assert.equal(AI_WRITING_TONES.length, 10);

  // Missing consent must fail validation
  const noConsent = validateAiStoryRequest({
    task: 'opening-line',
    tone: 'warm',
    consentGranted: false,
    sourceText: 'We went on a coastal road trip in July.',
    context: { title: '2026' },
  });
  assert.equal(noConsent.ok, false);

  // Valid request with real user source notes passes validation
  const valid = validateAiStoryRequest({
    task: 'opening-line',
    tone: 'grateful',
    consentGranted: true,
    sourceText: 'We spent sunny weekends cooking together and visiting Maya in Lisbon.',
    context: { title: '2026 Together', recipient: 'Maya' },
  });
  assert.equal(valid.ok, true);

  // Unconfigured provider does not fabricate output
  const unconfigured = new GeminiAiStoryProvider('');
  assert.equal(unconfigured.isConfigured(), false);
  if (valid.ok) {
    await assert.rejects(() => unconfigured.generate(valid.value), /not configured|GEMINI_API_KEY/i);
  }
});

test('QR Code Service: validates URLs, generates scannable SVG with safe emblem, and escapes print HTML', async () => {
  assert.equal(validateQrUrl('javascript:alert(1)').ok, false);
  assert.equal(validateQrUrl('https://ayearofus.app/#hosted=abc123').ok, true);

  const svg = await generateQrSvg({
    url: 'https://ayearofus.app/#hosted=abc123',
    theme: 'editorial',
    includeBrandMark: true,
  });
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));

  const printHtml = buildPrintableQrSheetHtml({
    title: '<script>xss</script> Our Year',
    subtitle: 'Private keepsake',
    recipient: 'Maya',
    url: 'https://ayearofus.app/#hosted=abc123',
    qrPngDataUrl: 'data:image/png;base64,AAAA',
  });
  assert.ok(!printHtml.includes('<script>xss</script>'), 'Print sheet HTML must escape unsafe input');
  assert.ok(printHtml.includes('&lt;script&gt;'));
});

test('Scene History: immutable reordering, locked scene protection, and multi-step undo/redo', () => {
  const project: WrappedProject = {
    id: 'w_1',
    title: 'Our Year',
    year: 2026,
    ownerName: 'Jordan',
    recipient: 'Alex',
    templateId: 'champagne-gold',
    outputFormat: 'vertical',
    theme: 'warm',
    creationMode: 'guest',
    storageMode: 'local',
    openingMessage: 'Welcome to our year together',
    highlights: 'Summer trip to the coast',
    achievements: 'Finished our first marathon',
    lessons: 'Slow mornings matter most',
    gratitude: 'Thank you for standing by me',
    wishes: 'More adventures in 2027',
    signature: 'With love, Jordan',
    people: ['Alex'],
    mediaIds: ['m1'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const assets: MediaAsset[] = [
    { id: 'm1', name: 'trip.jpg', kind: 'image', mimeType: 'image/jpeg', size: 1024, createdAt: new Date().toISOString() },
  ];

  const initial = buildDefaultScenes(project, assets);
  assert.ok(initial.length >= 3);
  assert.ok(totalScenesDuration(initial) > 0);

  let history = createHistory(initial);

  // Reorder scene 0 -> 1
  const reordered = reorderScenes(history.present, 0, 1);
  assert.equal(reordered[1].id, initial[0].id);
  history = pushHistory(history, reordered);

  // Move via keyboard delta
  const movedBack = moveSceneByDelta(history.present, initial[0].id, -1);
  assert.equal(movedBack[0].id, initial[0].id);
  history = pushHistory(history, movedBack);

  // Insert and duplicate
  const inserted = insertScene(history.present, {
    id: 'sc_custom',
    kind: 'custom',
    label: 'Quote',
    title: 'Highlight',
    body: 'A favourite quote',
    durationSec: 4,
    locked: true,
  });
  assert.equal(inserted.length, initial.length + 1);

  // Locked scene cannot be deleted
  const afterLockedDelete = deleteScene(inserted, 'sc_custom');
  assert.equal(afterLockedDelete.length, inserted.length, 'Locked scenes must not be deleted');

  const duplicated = duplicateScene(inserted, 'sc_custom', 'sc_custom_copy');
  assert.equal(duplicated.length, inserted.length + 1);

  // Undo / redo integrity
  history = pushHistory(history, duplicated);
  const undone = undoHistory(history);
  assert.equal(undone.present.length, initial.length);
  const redone = redoHistory(undone);
  assert.equal(redone.present.length, duplicated.length);
});

test('Migration & Project Sync State: backward compatible workspace migration and honest sync derivation', () => {
  const legacy: Record<string, unknown> = {
    ...createEmptyWorkspace(),
    appreciationCampaigns: undefined,
    hostedLinks: undefined,
    syncConflicts: undefined,
  };
  const migrated = migrateWorkspace(legacy);
  assert.ok(Array.isArray(migrated.appreciationCampaigns));
  assert.ok(Array.isArray(migrated.hostedLinks));
  assert.ok(Array.isArray(migrated.syncConflicts));

  const project: WrappedProject = {
    id: 'w_sync',
    title: 'Sync Check',
    year: 2026,
    ownerName: 'Jordan',
    recipient: 'Sam',
    templateId: 'champagne-gold',
    outputFormat: 'vertical',
    theme: 'warm',
    creationMode: 'registered',
    storageMode: 'registered-cloud',
    openingMessage: '',
    highlights: '',
    achievements: '',
    lessons: '',
    gratitude: '',
    wishes: '',
    signature: '',
    people: [],
    mediaIds: ['a1', 'a2'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    syncVersion: 1,
    lastSyncedAt: new Date().toISOString(),
    syncState: 'synced',
  };

  // Never show project as synced if an attached media file is not yet synced
  const assets: MediaAsset[] = [
    { id: 'a1', name: 'one.jpg', kind: 'image', mimeType: 'image/jpeg', size: 100, createdAt: '', syncState: 'synced' },
    { id: 'a2', name: 'two.jpg', kind: 'image', mimeType: 'image/jpeg', size: 100, createdAt: '', syncState: 'waiting-to-upload' },
  ];
  assert.notEqual(deriveProjectSyncState(project, assets), 'synced');
  assert.equal(deriveProjectSyncState(project, assets), 'waiting-to-upload');
});
