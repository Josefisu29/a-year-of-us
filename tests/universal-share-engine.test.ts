import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildCanonicalShareUrl,
  buildSocialShareUrls,
  generateShareMessage,
  isSafeShareUrl,
  readShareRefFromUrl,
} from '../src/lib/shareEngine.ts';
import { ShareAttributionStore } from '../server/shareAttributionStore.ts';
import { CountdownStore } from '../server/countdownStore.ts';
import { createApiApp } from '../server.ts';

async function startTempServer() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayou-share-test-'));
  process.env.SHARE_STORE_DIR = dir;
  process.env.COUNTDOWN_DATA_DIR = dir;
  process.env.SHARE_SIGNING_SECRET = 'test-signing-secret-at-least-32-chars-long';
  process.env.COUNTDOWN_ADMIN_SECRET = 'test-admin-passcode-12345';
  const countdownStore = new CountdownStore({ dataDir: dir });
  const shareStore = new ShareAttributionStore({ dataDir: dir, signingSecret: 'test-signing-secret-at-least-32-chars-long' });
  const app = createApiApp(undefined, undefined, undefined, {
    countdownStore,
    shareStore,
  });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    dir,
    baseUrl,
    countdownStore,
    shareStore,
    close: async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      await fs.rm(dir, { recursive: true, force: true });
    },
  };
}

describe('Universal Share Engine — URL, Social Encoding & Safety', () => {
  it('builds canonical root-relative URLs for all 15 A Year of Us destination types with zero nested /e/ paths', () => {
    const origin = 'https://ayearofus.app';
    const cases: Array<[Parameters<typeof buildCanonicalShareUrl>[0], string]> = [
      [{ type: 'home' }, 'https://ayearofus.app/'],
      [{ type: 'explore' }, 'https://ayearofus.app/#explore'],
      [{ type: 'inbox' }, 'https://ayearofus.app/#inbox'],
      [{ type: 'memories' }, 'https://ayearofus.app/#memories'],
      [{ type: 'events' }, 'https://ayearofus.app/#events'],
      [{ type: 'countdown', resourceId: 'gen-new-year-2027' }, 'https://ayearofus.app/#countdown=gen-new-year-2027'],
      [
        { type: 'celebration', resourceId: 'gen-new-year-2027' },
        'https://ayearofus.app/#countdown=gen-new-year-2027&view=celebration',
      ],
      [{ type: 'hosted', resourceId: 'abc123def456' }, 'https://ayearofus.app/#hosted=abc123def456'],
      [{ type: 'rsvp', resourceId: 'rsvp_001' }, 'https://ayearofus.app/#rsvp=rsvp_001'],
      [{ type: 'circle', resourceId: 'circle-99' }, 'https://ayearofus.app/#live-circle=circle-99'],
      [{ type: 'campaign', resourceId: 'new-year-2027' }, 'https://ayearofus.app/#campaign=new-year-2027'],
      [{ type: 'album', resourceId: 'album-01' }, 'https://ayearofus.app/#album=album-01'],
      [{ type: 'guestbook', resourceId: 'gb-01' }, 'https://ayearofus.app/#guestbook=gb-01'],
      [{ type: 'profile', resourceId: 'pub-01' }, 'https://ayearofus.app/#profile=pub-01'],
      [{ type: 'wrapped', resourceId: 'tok_abc' }, 'https://ayearofus.app/#share=tok_abc'],
    ];
    for (const [dest, expected] of cases) {
      const built = buildCanonicalShareUrl(dest, { origin });
      assert.equal(built, expected);
      assert.ok(!built.includes('/e/e/'));
    }
  });

  it('rejects malformed destination IDs and unsafe protocols', () => {
    assert.throws(() => buildCanonicalShareUrl({ type: 'countdown', resourceId: '../etc/passwd' }));
    assert.throws(() => buildCanonicalShareUrl({ type: 'hosted', resourceId: 'javascript:alert(1)' }));
    assert.equal(isSafeShareUrl('javascript:alert(1)'), false);
    assert.equal(isSafeShareUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeShareUrl('https://ayearofus.app/#countdown=gen-new-year-2027'), true);
    assert.throws(() =>
      buildSocialShareUrls({ url: 'javascript:alert(1)', text: 'Bad link' })
    );
  });

  it('encodes WhatsApp, Telegram, Facebook, X, and Email share URLs cleanly', () => {
    const shareUrl = 'https://ayearofus.app/#countdown=gen-new-year-2027&ref=sh_abcdef1234.1234567890abcdef';
    const text = generateShareMessage({ type: 'celebration', resourceId: 'gen-new-year-2027' }, 'New Year 2027');
    const social = buildSocialShareUrls({ url: shareUrl, text, subject: 'New Year 2027' });

    assert.ok(social.whatsapp.startsWith('https://wa.me/?text='));
    assert.ok(social.telegram.startsWith('https://t.me/share/url?url='));
    assert.ok(social.facebook.startsWith('https://www.facebook.com/sharer/sharer.php?u='));
    assert.ok(social.x.startsWith('https://twitter.com/intent/tweet?text='));
    assert.ok(social.email.startsWith('mailto:?subject='));
    for (const val of Object.values(social)) {
      assert.ok(decodeURIComponent(val).includes(shareUrl));
    }
  });

  it('extracts ref tokens from both hash and query strings', () => {
    assert.equal(
      readShareRefFromUrl('?ref=sh_query12345.1234567890abcdef', ''),
      'sh_query12345.1234567890abcdef'
    );
    assert.equal(
      readShareRefFromUrl('', '#countdown=gen-new-year-2027&ref=sh_hash123456.1234567890abcdef'),
      'sh_hash123456.1234567890abcdef'
    );
  });
});

describe('Universal Share Attribution Store & API — End-to-End', () => {
  it('supports Customer A -> Customer B attribution, guest flow, opt-in display name vs neutral label, and PII rejection', async () => {
    const env = await startTempServer();
    try {
      // Customer A creates link with opt-in display name
      const createRes = await fetch(`${env.baseUrl}/api/shares`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: { type: 'countdown', resourceId: 'gen-new-year-2027' },
          participantId: 'user-a-001',
          showReferrerName: true,
          displayName: 'Amara',
          title: 'New Year 2027',
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as {
        shareId: string;
        refToken: string;
        ownerToken: string;
        canonicalUrl: string;
        attributionLabel: string;
      };
      assert.ok(created.refToken.startsWith('sh_'));
      assert.ok(!created.canonicalUrl.includes('user-a-001'));
      assert.equal(created.attributionLabel, 'Shared with you by Amara.');

      // Rejects email/phone leaks in display name
      const piiRes = await fetch(`${env.baseUrl}/api/shares`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: { type: 'celebration', resourceId: 'gen-new-year-2027' },
          participantId: 'user-a-001',
          showReferrerName: true,
          displayName: 'amara@example.com',
        }),
      });
      assert.equal(piiRes.status, 201);
      const piiCreated = (await piiRes.json()) as { attributionLabel: string };
      assert.equal(piiCreated.attributionLabel, 'Someone shared this with you.');

      // Guest shares without display name -> neutral attribution
      const guestRes = await fetch(`${env.baseUrl}/api/shares`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: { type: 'celebration', resourceId: 'gen-new-year-2027' },
          showReferrerName: false,
        }),
      });
      assert.equal(guestRes.status, 201);
      const guestCreated = (await guestRes.json()) as { refToken: string; attributionLabel: string };
      assert.equal(guestCreated.attributionLabel, 'Someone shared this with you.');

      // Customer B resolves & attributes
      const resolveRes = await fetch(`${env.baseUrl}/api/shares/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: created.refToken, visitorId: 'user-b-002' }),
      });
      assert.equal(resolveRes.status, 200);
      const resolved = (await resolveRes.json()) as {
        ok: boolean;
        attributed: boolean;
        attributionLabel: string;
        duplicate: boolean;
      };
      assert.equal(resolved.ok, true);
      assert.equal(resolved.attributed, true);
      assert.equal(resolved.attributionLabel, 'Shared with you by Amara.');

      // Duplicate open is deduped
      const dupRes = await fetch(`${env.baseUrl}/api/shares/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: created.refToken, visitorId: 'user-b-002' }),
      });
      const dup = (await dupRes.json()) as { duplicate: boolean };
      assert.equal(dup.duplicate, true);

      // Self-referral is blocked
      const selfRes = await fetch(`${env.baseUrl}/api/shares/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: created.refToken, visitorId: 'user-a-001' }),
      });
      const selfData = (await selfRes.json()) as { ok: boolean; selfReferral: boolean; attributed: boolean };
      assert.equal(selfData.ok, true);
      assert.equal(selfData.selfReferral, true);
      assert.equal(selfData.attributed, false);

      // Tampered HMAC signature is rejected
      const tampered = `${created.refToken.slice(0, -4)}zzzz`;
      const tamperRes = await fetch(`${env.baseUrl}/api/shares/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: tampered, visitorId: 'user-c-003' }),
      });
      assert.equal(tamperRes.status, 400);
      const tamperData = (await tamperRes.json()) as { ok: boolean; reason: string };
      assert.equal(tamperData.ok, false);
      assert.equal(tamperData.reason, 'invalid_signature');

      // Registration event tracked once (deduped)
      await fetch(`${env.baseUrl}/api/shares/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: created.refToken, eventType: 'registered', visitorId: 'user-b-002' }),
      });
      await fetch(`${env.baseUrl}/api/shares/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: created.refToken, eventType: 'registered', visitorId: 'user-b-002' }),
      });

      // Revocation requires owner token or admin
      const badRevoke = await fetch(`${env.baseUrl}/api/shares/${created.shareId}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerToken: 'wrong-token' }),
      });
      assert.equal(badRevoke.status, 403);

      const goodRevoke = await fetch(`${env.baseUrl}/api/shares/${created.shareId}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerToken: created.ownerToken }),
      });
      assert.equal(goodRevoke.status, 200);

      const afterRevoke = await fetch(`${env.baseUrl}/api/shares/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refToken: created.refToken, visitorId: 'user-d-004' }),
      });
      assert.equal(afterRevoke.status, 410);

      // Admin analytics requires valid admin bearer token
      const unauthAnalytics = await fetch(`${env.baseUrl}/api/shares/admin/analytics`);
      assert.equal(unauthAnalytics.status, 401);

      const loginRes = await fetch(`${env.baseUrl}/api/countdowns/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'test-admin-passcode-12345', actorLabel: 'Test Admin' }),
      });
      assert.equal(loginRes.status, 200);
      const { token: adminToken } = (await loginRes.json()) as { token: string };

      const analyticsRes = await fetch(`${env.baseUrl}/api/shares/admin/analytics`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(analyticsRes.status, 200);
      const analytics = (await analyticsRes.json()) as {
        totals: {
          totalLinks: number;
          revokedLinks: number;
          opened: number;
          attributed: number;
          registered: number;
          tamperedAttempts: number;
          selfReferralBlocks: number;
        };
        topReferrers: Array<{ referrerAlias: string }>;
      };
      assert.equal(analytics.totals.totalLinks, 3);
      assert.equal(analytics.totals.revokedLinks, 1);
      assert.equal(analytics.totals.registered, 1); // deduped!
      assert.equal(analytics.totals.tamperedAttempts, 1);
      assert.equal(analytics.totals.selfReferralBlocks, 1);
      assert.ok(analytics.topReferrers.every(r => !r.referrerAlias.includes('user-a-001')));
    } finally {
      await env.close();
    }
  });
});

describe('Source-Code & Deployment Exposure Protection', () => {
  it('excludes secrets, runtime data, internal docs, and source maps from deployment', async () => {
    const root = process.cwd();
    const [vercelJson, vercelIgnore, gitIgnore, viteConfig] = await Promise.all([
      fs.readFile(path.join(root, 'vercel.json'), 'utf8'),
      fs.readFile(path.join(root, '.vercelignore'), 'utf8'),
      fs.readFile(path.join(root, '.gitignore'), 'utf8'),
      fs.readFile(path.join(root, 'vite.config.ts'), 'utf8'),
    ]);

    assert.ok(vercelJson.includes('/index.html'));
    assert.ok(vercelIgnore.includes('.env'));
    assert.ok(vercelIgnore.includes('.ayou-data/'));
    assert.ok(vercelIgnore.includes('*.zip'));
    assert.ok(vercelIgnore.includes('server/'));
    assert.ok(gitIgnore.includes('.ayou-data/'));
    assert.ok(gitIgnore.includes('*.zip'));
    assert.ok(viteConfig.includes('sourcemap: false'));
  });
});
