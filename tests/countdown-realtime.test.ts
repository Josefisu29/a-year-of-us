import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { WebSocket } from 'ws';
import { CountdownStore } from '../server/countdownStore';
import { CountdownRealtimeHub } from '../server/countdownRealtime';
import { registerCountdownRoutes } from '../server/routes/countdowns.routes';

interface TestSocketClient {
  ws: WebSocket;
  messages: Record<string, unknown>[];
  sendJson: (payload: Record<string, unknown>) => void;
  waitFor: (predicate: (msg: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
  close: () => Promise<void>;
}

async function connectTestSocket(wsUrl: string): Promise<TestSocketClient> {
  const ws = new WebSocket(wsUrl);
  const messages: Record<string, unknown>[] = [];
  const waiters = new Set<(msg: Record<string, unknown>) => void>();

  ws.on('message', raw => {
    try {
      const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
      messages.push(parsed);
      for (const fn of Array.from(waiters)) {
        fn(parsed);
      }
    } catch {
      // ignore non-json frames
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', err => reject(err));
  });

  const sendJson = (payload: Record<string, unknown>) => {
    ws.send(JSON.stringify(payload));
  };

  const waitFor = (
    predicate: (msg: Record<string, unknown>) => boolean,
    timeoutMs = 3000
  ): Promise<Record<string, unknown>> => {
    const existing = messages.find(predicate);
    if (existing) {
      return Promise.resolve(existing);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiters.delete(onMsg);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for WS message.`));
      }, timeoutMs);
      const onMsg = (msg: Record<string, unknown>) => {
        if (predicate(msg)) {
          clearTimeout(timer);
          waiters.delete(onMsg);
          resolve(msg);
        }
      };
      waiters.add(onMsg);
    });
  };

  const close = async () => {
    if (ws.readyState === WebSocket.CLOSED) return;
    await new Promise<void>(resolve => {
      ws.once('close', () => resolve());
      ws.close();
    });
  };

  return { ws, messages, sendJson, waitFor, close };
}

describe('Countdown Realtime WebSocket Hub & Broadcast Integration', () => {
  let server: Server;
  let hub: CountdownRealtimeHub;
  let baseUrl = '';
  let wsUrl = '';
  let tmpDir = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayou-countdown-rt-'));
    const app = express();
    app.use(express.json());
    const store = new CountdownStore({ dataDir: tmpDir, envAdminSecret: 'test-admin-secret-999999' });
    hub = new CountdownRealtimeHub(store);
    registerCountdownRoutes(app, {
      store,
      getClientIp: req => req.ip || '127.0.0.1',
      realtimeHub: hub,
    });
    await new Promise<void>(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        hub.attachToServer(server);
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
          wsUrl = `ws://127.0.0.1:${addr.port}/ws/countdowns`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    hub.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('acknowledges hello & replies to clock:sync with serverNowMs', async () => {
    const client = await connectTestSocket(wsUrl);
    try {
      const sentAt = Date.now();
      client.sendJson({ type: 'hello', participantId: 'rt_clock_user' });
      const ack = await client.waitFor(m => m.type === 'hello:ack');
      assert.equal(ack.participantId, 'rt_clock_user');

      client.sendJson({ type: 'clock:sync', clientSentMs: sentAt });
      const pong = await client.waitFor(m => m.type === 'clock:pong');
      assert.equal(pong.clientSentMs, sentAt);
      assert.equal(typeof pong.serverNowMs, 'number');
    } finally {
      await client.close();
    }
  });

  it('tracks multi-tab live presence accurately and decrements only when last tab closes', async () => {
    const listRes = await fetch(`${baseUrl}/api/countdowns`);
    const { events } = (await listRes.json()) as { events: Array<{ id: string }> };
    const eventId = events[0].id;

    const viewerA1 = await connectTestSocket(wsUrl);
    const viewerA2 = await connectTestSocket(wsUrl);
    const viewerB = await connectTestSocket(wsUrl);
    try {
      viewerA1.sendJson({ type: 'hello', participantId: 'presence_user_A' });
      viewerA2.sendJson({ type: 'hello', participantId: 'presence_user_A' });
      viewerB.sendJson({ type: 'hello', participantId: 'presence_user_B' });

      await Promise.all([
        viewerA1.waitFor(m => m.type === 'hello:ack'),
        viewerA2.waitFor(m => m.type === 'hello:ack'),
        viewerB.waitFor(m => m.type === 'hello:ack'),
      ]);

      viewerB.sendJson({ type: 'subscribe', scope: 'event', eventId });
      const bSub = await viewerB.waitFor(m => m.type === 'subscribed' && m.eventId === eventId);
      assert.equal(bSub.liveViewers, 1);

      // First tab of A joins -> liveViewers becomes 2
      viewerA1.sendJson({ type: 'subscribe', scope: 'event', eventId });
      await viewerA1.waitFor(m => m.type === 'subscribed' && m.eventId === eventId);
      const bump = await viewerB.waitFor(m => m.type === 'event:presence' && m.liveViewers === 2);
      assert.equal(bump.liveViewers, 2);

      // Second tab of same viewer A joins -> liveViewers stays 2 (refcounted)
      viewerA2.sendJson({ type: 'subscribe', scope: 'event', eventId });
      const a2Sub = await viewerA2.waitFor(m => m.type === 'subscribed' && m.eventId === eventId);
      assert.equal(a2Sub.liveViewers, 2);

      // Closing 1st tab of A leaves viewer A's 2nd tab connected -> stays 2
      await viewerA1.close();
      await new Promise(r => setTimeout(r, 80));
      const detailAfterOneClose = await fetch(`${baseUrl}/api/countdowns/${eventId}`);
      const detailJson1 = (await detailAfterOneClose.json()) as { event: { metrics: { liveViewers: number } } };
      assert.equal(detailJson1.event.metrics.liveViewers, 2);

      // Closing 2nd (last) tab of A immediately drops liveViewers to 1 and notifies B
      await viewerA2.close();
      const drop = await viewerB.waitFor(
        m => m.type === 'event:presence' && m.eventId === eventId && m.liveViewers === 1
      );
      assert.equal(drop.liveViewers, 1);
    } finally {
      await Promise.all([viewerA1.close(), viewerA2.close(), viewerB.close()]);
    }
  });

  it('broadcasts join, wish post/react/delete, stage reaction, and catalog creation in realtime without leaking reactedByMe', async () => {
    const listRes = await fetch(`${baseUrl}/api/countdowns`);
    const { events } = (await listRes.json()) as { events: Array<{ id: string }> };
    const eventId = events[0].id;

    const actorHeaders = { 'Content-Type': 'application/json', 'X-Participant-Id': 'rt_actor_1' };
    const watcher = await connectTestSocket(wsUrl);
    const catalogWatcher = await connectTestSocket(wsUrl);

    try {
      watcher.sendJson({ type: 'hello', participantId: 'rt_watcher_2' });
      catalogWatcher.sendJson({ type: 'hello', participantId: 'rt_catalog_3' });
      await Promise.all([
        watcher.waitFor(m => m.type === 'hello:ack'),
        catalogWatcher.waitFor(m => m.type === 'hello:ack'),
      ]);

      watcher.sendJson({ type: 'subscribe', scope: 'event', eventId });
      catalogWatcher.sendJson({ type: 'subscribe', scope: 'catalog' });
      await Promise.all([
        watcher.waitFor(m => m.type === 'subscribed' && m.eventId === eventId),
        catalogWatcher.waitFor(m => m.type === 'subscribed' && m.scope === 'catalog'),
      ]);

      // 1. Actor joins -> watcher & catalog receive updated metrics & participant count
      const joinRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/join`, {
        method: 'POST',
        headers: actorHeaders,
        body: JSON.stringify({ displayName: 'Kemi', showDisplayName: true, countryCode: 'NG' }),
      });
      assert.equal(joinRes.status, 200);
      const joinMsg = await watcher.waitFor(
        m => m.type === 'event:updated' && m.eventId === eventId
      );
      assert.equal((joinMsg.event as { metrics: { verifiedParticipants: number } }).metrics.verifiedParticipants, 1);

      const catJoinMsg = await catalogWatcher.waitFor(
        m => m.type === 'catalog:upsert' && m.eventId === eventId
      );
      assert.equal(
        (catJoinMsg.event as { metrics: { verifiedParticipants: number } }).metrics.verifiedParticipants,
        1
      );

      // 2. Actor posts wish -> watcher gets wish:added immediately
      const wishRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes`, {
        method: 'POST',
        headers: actorHeaders,
        body: JSON.stringify({ authorName: 'Kemi', message: 'Happy celebration together!' }),
      });
      assert.equal(wishRes.status, 201);
      const { wish } = (await wishRes.json()) as { wish: { id: string } };
      const addedMsg = await watcher.waitFor(m => m.type === 'wish:added' && m.eventId === eventId);
      assert.equal((addedMsg.wish as { id: string }).id, wish.id);

      // 3. Actor reacts to wish -> watcher gets wish:updated WITHOUT actor's reactedByMe array
      const reactRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes/${wish.id}/react`, {
        method: 'POST',
        headers: actorHeaders,
        body: JSON.stringify({ emoji: '🎉' }),
      });
      assert.equal(reactRes.status, 200);
      const updatedWishMsg = await watcher.waitFor(
        m => m.type === 'wish:updated' && (m.wish as { id: string })?.id === wish.id
      );
      const broadcastWish = updatedWishMsg.wish as {
        reactionCounts: Record<string, number>;
        reactedByMe?: string[];
      };
      assert.equal(broadcastWish.reactionCounts['🎉'], 1);
      assert.equal(broadcastWish.reactedByMe, undefined);

      // 4. Actor triggers stage reaction -> watcher receives event:reaction
      const stageReactRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/reactions`, {
        method: 'POST',
        headers: actorHeaders,
        body: JSON.stringify({ emoji: '✨' }),
      });
      assert.equal(stageReactRes.status, 200);
      const reactEventMsg = await watcher.waitFor(
        m => m.type === 'event:reaction' && m.eventId === eventId && m.emoji === '✨'
      );
      assert.equal((reactEventMsg.reactionCounts as Record<string, number>)['✨'], 1);

      // 5. Actor deletes wish -> watcher gets wish:deleted
      const delRes = await fetch(`${baseUrl}/api/countdowns/${eventId}/wishes/${wish.id}`, {
        method: 'DELETE',
        headers: actorHeaders,
      });
      assert.equal(delRes.status, 200);
      const delMsg = await watcher.waitFor(m => m.type === 'wish:deleted' && m.wishId === wish.id);
      assert.equal(delMsg.wishId, wish.id);

      // Clean up join
      await fetch(`${baseUrl}/api/countdowns/${eventId}/leave`, {
        method: 'POST',
        headers: actorHeaders,
        body: JSON.stringify({}),
      });
    } finally {
      await Promise.all([watcher.close(), catalogWatcher.close()]);
    }
  });

  it('enforces private event authorization, evicts on privacy/invite revocation, and isolates private group wishes', async () => {
    const ownerHeaders = { 'Content-Type': 'application/json', 'X-Participant-Id': 'rt_owner_priv' };
    const createRes = await fetch(`${baseUrl}/api/countdowns`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        kind: 'personal',
        title: 'Secret Wedding Dinner',
        category: 'wedding',
        timingMode: 'fixed-global',
        targetUtc: new Date(Date.now() + 86_400_000).toISOString(),
        timeZone: 'UTC',
        privacy: 'private',
        lifecycleStatus: 'published',
      }),
    });
    assert.equal(createRes.status, 201);
    const { event: privEvent, ownerSecret } = (await createRes.json()) as {
      event: { id: string };
      ownerSecret: string;
    };

    const invRes = await fetch(`${baseUrl}/api/countdowns/${privEvent.id}/invitations`, {
      method: 'POST',
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
      body: JSON.stringify({ label: 'Guest Invite', expiresInHours: 12, maxUses: 5 }),
    });
    const { invitation } = (await invRes.json()) as { invitation: { token: string } };

    // Create a private group on the private event
    const groupRes = await fetch(`${baseUrl}/api/countdowns/${privEvent.id}/groups`, {
      method: 'POST',
      headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
      body: JSON.stringify({ name: 'Family Circle', ownerDisplayName: 'Owner' }),
    });
    const { group } = (await groupRes.json()) as { group: { id: string } };

    const stranger = await connectTestSocket(wsUrl);
    const guest = await connectTestSocket(wsUrl);
    const ownerSock = await connectTestSocket(wsUrl);

    try {
      stranger.sendJson({ type: 'hello', participantId: 'rt_stranger' });
      guest.sendJson({
        type: 'hello',
        participantId: 'rt_invited_guest',
        inviteTokens: { [privEvent.id]: invitation.token },
      });
      ownerSock.sendJson({
        type: 'hello',
        participantId: 'rt_owner_priv',
        ownerMap: { [privEvent.id]: ownerSecret },
      });
      await Promise.all([
        stranger.waitFor(m => m.type === 'hello:ack'),
        guest.waitFor(m => m.type === 'hello:ack'),
        ownerSock.waitFor(m => m.type === 'hello:ack'),
      ]);

      // Stranger cannot subscribe to private event
      stranger.sendJson({ type: 'subscribe', scope: 'event', eventId: privEvent.id });
      const errMsg = await stranger.waitFor(m => m.type === 'error' && m.eventId === privEvent.id);
      assert.equal(errMsg.code, 'FORBIDDEN');

      // Invited guest & owner CAN subscribe
      guest.sendJson({ type: 'subscribe', scope: 'event', eventId: privEvent.id });
      ownerSock.sendJson({ type: 'subscribe', scope: 'event', eventId: privEvent.id });
      await Promise.all([
        guest.waitFor(m => m.type === 'subscribed' && m.eventId === privEvent.id),
        ownerSock.waitFor(m => m.type === 'subscribed' && m.eventId === privEvent.id),
      ]);

      // Owner posts private group wish -> owner receives it, non-group guest MUST NOT receive it
      const gWishRes = await fetch(`${baseUrl}/api/countdowns/${privEvent.id}/wishes`, {
        method: 'POST',
        headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
        body: JSON.stringify({
          authorName: 'Owner',
          message: 'Private family toast only!',
          groupId: group.id,
        }),
      });
      assert.equal(gWishRes.status, 201);
      await ownerSock.waitFor(
        m => m.type === 'wish:added' && (m.wish as { groupId?: string })?.groupId === group.id
      );
      await new Promise(r => setTimeout(r, 80));
      const leakedToGuest = guest.messages.some(
        m => m.type === 'wish:added' && (m.wish as { groupId?: string })?.groupId === group.id
      );
      assert.equal(leakedToGuest, false);

      // Owner revokes invite -> guest socket is evicted with event:revoked!
      const revokeRes = await fetch(
        `${baseUrl}/api/countdowns/${privEvent.id}/invitations/${invitation.token}`,
        {
          method: 'DELETE',
          headers: { ...ownerHeaders, 'X-Countdown-Owner-Secret': ownerSecret },
        }
      );
      assert.equal(revokeRes.status, 200);
      const revokedMsg = await guest.waitFor(
        m => m.type === 'event:revoked' && m.eventId === privEvent.id
      );
      assert.equal(revokedMsg.eventId, privEvent.id);
    } finally {
      await Promise.all([stranger.close(), guest.close(), ownerSock.close()]);
    }
  });
});
