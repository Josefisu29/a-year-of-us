import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApiApp } from '../server';
import { HostedStore } from '../server/hostedStore';
import { CountdownStore } from '../server/countdownStore';
import { CountdownRealtimeHub } from '../server/countdownRealtime';
import { buildCountdownShareUrl } from '../src/lib/countdowns/ogCardGenerator';
import { buildHostedLinkUrl } from '../src/lib/hostedLinksClient';
import { buildFragmentLink } from '../src/lib/sharing';

interface TestSocketClient {
  ws: WebSocket;
  messages: Record<string, unknown>[];
  sendJson: (payload: Record<string, unknown>) => void;
  waitFor: (
    predicate: (msg: Record<string, unknown>) => boolean,
    timeoutMs?: number
  ) => Promise<Record<string, unknown>>;
  close: () => Promise<void>;
}

async function connectSocket(wsUrl: string): Promise<TestSocketClient> {
  const ws = new WebSocket(wsUrl);
  const messages: Record<string, unknown>[] = [];
  const waiters = new Set<(msg: Record<string, unknown>) => void>();

  ws.on('message', raw => {
    try {
      const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
      messages.push(parsed);
      for (const fn of Array.from(waiters)) fn(parsed);
    } catch {
      // ignore
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  return {
    ws,
    messages,
    sendJson: payload => ws.send(JSON.stringify(payload)),
    waitFor: (predicate, timeoutMs = 4000) => {
      const existing = messages.find(predicate);
      if (existing) return Promise.resolve(existing);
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
    },
    close: () =>
      new Promise<void>(resolve => {
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}

describe('canonical shareable links from nested routes', () => {
  it('strips nested /e/:slug paths from countdown, hosted, and fragment links', () => {
    assert.equal(
      buildCountdownShareUrl('new-year-2027', 'https://ayearofus.app', '/e/gen-new-year-2027'),
      'https://ayearofus.app/#countdown=new-year-2027'
    );
    assert.equal(
      buildCountdownShareUrl('evt/1', 'https://example.com/', '/'),
      'https://example.com/#countdown=evt%2F1'
    );

    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      location: {
        origin: 'https://ayearofus.app',
        pathname: '/e/gen-new-year-2027',
        href: 'https://ayearofus.app/e/gen-new-year-2027',
      },
    };
    try {
      assert.equal(
        buildHostedLinkUrl('share_abc123'),
        'https://ayearofus.app/#hosted=share_abc123'
      );
      const frag = buildFragmentLink('share', { kind: 'public-experience', title: 'Hello' });
      assert.ok(
        frag.startsWith('https://ayearofus.app/#share='),
        `Expected canonical root fragment URL, got: ${frag}`
      );
      assert.equal(frag.includes('/e/gen-new-year-2027'), false);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it('ships SPA rewrites and root-relative asset paths so static hosts like Vercel never 404 on deep links', () => {
    const vercelRaw = fs.readFileSync(path.resolve('vercel.json'), 'utf8');
    const vercelConfig = JSON.parse(vercelRaw) as {
      rewrites: Array<{ source: string; destination: string }>;
    };
    assert.ok(Array.isArray(vercelConfig.rewrites) && vercelConfig.rewrites.length > 0);
    assert.equal(vercelConfig.rewrites[0].destination, '/index.html');
    const rewriteRe = new RegExp(`^${vercelConfig.rewrites[0].source}$`);
    assert.equal(rewriteRe.test('/e/gen-new-year-2027'), true);
    assert.equal(rewriteRe.test('/api/countdowns'), false);
    assert.equal(rewriteRe.test('/ws/countdowns'), false);
    assert.equal(rewriteRe.test('/assets/index.js'), false);
    assert.equal(rewriteRe.test('/manifest.json'), false);

    const redirects = fs.readFileSync(path.resolve('public/_redirects'), 'utf8');
    assert.match(redirects, /\/\*\s+\/index\.html\s+200/);

    const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
    assert.match(viteCfg, /base:\s*'\/'/);

    const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
    assert.equal(indexHtml.includes('./manifest.json'), false);
    assert.equal(indexHtml.includes('./icon.svg'), false);
    assert.equal(indexHtml.includes('./icon-192.png'), false);
    assert.equal(indexHtml.includes('./icon-512.png'), false);

    const stageSrc = fs.readFileSync(
      path.resolve('src/components/countdowns/CinematicCountdownStage.tsx'),
      'utf8'
    );
    assert.equal(stageSrc.includes('/e/${encodeURIComponent('), false);

    const ogSrc = fs.readFileSync(
      path.resolve('src/components/countdowns/QuickShareOgDropdown.tsx'),
      'utf8'
    );
    assert.equal(ogSrc.includes('/e/${encodeURIComponent('), false);

    const schedulerSrc = fs.readFileSync(
      path.resolve('server/countdownScheduler.ts'),
      'utf8'
    );
    assert.equal(schedulerSrc.includes('/?countdown='), false);
    assert.ok(schedulerSrc.includes('/#countdown='));
  });
});

describe('real-time hosted link WebSocket synchronization', () => {
  let tmpDir: string;
  let server: http.Server;
  let realtime: CountdownRealtimeHub;
  let baseUrl: string;
  let wsUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayou-hosted-rt-'));
    const hostedStore = new HostedStore(path.join(tmpDir, 'hosted'));
    const countdownStore = new CountdownStore(path.join(tmpDir, 'countdowns'));
    await countdownStore.init();
    realtime = new CountdownRealtimeHub(countdownStore);
    const app = createApiApp(hostedStore, undefined, undefined, {
      countdownStore,
      countdownRealtime: realtime,
    });
    server = http.createServer(app);
    realtime.attachToServer(server);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsUrl = `ws://127.0.0.1:${addr.port}/ws/countdowns`;
  });

  after(async () => {
    realtime.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects invalid hosted shareId subscriptions and broadcasts lifecycle mutations strictly to room subscribers without leaking secrets', async () => {
    // 1. Publish a hosted experience
    const publishRes = await fetch(`${baseUrl}/api/hosted/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storageMode: 'guest-cloud',
        consentAccepted: true,
        retentionDays: 14,
        payload: {
          kind: 'hosted-experience',
          version: 1,
          title: 'Realtime Link Test',
          ownerName: 'Host',
          theme: 'evergreen',
          story: { message: 'Hello world' },
          mediaIds: [],
        },
      }),
    });
    assert.equal(publishRes.status, 201);
    const published = (await publishRes.json()) as {
      shareId: string;
      ownerToken: string;
    };
    assert.ok(published.shareId);
    assert.ok(published.ownerToken);

    const viewer = await connectSocket(wsUrl);
    const bystander = await connectSocket(wsUrl);

    try {
      // Invalid shareId must be rejected
      viewer.sendJson({ type: 'subscribe', scope: 'hosted', shareId: '../bad' });
      const errMsg = await viewer.waitFor(
        m => m.type === 'error' && m.scope === 'hosted' && m.code === 'INVALID_SHARE_ID'
      );
      assert.equal(errMsg.code, 'INVALID_SHARE_ID');

      // Subscribe viewer to target shareId and bystander to an unrelated shareId
      viewer.sendJson({ type: 'subscribe', scope: 'hosted', shareId: published.shareId });
      await viewer.waitFor(
        m => m.type === 'subscribed' && m.scope === 'hosted' && m.shareId === published.shareId
      );
      bystander.sendJson({ type: 'subscribe', scope: 'hosted', shareId: 'unrelated_share_999' });
      await bystander.waitFor(
        m => m.type === 'subscribed' && m.scope === 'hosted' && m.shareId === 'unrelated_share_999'
      );

      // 2. Upload media -> live broadcast (real 1x1 PNG)
      const mediaBytes = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2d8AAAAASUVORK5CYII=',
        'base64'
      );
      const uploadRes = await fetch(`${baseUrl}/api/hosted/${published.shareId}/media/img-1`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'image/png',
          'x-owner-token': published.ownerToken,
          'x-media-mime': 'image/png',
          'x-media-name': 'photo.png',
        },
        body: mediaBytes,
      });
      const uploadText = await uploadRes.text();
      assert.equal(uploadRes.status, 201, `Upload failed: ${uploadText}`);
      const uploadMsg = await viewer.waitFor(
        m =>
          m.type === 'hosted:updated' &&
          m.shareId === published.shareId &&
          (m.hosted as Record<string, unknown>)?.action === 'media_uploaded'
      );
      assert.equal((uploadMsg.hosted as Record<string, unknown>).mediaCount, 1);

      // 3. Password update -> live broadcast with no leaked secrets
      const pwRes = await fetch(`${baseUrl}/api/hosted/${published.shareId}/password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-owner-token': published.ownerToken,
        },
        body: JSON.stringify({ password: 'strong-test-password-123' }),
      });
      assert.equal(pwRes.status, 200);
      const pwMsg = await viewer.waitFor(
        m =>
          m.type === 'hosted:updated' &&
          m.shareId === published.shareId &&
          (m.hosted as Record<string, unknown>)?.action === 'password_updated'
      );
      const pwHosted = pwMsg.hosted as Record<string, unknown>;
      assert.equal(pwHosted.passwordProtected, true);
      assert.equal('ownerToken' in pwHosted, false);
      assert.equal('passwordHash' in pwHosted, false);
      assert.equal(JSON.stringify(pwMsg).includes(published.ownerToken), false);
      assert.equal(JSON.stringify(pwMsg).includes('strong-test-password-123'), false);

      // 4. Revoke -> live broadcast
      const revokeRes = await fetch(`${baseUrl}/api/hosted/${published.shareId}/revoke`, {
        method: 'POST',
        headers: { 'x-owner-token': published.ownerToken },
      });
      assert.equal(revokeRes.status, 200);
      const revokeMsg = await viewer.waitFor(
        m =>
          m.type === 'hosted:updated' &&
          m.shareId === published.shareId &&
          (m.hosted as Record<string, unknown>)?.action === 'revoked'
      );
      assert.equal((revokeMsg.hosted as Record<string, unknown>).status, 'revoked');

      // 5. Republish -> live broadcast
      const republishRes = await fetch(`${baseUrl}/api/hosted/${published.shareId}/republish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-owner-token': published.ownerToken,
        },
        body: JSON.stringify({ retentionDays: 30 }),
      });
      assert.equal(republishRes.status, 200);
      const republishMsg = await viewer.waitFor(
        m =>
          m.type === 'hosted:updated' &&
          m.shareId === published.shareId &&
          (m.hosted as Record<string, unknown>)?.action === 'republished'
      );
      assert.equal((republishMsg.hosted as Record<string, unknown>).version, 2);

      // 6. Delete -> live broadcast
      const deleteRes = await fetch(`${baseUrl}/api/hosted/${published.shareId}`, {
        method: 'DELETE',
        headers: { 'x-owner-token': published.ownerToken },
      });
      assert.equal(deleteRes.status, 200);
      const deleteMsg = await viewer.waitFor(
        m =>
          m.type === 'hosted:updated' &&
          m.shareId === published.shareId &&
          (m.hosted as Record<string, unknown>)?.action === 'deleted'
      );
      assert.equal((deleteMsg.hosted as Record<string, unknown>).deleted, true);

      // Give event loop a brief beat and ensure bystander received ZERO hosted:updated events
      await new Promise(resolve => setTimeout(resolve, 60));
      const leaked = bystander.messages.filter(m => m.type === 'hosted:updated');
      assert.equal(leaked.length, 0);
    } finally {
      await viewer.close();
      await bystander.close();
    }
  });
});
