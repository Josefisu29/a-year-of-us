import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import {
  computeParticipantArrivalUtcMs,
  computeReminderScheduleTimestamps,
  isWithinQuietHours,
  resolveTimingModeLabel,
} from '../src/lib/countdowns/countdownEngine';
import {
  getDefaultGoodwillConfig,
  interpolateGoodwillTemplate,
  resolveGoodwillMessageSnapshot,
  sanitizeGoodwillText,
} from '../src/lib/countdowns/goodwillEngine';
import { CountdownStore } from '../server/countdownStore';
import { WebPushService, type WebPushTransport } from '../server/webPushService';
import { CountdownSchedulerService } from '../server/countdownScheduler';
import { registerCountdownRoutes } from '../server/routes/countdowns.routes';
import type { CountdownEvent } from '../src/types/countdown';

function makeTmpDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const REF_NOW_MS = Date.parse('2026-12-30T12:00:00.000Z');

function makeFakeNewYearEvent(overrides: Partial<CountdownEvent> = {}): CountdownEvent {
  return {
    id: 'ny-2027-test',
    slug: 'ny-2027-test',
    kind: 'general',
    title: 'New Year 2027',
    subtitle: 'Moments We Count Together',
    description: 'Welcome 2027 across every timezone.',
    category: 'new-year',
    tags: ['new-year'],
    region: 'GLOBAL',
    locationLabel: 'Your local midnight',
    timingMode: 'local-time',
    targetUtc: '2027-01-01T00:00:00.000Z',
    wallClock: { year: 2027, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
    timeZone: 'UTC',
    recurrence: 'annual',
    allowTimezoneSwitch: true,
    privacy: 'public',
    lifecycleStatus: 'published',
    featured: true,
    ownerId: 'system',
    ownerDisplayName: 'A Year of Us',
    visual: {
      themeId: 'midnight-gold',
      particleStyle: 'sparkles',
      gradientPreset: 'midnight-gold',
      artworkKey: 'new-year',
    },
    audio: { enabled: true, defaultVolume: 0.45, arrivalSfxId: 'sfx-celebration-chime' },
    afterglow: {
      greetingHeadline: 'Happy New Year 2027',
      celebrationMessage: 'Welcome to a bright new year.',
      thankYouMessage: 'Thank you for counting down with us.',
      allowMemoryPreservation: true,
      showNextCelebrations: true,
    },
    metrics: {
      verifiedParticipants: 0,
      wishCount: 0,
      shareCount: 0,
      stageVisits: 0,
      reactionCount: 0,
      liveViewers: 0,
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('New Year 2027 Timezone-Aware Engine', () => {
  it('computes distinct UTC arrival instants for participant local midnight across timezones', () => {
    const nyEvent = makeFakeNewYearEvent({ timingMode: 'local-time' });

    const kiritimati = computeParticipantArrivalUtcMs(nyEvent, 'Pacific/Kiritimati', REF_NOW_MS);
    const tokyo = computeParticipantArrivalUtcMs(nyEvent, 'Asia/Tokyo', REF_NOW_MS);
    const lagos = computeParticipantArrivalUtcMs(nyEvent, 'Africa/Lagos', REF_NOW_MS);
    const london = computeParticipantArrivalUtcMs(nyEvent, 'Europe/London', REF_NOW_MS);
    const newYork = computeParticipantArrivalUtcMs(nyEvent, 'America/New_York', REF_NOW_MS);
    const honolulu = computeParticipantArrivalUtcMs(nyEvent, 'Pacific/Honolulu', REF_NOW_MS);

    assert.equal(new Date(kiritimati.targetInstantMs).toISOString(), '2026-12-31T10:00:00.000Z');
    assert.equal(new Date(tokyo.targetInstantMs).toISOString(), '2026-12-31T15:00:00.000Z');
    assert.equal(new Date(lagos.targetInstantMs).toISOString(), '2026-12-31T23:00:00.000Z');
    assert.equal(new Date(london.targetInstantMs).toISOString(), '2027-01-01T00:00:00.000Z');
    assert.equal(new Date(newYork.targetInstantMs).toISOString(), '2027-01-01T05:00:00.000Z');
    assert.equal(new Date(honolulu.targetInstantMs).toISOString(), '2027-01-01T10:00:00.000Z');
    assert.ok(kiritimati.targetInstantMs < tokyo.targetInstantMs);
    assert.ok(tokyo.targetInstantMs < lagos.targetInstantMs);
    assert.ok(lagos.targetInstantMs < london.targetInstantMs);
    assert.ok(london.targetInstantMs < newYork.targetInstantMs);
    assert.ok(newYork.targetInstantMs < honolulu.targetInstantMs);
    assert.match(resolveTimingModeLabel('local-time'), /local/i);
  });

  it('uses one shared UTC instant when timingMode is fixed-global', () => {
    const fixedEvent = makeFakeNewYearEvent({
      timingMode: 'fixed-global',
      targetUtc: '2027-01-01T00:00:00.000Z',
    });
    const tokyo = computeParticipantArrivalUtcMs(fixedEvent, 'Asia/Tokyo', REF_NOW_MS);
    const newYork = computeParticipantArrivalUtcMs(fixedEvent, 'America/New_York', REF_NOW_MS);
    assert.equal(tokyo.targetInstantMs, newYork.targetInstantMs);
    assert.equal(new Date(tokyo.targetInstantMs).toISOString(), '2027-01-01T00:00:00.000Z');
    assert.match(resolveTimingModeLabel('fixed-global'), /global/i);
  });

  it('skips already-passed reminder milestones and respects quiet hours', () => {
    const arrivalMs = Date.parse('2027-01-01T00:00:00.000Z');
    const thirtyMinsBefore = arrivalMs - 30 * 60_000;
    const schedule = computeReminderScheduleTimestamps(arrivalMs, thirtyMinsBefore);
    const milestones = schedule.map(s => s.milestone);
    assert.ok(!milestones.includes('1d'));
    assert.ok(!milestones.includes('1h'));
    assert.ok(milestones.includes('10m'));
    assert.ok(milestones.includes('1m'));
    assert.ok(milestones.includes('arrival'));

    // 23:30 Lagos (22:30 UTC) is inside 22..07 quiet hours
    const nightUtc = Date.parse('2026-12-30T22:30:00.000Z');
    assert.equal(isWithinQuietHours(nightUtc, 'Africa/Lagos', 22, 7), true);
    // 12:30 Lagos (11:30 UTC) is outside quiet hours
    const dayUtc = Date.parse('2026-12-30T11:30:00.000Z');
    assert.equal(isWithinQuietHours(dayUtc, 'Africa/Lagos', 22, 7), false);
  });
});

describe('Goodwill Message Engine (Official, Template, Pre-generated AI & Fallback)', () => {
  it('sanitizes HTML/script tags and interpolates placeholders safely', () => {
    const dirty = 'Happy New Year <script>alert(1)</script> <b>{{participantName}}</b>!';
    const cleaned = sanitizeGoodwillText(dirty, 200);
    assert.ok(!cleaned.includes('<script>'));
    assert.ok(!cleaned.includes('<b>'));
    const interpolated = interpolateGoodwillTemplate(cleaned, {
      participantName: 'Amaka',
      eventTitle: 'New Year 2027',
      year: '2027',
      brandName: 'A Year of Us',
      timeZone: 'Africa/Lagos',
      arrivalDate: 'Fri, January 1, 2027',
      greetingHeadline: 'Happy New Year 2027',
    });
    assert.match(interpolated, /Amaka/);
  });

  it('prefers pre-generated AI personal note, then official approved message, then prepared template fallback', () => {
    const ev = makeFakeNewYearEvent();
    const official = getDefaultGoodwillConfig(ev);
    official.approvalStatus = 'approved';
    official.activeSource = 'official-approved';
    official.heading = 'Welcome to 2027 Together';
    official.greetingLine = 'Dearest {{participantName}},';
    official.bodyParagraphs = ['Wishing you joy in {{year}}.'];
    ev.goodwillConfig = official;

    const snapOfficial = resolveGoodwillMessageSnapshot({
      event: ev,
      participantName: 'Tunde',
      participantTimeZone: 'Africa/Lagos',
      arrivalUtcMs: Date.parse('2026-12-31T23:00:00.000Z'),
      occurrenceKey: '2027',
    });
    assert.equal(snapOfficial.source, 'official-approved');
    assert.equal(snapOfficial.greetingLine, 'Dearest Tunde,');
    assert.equal(snapOfficial.fallbackUsed, false);

    // Pre-generated AI note takes priority for the same occurrence without any live AI call
    const snapAi = resolveGoodwillMessageSnapshot({
      event: ev,
      participantName: 'Tunde',
      participantTimeZone: 'Africa/Lagos',
      arrivalUtcMs: Date.parse('2026-12-31T23:00:00.000Z'),
      occurrenceKey: '2027',
      preparedPersonal: {
        occurrenceKey: '2027',
        heading: 'A Personal Toast to 2027',
        greetingLine: 'Tunde, your year awaits',
        bodyParagraphs: ['May 2027 reward your kindness.'],
        source: 'ai-prepared',
        generatedAt: '2026-12-30T10:00:00.000Z',
        model: 'gemini-helium',
      },
    });
    assert.equal(snapAi.source, 'ai-prepared');
    assert.equal(snapAi.heading, 'A Personal Toast to 2027');

    // Draft official config falls back cleanly to prepared template
    ev.goodwillConfig = { ...official, approvalStatus: 'draft', activeSource: 'official-approved', bodyParagraphs: [] };
    const snapFallback = resolveGoodwillMessageSnapshot({
      event: ev,
      participantName: 'Tunde',
      participantTimeZone: 'Africa/Lagos',
      arrivalUtcMs: Date.parse('2026-12-31T23:00:00.000Z'),
      occurrenceKey: '2027',
    });
    assert.equal(snapFallback.source, 'prepared-template');
    assert.equal(snapFallback.fallbackUsed, true);
    assert.ok(snapFallback.bodyParagraphs.length > 0);
  });
});

describe('Scheduler, Persistence, Web Push Expiry/Retry & RBAC API', () => {
  it('migrates New Year 2027 to local-time, persists participants across restart, delivers idempotently, handles 410 expiry and 500 retry', async () => {
    const tmpDir = makeTmpDir('ayou-ny-sched-');
    try {
      const store = new CountdownStore({ dataDir: tmpDir, envAdminSecret: 'super-secret-admin-pass' });
      await store.init();

      const ny = (await store.getAllRawEvents()).find(e => e.id === 'gen-new-year-2027');
      assert.ok(ny, 'gen-new-year-2027 should be seeded');
      assert.equal(ny.timingMode, 'local-time');

      // Join participant in Asia/Tokyo
      await store.joinEvent('gen-new-year-2027', {
        participantId: 'part_tokyo_1',
        displayName: 'Kenji',
        showDisplayName: true,
        timeZone: 'Asia/Tokyo',
        isAuthenticated: false,
      });

      // Simulate restart by creating a new store pointed at the same dataDir
      const restartedStore = new CountdownStore({ dataDir: tmpDir, envAdminSecret: 'super-secret-admin-pass' });
      await restartedStore.init();
      const member = await restartedStore.getEventMembershipForParticipant('gen-new-year-2027', 'part_tokyo_1');
      assert.ok(member);
      assert.equal(member.timeZone, 'Asia/Tokyo');
      assert.equal(member.arrivalUtc, '2026-12-31T15:00:00.000Z');

      // Register two push subscriptions: one returns 410 (expired), one fails once with 500 then succeeds
      const pushCalls: string[] = [];
      let failRecoverableOnce = true;
      const fakeTransport: WebPushTransport = async sub => {
        pushCalls.push(sub.endpoint);
        if (sub.endpoint.includes('expired')) {
          const err = new Error('Gone') as Error & { statusCode?: number };
          err.statusCode = 410;
          throw err;
        }
        if (sub.endpoint.includes('retry') && failRecoverableOnce) {
          failRecoverableOnce = false;
          const err = new Error('Temporary 500') as Error & { statusCode?: number };
          err.statusCode = 500;
          throw err;
        }
        return { statusCode: 201 };
      };

      const pushService = new WebPushService({ dataDir: tmpDir, transport: fakeTransport });
      await pushService.ensureInitialized();

      await restartedStore.savePushSubscription({
        participantId: 'part_tokyo_1',
        endpoint: 'https://push.example.test/expired',
        keys: { p256dh: 'k1', auth: 'a1' },
      });
      await restartedStore.savePushSubscription({
        participantId: 'part_tokyo_1',
        endpoint: 'https://push.example.test/retry',
        keys: { p256dh: 'k2', auth: 'a2' },
      });

      const scheduler = new CountdownSchedulerService({
        store: restartedStore,
        pushService,
      });

      // Tick right at Tokyo arrival (2026-12-31T15:00:00.000Z)
      const tokyoMidnight = Date.parse('2026-12-31T15:00:00.000Z');
      const firstTick = await scheduler.tick(tokyoMidnight);
      assert.equal(firstTick.celebrationsCreated, 1);
      assert.equal(firstTick.pushExpired, 1);
      assert.equal(firstTick.pushFailed, 1);

      // Re-tick at same timestamp: MUST NOT create duplicate celebration delivery
      const secondTick = await scheduler.tick(tokyoMidnight);
      assert.equal(secondTick.celebrationsCreated, 0);

      const inbox = await restartedStore.listCelebrationsForParticipant('part_tokyo_1');
      assert.equal(inbox.length, 1);
      assert.equal(inbox[0].seenAt, undefined);
      assert.equal(inbox[0].message.greetingLine.includes('Kenji'), true);

      // Expired subscription should be deactivated
      const subs = await restartedStore.listPushSubscriptionsForParticipant('part_tokyo_1');
      const expiredSub = subs.find(s => s.endpoint.includes('expired'));
      assert.equal(expiredSub?.active, false);

      // Mark seen -> saved -> read persists even after dismissing notifications
      const seen = await restartedStore.markCelebrationSeen(inbox[0].id, 'part_tokyo_1');
      assert.ok(seen?.seenAt);
      const saved = await restartedStore.toggleCelebrationSaved(inbox[0].id, 'part_tokyo_1', true);
      assert.equal(saved?.saved, true);
      const read = await restartedStore.markCelebrationRead(inbox[0].id, 'part_tokyo_1', true);
      assert.ok(read?.readAt);

      // Operational error logged for the failed push attempt
      const monitor = await restartedStore.getAdminDeliveryMonitor();
      assert.ok(monitor.counts.expiredPushSubscriptions >= 1);
      assert.ok(monitor.errors.length >= 1);

      // Retry tick after backoff window succeeds
      const retryTick = await scheduler.tick(tokyoMidnight + 5 * 60_000);
      assert.ok(retryTick.pushSent >= 1 || retryTick.remindersRetried >= 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('prevents route shadowing and enforces admin RBAC on new operational endpoints', async () => {
    const tmpDir = makeTmpDir('ayou-ny-api-');
    const app = express();
    app.use(express.json());
    const store = new CountdownStore({ dataDir: tmpDir, envAdminSecret: 'strong-test-secret-123' });
    await store.init();
    const pushService = new WebPushService({
      dataDir: tmpDir,
      transport: async () => ({ statusCode: 201 }),
    });
    const scheduler = new CountdownSchedulerService({ store, pushService });
    registerCountdownRoutes(app, {
      store,
      pushService,
      scheduler,
      getClientIp: req => req.ip || '127.0.0.1',
    });

    const server = await new Promise<Server>(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr && typeof addr === 'object' ? addr.port : 0}`;
    const pHeaders = { 'Content-Type': 'application/json', 'X-Participant-Id': 'api_user_001' };

    try {
      // Static routes must NOT be shadowed by GET /api/countdowns/:id
      const vapidRes = await fetch(`${baseUrl}/api/countdowns/push/vapid-key`);
      assert.equal(vapidRes.status, 200);
      const vapidJson = (await vapidRes.json()) as { configured: boolean; publicKey: string };
      assert.equal(vapidJson.configured, true);
      assert.ok(vapidJson.publicKey.length > 20);

      const prefsRes = await fetch(`${baseUrl}/api/countdowns/preferences`, { headers: pHeaders });
      assert.equal(prefsRes.status, 200);

      const notifsRes = await fetch(`${baseUrl}/api/countdowns/notifications`, { headers: pHeaders });
      assert.equal(notifsRes.status, 200);

      const inboxRes = await fetch(`${baseUrl}/api/countdowns/celebrations/inbox`, { headers: pHeaders });
      assert.equal(inboxRes.status, 200);

      // Admin endpoints require valid admin bearer token
      const unauthParticipants = await fetch(`${baseUrl}/api/countdowns/admin/participants`);
      assert.equal(unauthParticipants.status, 403);
      const unauthMonitor = await fetch(`${baseUrl}/api/countdowns/admin/monitor`);
      assert.equal(unauthMonitor.status, 403);
      const unauthGoodwill = await fetch(`${baseUrl}/api/countdowns/admin/events/gen-new-year-2027/goodwill`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heading: 'Hijack' }),
      });
      assert.equal(unauthGoodwill.status, 403);

      // Login as admin and verify participants + goodwill versioning + monitor succeed
      const loginRes = await fetch(`${baseUrl}/api/countdowns/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'strong-test-secret-123', actorLabel: 'QA Admin' }),
      });
      assert.equal(loginRes.status, 200);
      const { token } = (await loginRes.json()) as { token: string };
      const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

      const adminParts = await fetch(`${baseUrl}/api/countdowns/admin/participants`, { headers: adminHeaders });
      assert.equal(adminParts.status, 200);

      const adminMon = await fetch(`${baseUrl}/api/countdowns/admin/monitor`, { headers: adminHeaders });
      assert.equal(adminMon.status, 200);

      const saveGw = await fetch(`${baseUrl}/api/countdowns/admin/events/gen-new-year-2027/goodwill`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          heading: 'Happy 2027 Worldwide',
          greetingLine: 'Dear {{participantName}},',
          bodyParagraphs: ['May your 2027 be peaceful and bright.'],
          approvalStatus: 'approved',
          activeSource: 'official-approved',
        }),
      });
      assert.equal(saveGw.status, 200);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
