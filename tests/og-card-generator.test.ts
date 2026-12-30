import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCountdownShareUrl,
  buildOpenGraphMetaData,
  escapeHtmlAttr,
  slugifyOgFilename,
} from '../src/lib/countdowns/ogCardGenerator';
import { computeCountdownSnapshot } from '../src/lib/countdowns/countdownEngine';
import type { CountdownEvent } from '../src/types/countdown';

function makeEvent(overrides: Partial<CountdownEvent> = {}): CountdownEvent {
  return {
    id: 'evt-new-year',
    slug: 'new-year-2027',
    kind: 'general',
    title: 'New Year "2027" <Global>',
    subtitle: 'Counting down to midnight together',
    description: 'Worldwide arrival celebration.',
    category: 'worldwide',
    regions: ['GLOBAL'],
    locationLabel: 'Worldwide',
    timingMode: 'fixed-global',
    targetUtc: '2027-01-01T00:00:00.000Z',
    timeZone: 'UTC',
    recurrence: 'annual',
    privacy: 'public',
    lifecycleStatus: 'published',
    featured: true,
    ownerId: 'system',
    ownerDisplayName: 'A Year of Us',
    visual: {
      themeId: 'new-year',
      typography: 'editorial-serif',
      countdownStyle: 'classic-grid',
      particleStyle: 'fireworks',
      enableParallax: false,
    },
    audio: {
      defaultVolume: 0.45,
      silentByDefault: true,
    },
    participation: {
      allowJoin: true,
      allowWishes: true,
      wishModerationMode: 'auto-filter',
      allowReactions: true,
      allowCountryRepresentation: true,
      showParticipantList: true,
    },
    afterglow: {
      durationHours: 24,
      greetingHeadline: 'Happy New Year!',
      celebrationMessage: 'Welcome to a bright new chapter.',
      thankYouMessage: 'Thank you for counting down together.',
      allowMemoryPreservation: true,
      showNextCelebrations: true,
    },
    milestones: ['7d', '1d', '1h', 'arrival'],
    milestoneMessages: [],
    encouragementCategory: 'new-beginnings',
    metrics: {
      verifiedParticipants: 42,
      activeMembers: 42,
      liveViewers: 5,
      wishCount: 12,
      reactionCount: 28,
      shareCount: 3,
      impressions: 100,
      visits: 50,
      stageVisits: 25,
      completions: 0,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('buildCountdownShareUrl normalizes origin and encodes event ID', () => {
  const url = buildCountdownShareUrl('evt/special 1', 'https://example.com/', '/');
  assert.equal(url, 'https://example.com/#countdown=evt%2Fspecial%201');
});

test('slugifyOgFilename produces clean safe PNG filename', () => {
  assert.equal(slugifyOgFilename('New Year 2027!!', 'evt-1'), 'new-year-2027-og-card.png');
  assert.equal(slugifyOgFilename('!!!', 'evt-1'), 'evt-1-og-card.png');
});

test('escapeHtmlAttr escapes quotes and angle brackets', () => {
  assert.equal(escapeHtmlAttr('A "B" <C> & \'D\''), 'A &quot;B&quot; &lt;C&gt; &amp; &#39;D&#39;');
});

test('buildOpenGraphMetaData emits escaped OG and Twitter tags for public events', () => {
  const ev = makeEvent();
  const snap = computeCountdownSnapshot(ev, Date.parse('2026-12-31T20:00:00.000Z'), 'UTC');
  const shareUrl = buildCountdownShareUrl(ev.id, 'https://ayearofus.app', '/');
  const og = buildOpenGraphMetaData(ev, snap, shareUrl);

  assert.equal(og.privacyMasked, false);
  assert.equal(og.imageWidth, 1200);
  assert.equal(og.imageHeight, 630);
  assert.match(og.htmlMetaTags, /property="og:title" content="New Year &quot;2027&quot; &lt;Global&gt; · A Year of Us"/);
  assert.match(og.htmlMetaTags, /name="twitter:card" content="summary_large_image"/);
  assert.match(og.htmlMetaTags, /property="og:url" content="https:\/\/ayearofus\.app\/#countdown=evt-new-year"/);
});

test('buildOpenGraphMetaData masks private countdown titles and descriptions', () => {
  const ev = makeEvent({
    id: 'priv-1',
    title: 'Secret Proposal at Sunset',
    subtitle: 'Top secret ring reveal',
    privacy: 'private',
  });
  const snap = computeCountdownSnapshot(ev, Date.parse('2026-12-31T20:00:00.000Z'), 'UTC');
  const og = buildOpenGraphMetaData(ev, snap, 'https://ayearofus.app/#countdown=priv-1');

  assert.equal(og.privacyMasked, true);
  assert.equal(og.htmlMetaTags.includes('Secret Proposal'), false);
  assert.equal(og.htmlMetaTags.includes('Top secret ring reveal'), false);
  assert.match(og.title, /Private Celebration Invitation/);
});
