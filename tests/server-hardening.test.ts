import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server.ts';
import { HostedStore } from '../server/hostedStore.ts';
import { SlidingWindowRateLimiter } from '../server/musicDiscoveryService.ts';

async function withHardenedTestServer(
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayou-server-hardening-'));
  const store = new HostedStore({
    baseDir: tempDir,
    tokenSecret: 'test-hardening-secret-key-0123456789',
  });
  await store.init();

  const app = createApiApp(store, undefined, undefined, {
    aiRateLimiter: new SlidingWindowRateLimiter(1, 60_000),
    publishRateLimiter: new SlidingWindowRateLimiter(1, 60_000),
  });

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => (err ? reject(err) : resolve())));
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

test('server health reports v3.4.0 and rate limits /api/ai/story and /api/hosted/publish', async () => {
  await withHardenedTestServer(async baseUrl => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json() as { ok: boolean; version: string };
    assert.equal(health.ok, true);
    assert.equal(health.version, '3.4.0');

    // /api/ai/story allows first call (validation/503), rate-limits second with 429 headers
    const aiFirst = await fetch(`${baseUrl}/api/ai/story`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.notEqual(aiFirst.status, 429);
    assert.equal(aiFirst.headers.get('x-ratelimit-remaining'), '0');

    const aiSecond = await fetch(`${baseUrl}/api/ai/story`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(aiSecond.status, 429);
    assert.equal(aiSecond.headers.get('x-ratelimit-remaining'), '0');
    assert.ok(Number(aiSecond.headers.get('retry-after')) >= 1);

    // /api/hosted/publish allows first call, rate-limits second with 429 headers
    const publishPayload = {
      storageMode: 'guest-cloud',
      consentAccepted: true,
      retentionDays: 7,
      payload: {
        title: 'Rate Limit Check',
        theme: 'midnight',
        story: { intro: 'Testing server hardening.' },
      },
    };

    const pubFirst = await fetch(`${baseUrl}/api/hosted/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(publishPayload),
    });
    assert.equal(pubFirst.status, 201);
    assert.equal(pubFirst.headers.get('x-ratelimit-remaining'), '0');

    const pubSecond = await fetch(`${baseUrl}/api/hosted/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(publishPayload),
    });
    assert.equal(pubSecond.status, 429);
    assert.equal(pubSecond.headers.get('x-ratelimit-remaining'), '0');
    assert.ok(Number(pubSecond.headers.get('retry-after')) >= 1);

    // Malformed JSON returns structured JSON 400 instead of Express HTML error page
    const badJsonRes = await fetch(`${baseUrl}/api/ai/story`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJson = await badJsonRes.json() as { code?: string };
    assert.equal(badJson.code, 'INVALID_JSON');

    // Malformed percent-encoded headers never throw unhandled URIError
    const pubData = await pubFirst.json() as { shareId: string };
    const badHeaderRes = await fetch(`${baseUrl}/api/hosted/${pubData.shareId}/media/m1`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-media-name': '%E0%A4%A',
        'x-media-caption': '%ZZ',
      },
      body: Buffer.from('tiny'),
    });
    assert.ok(badHeaderRes.status === 403 || badHeaderRes.status === 400);
    const badHeaderJson = await badHeaderRes.json() as { error?: string };
    assert.ok(typeof badHeaderJson.error === 'string' && badHeaderJson.error.length > 0);
  });
});
