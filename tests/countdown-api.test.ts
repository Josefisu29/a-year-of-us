import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { CountdownStore } from '../server/countdownStore';
import { registerCountdownRoutes } from '../server/routes/countdowns.routes';

describe('Living Countdown Backend API Integration', () => {
  let server: Server;
  let baseUrl = '';
  let tmpDir = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayou-countdown-test-'));
    const app = express();
    app.use(express.json());
    const store = new CountdownStore({ dataDir: tmpDir, envAdminSecret: '' });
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
  });

  after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns authoritative server UTC time and seeded general catalog with zero fabricated counts', async () => {
    const timeRes = await fetch(`${baseUrl}/api/countdowns/time`);
    assert.equal(timeRes.status, 200);
    const timeJson = (await timeRes.json()) as { serverNowMs: number };
    assert.ok(Number.isFinite(timeJson.serverNowMs));

    const listRes = await fetch(`${baseUrl}/api/countdowns`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { events: Array<{ id: string; metrics: { verifiedParticipants: number } }> };
    assert.ok(listJson.events.length >= 6);
    assert.equal(listJson.events[0].metrics.verifiedParticipants, 0);
  });

  it('enforces idempotent join/leave and prevents duplicate counting', async () => {
    const listRes = await fetch(`${baseUrl}/api/countdowns`);
    const { events } = (await listRes.json()) as { events: Array<{ id: string }> };
    const targetId = events[0].id;
    const participantHeaders = {
      'Content-Type': 'application/json',
      'X-Participant-Id': 'tester_user_alpha',
    };

    const j1 = await fetch(`${baseUrl}/api/countdowns/${targetId}/join`, {
      method: 'POST',
      headers: participantHeaders,
      body: JSON.stringify({ displayName: 'Amara', showDisplayName: true, countryCode: 'NG' }),
    });
    assert.equal(j1.status, 200);
    const j1Data = (await j1.json()) as { alreadyJoined: boolean; event: { metrics: { verifiedParticipants: number } } };
    assert.equal(j1Data.alreadyJoined, false);
    assert.equal(j1Data.event.metrics.verifiedParticipants, 1);

    // Second join from same user MUST NOT increment count
    const j2 = await fetch(`${baseUrl}/api/countdowns/${targetId}/join`, {
      method: 'POST',
      headers: participantHeaders,
      body: JSON.stringify({ displayName: 'Amara', showDisplayName: true, countryCode: 'NG' }),
    });
    const j2Data = (await j2.json()) as { alreadyJoined: boolean; event: { metrics: { verifiedParticipants: number } } };
    assert.equal(j2Data.alreadyJoined, true);
    assert.equal(j2Data.event.metrics.verifiedParticipants, 1);

    // Leave decrements cleanly back to 0
    const leaveRes = await fetch(`${baseUrl}/api/countdowns/${targetId}/leave`, {
      method: 'POST',
      headers: participantHeaders,
      body: JSON.stringify({}),
    });
    const leaveData = (await leaveRes.json()) as { event: { metrics: { verifiedParticipants: number } } };
    assert.equal(leaveData.event.metrics.verifiedParticipants, 0);
  });

  it('isolates private personal countdowns, validates invitation tokens, and ignores aggregate metric tampering', async () => {
    const ownerHeaders = {
      'Content-Type': 'application/json',
      'X-Participant-Id': 'owner_user_1',
    };
    const createRes = await fetch(`${baseUrl}/api/countdowns`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Secret Surprise Party',
        category: 'personal',
        privacy: 'private',
        timingMode: 'selected-location',
        targetUtc: '2027-06-15T18:00:00.000Z',
        timeZone: 'Africa/Lagos',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { event: { id: string }; ownerSecret: string };
    assert.ok(created.ownerSecret.length > 10);

    // Private event MUST NOT appear in public Explore search
    const searchRes = await fetch(`${baseUrl}/api/countdowns?q=Secret`);
    const searchData = (await searchRes.json()) as { events: Array<{ id: string }> };
    assert.equal(searchData.events.some(e => e.id === created.event.id), false);

    // Unauthorized guest gets 403
    const strangerRes = await fetch(`${baseUrl}/api/countdowns/${created.event.id}`, {
      headers: { 'X-Participant-Id': 'stranger_99' },
    });
    assert.equal(strangerRes.status, 403);

    // Owner generates cryptographic invite link -> guest with invite gets 200
    const invRes = await fetch(`${baseUrl}/api/countdowns/${created.event.id}/invitations`, {
      method: 'POST',
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': created.ownerSecret },
      body: JSON.stringify({ label: 'Close Friends', expiresInHours: 48, maxUses: 5 }),
    });
    assert.equal(invRes.status, 201);
    const { invitation } = (await invRes.json()) as { invitation: { token: string } };

    const invitedRes = await fetch(
      `${baseUrl}/api/countdowns/${created.event.id}?invite=${encodeURIComponent(invitation.token)}`,
      { headers: { 'X-Participant-Id': 'stranger_99' } }
    );
    assert.equal(invitedRes.status, 200);

    // Attempt to tamper with metrics via PATCH is ignored
    const patchRes = await fetch(`${baseUrl}/api/countdowns/${created.event.id}`, {
      method: 'PATCH',
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': created.ownerSecret },
      body: JSON.stringify({ title: 'Updated Surprise', metrics: { verifiedParticipants: 99999 } }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as { event: { title: string; metrics: { verifiedParticipants: number } } };
    assert.equal(patched.event.title, 'Updated Surprise');
    assert.equal(patched.event.metrics.verifiedParticipants, 1);
  });

  it('supports Wish Wall posting, XSS/spam rejection, reactions, reporting, and server-verified Admin RBAC', async () => {
    const listRes = await fetch(`${baseUrl}/api/countdowns`);
    const { events } = (await listRes.json()) as { events: Array<{ id: string }> };
    const evId = events[0].id;

    // Non-admin blocked from admin overview
    const unauthAdmin = await fetch(`${baseUrl}/api/countdowns/admin/overview`);
    assert.equal(unauthAdmin.status, 403);

    // Spam/script wish rejected
    const badWish = await fetch(`${baseUrl}/api/countdowns/${evId}/wishes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Participant-Id': 'wisher_1' },
      body: JSON.stringify({ authorName: 'Spammer', message: '<script>alert(1)</script> http://evil.example' }),
    });
    assert.equal(badWish.status, 400);

    // Valid wish succeeds
    const okWish = await fetch(`${baseUrl}/api/countdowns/${evId}/wishes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Participant-Id': 'wisher_1' },
      body: JSON.stringify({ authorName: 'Tunde', message: 'Wishing everyone joy and peace in the new year!' }),
    });
    assert.equal(okWish.status, 201);
    const { wish } = (await okWish.json()) as { wish: { id: string } };

    // Reaction toggle
    const react1 = await fetch(`${baseUrl}/api/countdowns/${evId}/wishes/${wish.id}/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Participant-Id': 'wisher_2' },
      body: JSON.stringify({ emoji: '✨' }),
    });
    assert.equal(react1.status, 200);
    const react1Data = (await react1.json()) as { wish: { reactionCounts: Record<string, number> } };
    assert.equal(react1Data.wish.reactionCounts['✨'], 1);

    // Report wish
    const repRes = await fetch(`${baseUrl}/api/countdowns/${evId}/wishes/${wish.id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Participant-Id': 'wisher_2' },
      body: JSON.stringify({ reason: 'Testing moderation report queue' }),
    });
    assert.equal(repRes.status, 201);

    // First-run admin passcode claim
    const claimRes = await fetch(`${baseUrl}/api/countdowns/admin/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'VeryStrongAdminPasscode2027!', actorLabel: 'Lead Admin' }),
    });
    assert.equal(claimRes.status, 201);
    const { token } = (await claimRes.json()) as { token: string };

    // Second claim is blocked (4xx)
    const claimAgain = await fetch(`${baseUrl}/api/countdowns/admin/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'AnotherPasscode2027!' }),
    });
    assert.ok(claimAgain.status === 400 || claimAgain.status === 409);

    // Verified admin moderates wish and sees audit log
    const modRes = await fetch(`${baseUrl}/api/countdowns/admin/wishes/${evId}/${wish.id}/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ decision: 'hidden' }),
    });
    assert.equal(modRes.status, 200);

    const overviewRes = await fetch(`${baseUrl}/api/countdowns/admin/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()) as { auditLogs: Array<{ action: string }> };
    assert.ok(overview.auditLogs.some(l => l.action === 'wish.hidden'));
  });
});
