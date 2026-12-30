import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CountdownApiError,
  fetchCountdowns,
  fetchCountdownsFromApi,
  parseJsonOrThrow,
  resetCountdownClientCachesForTest,
  validateCountdownListPayload,
} from '../src/lib/countdowns/countdownClient';
import {
  buildInitialGeneralEvents,
  normalizeCountdownEvent,
  queryCountdownEvents,
} from '../src/lib/countdowns/officialCatalog';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function htmlResponse(html = '<!doctype html><html><body>SPA Shell</body></html>', status = 200): Response {
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

function plainErrorResponse(status: number, body = ''): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain' },
  });
}

describe('Explore Celebrations Client Parsing, Fallback & Isolation', () => {
  beforeEach(() => {
    resetCountdownClientCachesForTest();
  });

  it('rejects HTTP 404 structured JSON and non-JSON responses with CountdownApiError', async () => {
    await assert.rejects(
      () => parseJsonOrThrow(jsonResponse({ error: 'Celebrations route missing.' }, 404)),
      err =>
        err instanceof CountdownApiError &&
        err.status === 404 &&
        err.isStructuredJsonError === true &&
        err.message === 'Celebrations route missing.'
    );

    await assert.rejects(
      () => parseJsonOrThrow(plainErrorResponse(404)),
      err =>
        err instanceof CountdownApiError &&
        err.status === 404 &&
        err.isStructuredJsonError === false &&
        err.message === 'Request failed (404).'
    );
  });

  it('rejects HTTP 500, malformed JSON, non-API HTML, and invalid payload shapes', async () => {
    await assert.rejects(
      () => parseJsonOrThrow(jsonResponse({ error: 'Database unavailable' }, 500)),
      err => err instanceof CountdownApiError && err.status === 500 && err.message === 'Database unavailable'
    );

    await assert.rejects(
      () =>
        parseJsonOrThrow(
          new Response('{not-valid-json', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        ),
      err => err instanceof CountdownApiError && err.isMalformedJson === true
    );

    await assert.rejects(
      () => parseJsonOrThrow(htmlResponse()),
      err => err instanceof CountdownApiError && err.isNonApiHtml === true
    );

    assert.throws(
      () => validateCountdownListPayload({ total: 5 }),
      err => err instanceof CountdownApiError && err.isMalformedShape === true
    );

    assert.throws(
      () => validateCountdownListPayload({ events: 'invalid' }),
      err => err instanceof CountdownApiError && err.isMalformedShape === true
    );

    assert.throws(
      () => validateCountdownListPayload({ events: [{ invalid: true }] }),
      err => err instanceof CountdownApiError && err.isMalformedShape === true
    );
  });

  it('handles valid empty event lists and normalizes partial celebration documents safely', () => {
    const empty = validateCountdownListPayload({ events: [], total: 0, page: 1, pageSize: 24 });
    assert.equal(empty.events.length, 0);
    assert.equal(empty.total, 0);

    const partial = validateCountdownListPayload({
      events: [
        {
          id: 'firestore_evt_1',
          title: 'Minimal Firestore Celebration',
          category: 'cultural',
          privacy: 'public',
          lifecycleStatus: 'published',
          timingMode: 'fixed-utc',
          targetUtc: '2027-08-01T12:00:00.000Z',
        },
      ],
    });
    assert.equal(partial.events.length, 1);
    const ev = partial.events[0];
    assert.equal(ev.title, 'Minimal Firestore Celebration');
    assert.equal(ev.visual.themeId, 'cultural');
    assert.equal(ev.metrics.verifiedParticipants, 0);
    assert.equal(ev.metrics.wishCount, 0);
    assert.deepEqual(ev.regions, ['GLOBAL']);
    assert.ok(ev.afterglow.greetingHeadline.length > 0);

    assert.equal(normalizeCountdownEvent({ id: 'broken' }), null);
  });

  it('propagates network failures and never masks real backend errors with fallback', async () => {
    const failingFetch: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(() => fetchCountdowns({}, undefined, { fetchImpl: failingFetch }), TypeError);

    // Backend IS mounted (/api/health -> 200 ok), but /api/countdowns -> 404 -> MUST throw 404
    const brokenRouteFetch: typeof fetch = async input => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return jsonResponse({ ok: true }, 200);
      }
      return plainErrorResponse(404);
    };
    await assert.rejects(
      () => fetchCountdowns({}, undefined, { fetchImpl: brokenRouteFetch }),
      err => err instanceof CountdownApiError && err.status === 404
    );

    // Structured JSON 404 from an API endpoint ALWAYS throws even without health probe
    const structured404Fetch: typeof fetch = async () => jsonResponse({ error: 'Countdown service missing' }, 404);
    await assert.rejects(
      () => fetchCountdowns({}, undefined, { fetchImpl: structured404Fetch }),
      err => err instanceof CountdownApiError && err.status === 404
    );

    // Strict API mode never uses serverless fallback
    const static404Fetch: typeof fetch = async () => plainErrorResponse(404);
    await assert.rejects(
      () => fetchCountdownsFromApi({}, undefined, static404Fetch),
      err => err instanceof CountdownApiError && err.status === 404
    );
  });

  it('loads real official public catalog cleanly on static/serverless deployments without a backend', async () => {
    const staticMissingApiFetch: typeof fetch = async () => plainErrorResponse(404);
    const res = await fetchCountdowns({ sort: 'featured', pageSize: 24 }, undefined, {
      fetchImpl: staticMissingApiFetch,
    });
    assert.ok(res.events.length >= 8);
    assert.equal(res.total, res.events.length);
    assert.ok(res.events.every(ev => ev.privacy === 'public' && ev.lifecycleStatus === 'published'));
    assert.equal(res.events[0].metrics.verifiedParticipants, 0);

    // SPA rewrite returning 200 index.html on /api/* also cleanly engages serverless catalog
    resetCountdownClientCachesForTest();
    const spaRewriteFetch: typeof fetch = async () => htmlResponse();
    const filtered = await fetchCountdowns({ category: 'national', search: 'Nigeria' }, undefined, {
      fetchImpl: spaRewriteFetch,
    });
    assert.equal(filtered.events.length, 1);
    assert.equal(filtered.events[0].id, 'gen-nigeria-independence');

    const emptyFilter = await fetchCountdowns({ search: 'zzz_no_such_celebration_999' }, undefined, {
      fetchImpl: spaRewriteFetch,
    });
    assert.equal(emptyFilter.events.length, 0);
    assert.equal(emptyFilter.total, 0);
  });

  it('enforces public-only access and supports category, region, search, sort, and pagination', () => {
    const catalog = buildInitialGeneralEvents();
    const privateEvent = normalizeCountdownEvent({
      id: 'per_private_1',
      title: 'Private Family Dinner',
      kind: 'personal',
      privacy: 'private',
      lifecycleStatus: 'published',
      category: 'personal',
      targetUtc: '2027-07-01T18:00:00.000Z',
    })!;
    const unlistedEvent = normalizeCountdownEvent({
      id: 'per_unlisted_1',
      title: 'Unlisted Wedding Reveal',
      kind: 'personal',
      privacy: 'unlisted',
      lifecycleStatus: 'published',
      category: 'personal',
      targetUtc: '2027-07-02T18:00:00.000Z',
    })!;
    const draftPublicEvent = normalizeCountdownEvent({
      id: 'gen_draft_1',
      title: 'Unpublished Draft Event',
      kind: 'general',
      privacy: 'public',
      lifecycleStatus: 'draft',
      category: 'worldwide',
      targetUtc: '2027-07-03T18:00:00.000Z',
    })!;

    const combined = [...catalog, privateEvent, unlistedEvent, draftPublicEvent];
    const allPublic = queryCountdownEvents(combined, { pageSize: 50 });
    assert.equal(allPublic.events.some(e => e.id === 'per_private_1'), false);
    assert.equal(allPublic.events.some(e => e.id === 'per_unlisted_1'), false);
    assert.equal(allPublic.events.some(e => e.id === 'gen_draft_1'), false);
    assert.equal(allPublic.events.length, catalog.length);

    const nigeriaNational = queryCountdownEvents(combined, { category: 'national', region: 'NG' });
    assert.ok(nigeriaNational.events.some(e => e.id === 'gen-nigeria-independence'));

    const page1 = queryCountdownEvents(catalog, { sort: 'upcoming', page: 1, pageSize: 3 });
    const page2 = queryCountdownEvents(catalog, { sort: 'upcoming', page: 2, pageSize: 3 });
    assert.equal(page1.events.length, 3);
    assert.equal(page2.events.length, 3);
    assert.notEqual(page1.events[0].id, page2.events[0].id);
  });
});
