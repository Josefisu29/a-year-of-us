import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { CountdownStore } from '../server/countdownStore';
import { registerCountdownRoutes } from '../server/routes/countdowns.routes';
import {
  COUNTDOWN_THEMES,
  DEFAULT_MILESTONES,
  computeCountdownSnapshot,
  computeGlobalCelebrationWave,
} from '../src/lib/countdowns/countdownEngine';
import {
  MILESTONE_THRESHOLDS_SEC,
  createDefaultNotificationPrefs,
  evaluateDueNotifications,
} from '../src/lib/countdowns/notificationEngine';
import {
  directEventAnimations,
  resolveStoryMessageForStage,
} from '../src/celebration-animations/core/AnimationDirector';
import type { CountdownEvent } from '../src/types/countdown';

describe('A Year of Us — Audit, Security Hardening & Expansion v5', () => {
  let server: Server;
  let baseUrl = '';
  let tmpDir = '';
  let store: CountdownStore;
  let adminToken = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayou-audit-v5-'));
    const app = express();
    app.use(express.json());
    store = new CountdownStore({ dataDir: tmpDir, envAdminSecret: '' });
    registerCountdownRoutes(app, {
      store,
      getClientIp: req => req.ip || '127.0.0.1',
    });
    await new Promise<void>(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const claimRes = await fetch(`${baseUrl}/api/countdowns/admin/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'AuditAdminPass2027!', actorLabel: 'AuditAdmin' }),
    });
    assert.equal(claimRes.status, 201);
    const claimData = (await claimRes.json()) as { token: string };
    adminToken = claimData.token;
  });

  after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('protects private events with salted scrypt passcodes without ever leaking hash or plaintext', async () => {
    const ownerHeaders = {
      'Content-Type': 'application/json',
      'X-Participant-Id': 'owner_passcode_1',
    };
    const createRes = await fetch(`${baseUrl}/api/countdowns`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Family Reunion 2027',
        category: 'family',
        privacy: 'private',
        timingMode: 'selected-location',
        targetUtc: '2027-08-20T18:00:00.000Z',
        timeZone: 'Europe/London',
        passcode: 'reunion-secret-42',
        wishPrompt: 'Share a favorite childhood memory',
        preferredPresetId: 'golden-luxury',
        preferredAnimationId: '05-infinite-countdown-rings',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      event: CountdownEvent & { passcode?: string; passcodeHash?: string };
      ownerSecret: string;
    };
    assert.equal(created.event.passcodeProtected, true);
    assert.equal(created.event.passcode, undefined);
    assert.equal(created.event.passcodeHash, undefined);
    assert.equal(created.event.wishPrompt, 'Share a favorite childhood memory');
    assert.equal(created.event.preferredPresetId, 'golden-luxury');
    assert.equal(created.event.preferredAnimationId, '05-infinite-countdown-rings');

    // Stranger cannot view locked event and receives passcodeProtected flag without metadata leak
    const lockedRes = await fetch(`${baseUrl}/api/countdowns/${created.event.id}`, {
      headers: { 'X-Participant-Id': 'guest_stranger_1' },
    });
    assert.equal(lockedRes.status, 403);
    const lockedJson = (await lockedRes.json()) as { passcodeProtected?: boolean; event?: unknown };
    assert.equal(lockedJson.passcodeProtected, true);
    assert.equal(lockedJson.event, undefined);

    // Wrong passcode returns 401
    const wrongRes = await fetch(`${baseUrl}/api/countdowns/${created.event.id}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Participant-Id': 'guest_stranger_1' },
      body: JSON.stringify({ passcode: 'wrong-passcode' }),
    });
    assert.equal(wrongRes.status, 401);

    // Correct passcode returns signed unlock token granting full stage access
    const unlockRes = await fetch(`${baseUrl}/api/countdowns/${created.event.id}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Participant-Id': 'guest_stranger_1' },
      body: JSON.stringify({ passcode: 'reunion-secret-42' }),
    });
    assert.equal(unlockRes.status, 200);
    const unlockData = (await unlockRes.json()) as { unlocked: boolean; passcodeToken: string };
    assert.equal(unlockData.unlocked, true);
    assert.ok(unlockData.passcodeToken.length > 20);

    const unlockedDetail = await fetch(`${baseUrl}/api/countdowns/${created.event.id}`, {
      headers: {
        'X-Participant-Id': 'guest_stranger_1',
        'X-Countdown-Passcode-Token': unlockData.passcodeToken,
      },
    });
    assert.equal(unlockedDetail.status, 200);
    const unlockedJson = (await unlockedDetail.json()) as { event: CountdownEvent };
    assert.equal(unlockedJson.event.title, 'Family Reunion 2027');
  });

  it('lists and revokes invitation tokens cleanly for event owners', async () => {
    const ownerHeaders = {
      'Content-Type': 'application/json',
      'X-Participant-Id': 'owner_inv_1',
    };
    const createRes = await fetch(`${baseUrl}/api/countdowns`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Private Anniversary Toast',
        category: 'anniversary',
        privacy: 'private',
        timingMode: 'selected-location',
        targetUtc: '2027-09-10T20:00:00.000Z',
        timeZone: 'America/New_York',
      }),
    });
    const { event, ownerSecret } = (await createRes.json()) as { event: CountdownEvent; ownerSecret: string };

    const invRes = await fetch(`${baseUrl}/api/countdowns/${event.id}/invitations`, {
      method: 'POST',
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
      body: JSON.stringify({ label: 'Close Circle', expiresInHours: 48, maxUses: 5 }),
    });
    assert.equal(invRes.status, 201);
    const { invitation } = (await invRes.json()) as { invitation: { token: string } };

    // List invitations
    const listRes = await fetch(`${baseUrl}/api/countdowns/${event.id}/invitations`, {
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { invitations: Array<{ token: string; revoked: boolean }> };
    assert.equal(listJson.invitations.length, 1);
    assert.equal(listJson.invitations[0].revoked, false);

    // Valid invite works before revocation
    const beforeRevoke = await fetch(`${baseUrl}/api/countdowns/${event.id}?invite=${invitation.token}`, {
      headers: { 'X-Participant-Id': 'invited_guest_1' },
    });
    assert.equal(beforeRevoke.status, 200);

    // Revoke invitation
    const revokeRes = await fetch(`${baseUrl}/api/countdowns/${event.id}/invitations/${invitation.token}`, {
      method: 'DELETE',
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
    });
    assert.equal(revokeRes.status, 200);

    // Revoked invite is rejected
    const afterRevoke = await fetch(`${baseUrl}/api/countdowns/${event.id}?invite=${invitation.token}`, {
      headers: { 'X-Participant-Id': 'invited_guest_1' },
    });
    assert.equal(afterRevoke.status, 403);
  });

  it('enforces backend private group wish isolation and wish self-delete RBAC', async () => {
    const eventId = 'gen-new-year-2027';
    const hostHeaders = { 'Content-Type': 'application/json', 'X-Participant-Id': 'group_host_a' };
    const outsiderHeaders = { 'Content-Type': 'application/json', 'X-Participant-Id': 'outsider_b' };
    const friendHeaders = { 'Content-Type': 'application/json', 'X-Participant-Id': 'friend_c' };

    // Host creates a private group
    const groupRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/groups`, {
      method: 'POST',
      headers: hostHeaders,
      body: JSON.stringify({ name: 'Lagos Dinner Table', ownerDisplayName: 'Tunde' }),
    });
    assert.equal(groupRes.status, 201);
    const { group } = (await groupRes.json()) as { group: { id: string; joinCode: string } };
    assert.ok(group.joinCode.length >= 6);

    // Host posts a wish inside the private group
    const privWishRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes`, {
      method: 'POST',
      headers: hostHeaders,
      body: JSON.stringify({
        authorName: 'Tunde',
        message: 'Private family toast for 2027 only!',
        groupId: group.id,
      }),
    });
    assert.equal(privWishRes.status, 201);
    const { wish: privWish } = (await privWishRes.json()) as { wish: { id: string; groupScope?: string } };
    assert.equal(privWish.groupScope, 'group');

    // Global wish query MUST NEVER leak private group wishes
    const globalWishesRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes`);
    const globalWishes = (await globalWishesRes.json()) as { wishes: Array<{ id: string }> };
    assert.equal(globalWishes.wishes.some(w => w.id === privWish.id), false);

    // Outsider cannot read or post to the private group
    const outsiderRead = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes?groupId=${group.id}`, {
      headers: outsiderHeaders,
    });
    assert.equal(outsiderRead.status, 403);

    const outsiderPost = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes`, {
      method: 'POST',
      headers: outsiderHeaders,
      body: JSON.stringify({ authorName: 'Intruder', message: 'Let me in', groupId: group.id }),
    });
    assert.equal(outsiderPost.status, 403);

    // Friend joins via joinCode and can read the private group wishes
    const joinRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/groups/join`, {
      method: 'POST',
      headers: friendHeaders,
      body: JSON.stringify({ joinCode: group.joinCode }),
    });
    assert.equal(joinRes.status, 200);

    const friendRead = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes?groupId=${group.id}`, {
      headers: friendHeaders,
    });
    assert.equal(friendRead.status, 200);
    const friendWishes = (await friendRead.json()) as { wishes: Array<{ id: string }> };
    assert.equal(friendWishes.wishes.some(w => w.id === privWish.id), true);

    // Wish self-delete RBAC: outsider/friend cannot delete host's wish; host can delete own wish
    const illegalDel = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes/${privWish.id}`, {
      method: 'DELETE',
      headers: friendHeaders,
    });
    assert.equal(illegalDel.status, 403);

    const selfDel = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes/${privWish.id}`, {
      method: 'DELETE',
      headers: hostHeaders,
    });
    assert.equal(selfDel.status, 200);
  });

  it('throttles stage live reactions server-side after 12 reactions per minute', async () => {
    const eventId = 'gen-new-year-2027';
    const headers = { 'Content-Type': 'application/json', 'X-Participant-Id': 'reactor_throttle_1' };
    let lastCounts: Record<string, number> = {};
    for (let i = 0; i < 12; i += 1) {
      const res = await fetch(`${baseUrl}/api/countdowns/${eventId}/reactions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ emoji: '🎉' }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as { reactionCounts: Record<string, number> };
      lastCounts = data.reactionCounts;
    }
    assert.equal(lastCounts['🎉'], 12);

    const throttled = await fetch(`${baseUrl}/api/countdowns/${eventId}/reactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ emoji: '🎉' }),
    });
    assert.equal(throttled.status, 429);
  });

  it('resolves direct event slug lookup, enforces admin-only catalog seed, and versions/restores stories', async () => {
    // Slug lookup resolves cleanly
    const slugRes = await fetch(`${baseUrl}/api/countdowns/new-year-2027`);
    assert.equal(slugRes.status, 200);
    const slugData = (await slugRes.json()) as { event: CountdownEvent };
    assert.equal(slugData.event.id, 'gen-new-year-2027');

    // Non-admin catalog seed rejected
    const forbiddenSeed = await fetch(`${baseUrl}/api/countdowns/admin/seed-catalog`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(forbiddenSeed.status, 403);

    // Admin catalog seed succeeds idempotently
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    };
    const okSeed = await fetch(`${baseUrl}/api/countdowns/admin/seed-catalog`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(okSeed.status, 200);

    // Message Studio story versioning & restore
    const v1Res = await fetch(`${baseUrl}/api/countdowns/admin/events/gen-new-year-2027/story`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        purpose: 'Global New Year Unity V1',
        completionStory: 'V1 completion narrative across every horizon.',
        translations: {
          es: {
            welcomeMessage: 'Bienvenidos al 2027',
            completionStory: 'Feliz 2027 desde cada rincón del mundo.',
          },
        },
        versionNote: 'Draft 1',
      }),
    });
    assert.equal(v1Res.status, 200);

    const v2Res = await fetch(`${baseUrl}/api/countdowns/admin/events/gen-new-year-2027/story`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        purpose: 'Global New Year Unity V2',
        completionStory: 'V2 revised grand reveal narrative.',
        translations: {
          es: {
            welcomeMessage: 'Bienvenidos al 2027',
            completionStory: 'Feliz 2027 desde cada rincón del mundo.',
          },
        },
        versionNote: 'Draft 2',
      }),
    });
    assert.equal(v2Res.status, 200);
    const v2Data = (await v2Res.json()) as { event: CountdownEvent };
    assert.equal(v2Data.event.story?.purpose, 'Global New Year Unity V2');
    assert.ok((v2Data.event.story?.versions?.length || 0) >= 2);

    const prevVersion = v2Data.event.story!.versions![0];
    const restoreRes = await fetch(`${baseUrl}/api/countdowns/admin/events/gen-new-year-2027/story/restore`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ versionId: prevVersion.versionId }),
    });
    assert.equal(restoreRes.status, 200);
    const restoredData = (await restoreRes.json()) as { event: CountdownEvent };
    assert.equal(restoredData.event.story?.purpose, 'Global New Year Unity V1');

    // Verify AnimationDirector resolves completionStory & Spanish translation
    const snap = computeCountdownSnapshot(restoredData.event, Date.parse('2027-01-01T00:00:05Z'), 'UTC', 'UTC');
    const esMsg = resolveStoryMessageForStage(restoredData.event, snap, 'arrival', 'es');
    assert.equal(esMsg.body, 'Feliz 2027 desde cada rincón del mundo.');

    const plan = directEventAnimations({
      event: restoredData.event,
      snapshot: snap,
      effectiveStage: 'arrival',
      motionPreference: 'full',
      performanceProfile: 'balanced',
      locale: 'es',
    });
    assert.equal(plan.storyMessage.body, 'Feliz 2027 desde cada rincón del mundo.');
  });

  it('supports all 13 milestones, Dawn Lilac theme, and accurate IANA Global Celebration Wave', () => {
    assert.equal(DEFAULT_MILESTONES.length, 13);
    assert.ok(DEFAULT_MILESTONES.includes('30d'));
    assert.ok(DEFAULT_MILESTONES.includes('14d'));
    assert.ok(DEFAULT_MILESTONES.includes('12h'));
    assert.equal(MILESTONE_THRESHOLDS_SEC['30d'], 30 * 86400);
    assert.equal(MILESTONE_THRESHOLDS_SEC['14d'], 14 * 86400);
    assert.equal(MILESTONE_THRESHOLDS_SEC['12h'], 12 * 3600);
    assert.ok(COUNTDOWN_THEMES['dawn-lilac']);

    const localNewYear: CountdownEvent = {
      id: 'wave-ny-2027',
      slug: 'wave-ny-2027',
      kind: 'general',
      title: 'New Year 2027',
      subtitle: 'Global Wave',
      description: 'Local midnight worldwide',
      category: 'new-year',
      regionScope: 'global',
      locationLabel: 'Worldwide',
      timingMode: 'local-time',
      wallClock: { year: 2027, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      recurrence: 'annual',
      allowTimezoneSwitch: true,
      privacy: 'public',
      status: 'active',
      featured: true,
      trending: true,
      visual: {
        themeId: 'dawn-lilac',
        artworkPreset: 'new-year-gold',
        countdownStyle: 'classic-grid',
        typography: 'editorial',
        particleStyle: 'gold-dust',
        enableParallax: true,
      },
      audio: { defaultVolume: 0.45, fadeInMs: 1200, enabledByDefault: false },
      participation: {
        allowJoin: true,
        allowWishes: true,
        allowReactions: true,
        requireWishModeration: false,
        showParticipantList: true,
        allowCountryRepresentation: true,
      },
      afterglow: {
        greetingHeadline: 'Happy 2027!',
        celebrationMessage: 'Welcome 2027!',
        thankYouMessage: 'Thank you!',
        durationHours: 48,
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestoneMessages: [],
      milestones: [...DEFAULT_MILESTONES],
      metrics: {
        verifiedParticipants: 0,
        liveViewers: 0,
        wishCount: 0,
        reactionCount: 0,
        shareCount: 0,
        stageVisits: 0,
        impressions: 0,
        completionVisits: 0,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    // At 2026-12-31T15:30:00Z, Kiritimati (UTC+14) & Tokyo (UTC+9, 00:30 Jan 1) have arrived,
    // while London (UTC+0, 15:30 Dec 31) and Honolulu (UTC-10, 05:30 Dec 31) have NOT arrived yet.
    const wave = computeGlobalCelebrationWave(localNewYear, Date.parse('2026-12-31T15:30:00.000Z'));
    assert.ok(wave.totalZones >= 13);
    const kiritimati = wave.zones.find(z => z.id === 'Pacific/Kiritimati');
    const tokyo = wave.zones.find(z => z.id === 'Asia/Tokyo');
    const london = wave.zones.find(z => z.id === 'Europe/London');
    const honolulu = wave.zones.find(z => z.id === 'Pacific/Honolulu');
    assert.equal(kiritimati?.state, 'celebrating');
    assert.equal(tokyo?.state, 'celebrating');
    assert.notEqual(london?.state, 'celebrating');
    assert.notEqual(honolulu?.state, 'celebrating');
    assert.ok(wave.celebratingCount >= 4 && wave.celebratingCount < wave.totalZones);
    assert.ok(wave.nextZone && wave.nextZone.state === 'arriving-next');

    // 14-day milestone notification evaluates properly
    const fourteenDaysBefore = Date.parse('2026-12-18T00:00:00.000Z');
    const snap14d = computeCountdownSnapshot(localNewYear, fourteenDaysBefore, 'UTC', 'UTC');
    const prefs = createDefaultNotificationPrefs();
    prefs.frequency = 'all-milestones';
    const due = evaluateDueNotifications({
      event: localNewYear,
      snapshot: snap14d,
      prefs,
      existingDeliveryKeys: new Set(),
      nowMs: fourteenDaysBefore,
    });
    assert.ok(due.some(d => d.milestone === '14d'));
  });
});
