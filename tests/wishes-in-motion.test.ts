import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateReadingDurationSec,
  splitMessageIntoSections,
  buildOfficialEditorialSlides,
  orderWishesQueue,
  formatSlideStyleLabel,
  MIN_SLIDE_DURATION_SEC,
  MAX_SLIDE_DURATION_SEC,
  DEFAULT_SLIDE_DURATION_SEC,
} from '../src/lib/countdowns/wishesScheduler.ts';
import type { MotionWishSlide, WishTemplateStyle } from '../src/types/wishesInMotion.ts';

test('slide timing clamps strictly between 5 and 10 seconds', () => {
  assert.equal(MIN_SLIDE_DURATION_SEC, 5);
  assert.equal(MAX_SLIDE_DURATION_SEC, 10);
  assert.equal(DEFAULT_SLIDE_DURATION_SEC, 7);

  // Empty or very short text => clamped to minSec (5s)
  assert.equal(estimateReadingDurationSec(''), 5);
  assert.equal(estimateReadingDurationSec('Happy New Year!'), 5);

  // Moderate text (~10 words) => ~6-7s
  const mediumText = 'Wishing you peace, laughter, and bright beginnings in this beautiful New Year.';
  const medDuration = estimateReadingDurationSec(mediumText);
  assert.ok(medDuration >= 5 && medDuration <= 10, `Expected 5-10s, got ${medDuration}`);

  // Very long text (~50 words) => clamped strictly to maxSec (10s)
  const longText =
    'As the clock turns to 2027, I look back on every quiet moment, every shared laugh, and every hurdle we overcame together. May this upcoming year bring you gentle mornings, courage to chase your dreams, and memories that stay warm in your heart for many years to come!';
  assert.equal(estimateReadingDurationSec(longText), 10);
});

test('splits long messages into readable sections preserving sentences', () => {
  const shortMessage = 'Short and sweet greeting for 2027!';
  assert.deepEqual(splitMessageIntoSections(shortMessage, 200), [shortMessage]);

  const paragraphMessage = 'First paragraph of celebration thoughts.\n\nSecond paragraph of hopes and blessings.';
  const sections = splitMessageIntoSections(paragraphMessage, 100);
  assert.equal(sections.length, 2);
  assert.equal(sections[0], 'First paragraph of celebration thoughts.');
  assert.equal(sections[1], 'Second paragraph of hopes and blessings.');

  const longContinuous =
    'May 2027 bring you the utmost joy and peace. Every journey begins with a quiet step forward. The stars tonight shine on everyone who carried hope across the difficult seasons. We celebrate you and everyone you love.';
  const continuousSections = splitMessageIntoSections(longContinuous, 120);
  assert.ok(continuousSections.length >= 2);
  for (const sec of continuousSections) {
    assert.ok(sec.length <= 140, `Section too long: ${sec.length}`);
  }
});

test('official editorial slides generate intro and outro for 2027', () => {
  const { intro, outro } = buildOfficialEditorialSlides('test-event', 'New Year 2027', 2027);

  assert.equal(intro.source, 'official');
  assert.equal(intro.isOfficial, true);
  assert.equal(intro.templateStyle, 'golden-wish');
  assert.ok(intro.message.includes('2027') || intro.title?.includes('2027'));

  assert.equal(outro.source, 'official');
  assert.equal(outro.isOfficial, true);
  assert.equal(outro.isClosingSlide, true);
  assert.equal(outro.templateStyle, 'star-message');
  assert.ok(outro.message.includes('2027') || outro.title?.includes('2027'));
});

test('orders wishes according to strict 5-stage cinematic sequence', () => {
  const { intro, outro } = buildOfficialEditorialSlides('ev-1', 'NYE 2027', 2027);

  const slideCommunity: MotionWishSlide = {
    id: 'w-comm',
    eventId: 'ev-1',
    source: 'community',
    templateStyle: 'celebration-message',
    visibility: 'public-community',
    authorId: 'user-comm',
    authorName: 'Alex',
    message: 'Cheers to 2027 from Paris!',
    moderationStatus: 'approved',
    createdAt: '2026-12-31T23:50:00Z',
  };

  const slidePersonalClose: MotionWishSlide = {
    id: 'w-close',
    eventId: 'ev-1',
    source: 'personal',
    templateStyle: 'love-letter',
    visibility: 'private',
    authorId: 'user-partner',
    authorName: 'Sam',
    recipientId: 'me',
    recipientName: 'Taylor',
    relationship: 'Partner',
    message: 'Happy New Year my love, forever grateful for you.',
    moderationStatus: 'approved',
    createdAt: '2026-12-31T23:55:00Z',
  };

  const slidePersonalOther: MotionWishSlide = {
    id: 'w-friend',
    eventId: 'ev-1',
    source: 'personal',
    templateStyle: 'modern-glass',
    visibility: 'public-community',
    authorId: 'user-friend',
    authorName: 'Jordan',
    recipientId: 'me',
    relationship: 'Friend',
    message: 'Best wishes for the new year, Taylor!',
    moderationStatus: 'approved',
    createdAt: '2026-12-31T23:52:00Z',
  };

  const queue = orderWishesQueue({
    wishes: [slideCommunity, slidePersonalClose, slidePersonalOther],
    participantId: 'me',
    officialIntro: intro,
    officialOutro: outro,
    includeCommunity: true,
    filter: 'all',
  });

  // 1. Stage 1: Official Intro
  assert.equal(queue[0].id, intro.id);
  // 2. Stage 2: Personal Close
  assert.equal(queue[1].id, slidePersonalClose.id);
  // 3. Stage 3: Personal Other
  assert.equal(queue[2].id, slidePersonalOther.id);
  // 4. Stage 4: Community
  assert.equal(queue[3].id, slideCommunity.id);
  // 5. Stage 5: Official Outro
  assert.equal(queue[4].id, outro.id);
});

test('enforces strict recipient isolation for private wishes', () => {
  const privateForAlice: MotionWishSlide = {
    id: 'w-private-alice',
    eventId: 'ev-1',
    source: 'personal',
    templateStyle: 'love-letter',
    visibility: 'private',
    authorId: 'bob',
    authorName: 'Bob',
    recipientId: 'alice',
    message: 'A private secret greeting for Alice only.',
    moderationStatus: 'approved',
    createdAt: '2026-12-31T23:58:00Z',
  };

  const publicCommunity: MotionWishSlide = {
    id: 'w-public',
    eventId: 'ev-1',
    source: 'community',
    templateStyle: 'golden-wish',
    visibility: 'public-community',
    authorId: 'charlie',
    authorName: 'Charlie',
    message: 'Public cheer for all!',
    moderationStatus: 'approved',
    createdAt: '2026-12-31T23:59:00Z',
  };

  // When participant is Alice: private wish is included
  const queueForAlice = orderWishesQueue({
    wishes: [privateForAlice, publicCommunity],
    participantId: 'alice',
  });
  assert.ok(queueForAlice.some(s => s.id === 'w-private-alice'));

  // When participant is Eve (stranger): private wish is strictly OMITTED
  const queueForEve = orderWishesQueue({
    wishes: [privateForAlice, publicCommunity],
    participantId: 'eve',
  });
  assert.ok(!queueForEve.some(s => s.id === 'w-private-alice'));
  assert.ok(queueForEve.some(s => s.id === 'w-public'));

  // When participant is anonymous/guest without recipientId: private wish is strictly OMITTED
  const queueForGuest = orderWishesQueue({
    wishes: [privateForAlice, publicCommunity],
    participantId: undefined,
  });
  assert.ok(!queueForGuest.some(s => s.id === 'w-private-alice'));
});

test('all 8 template styles are formatted with distinct friendly labels', () => {
  const styles: WishTemplateStyle[] = [
    'golden-wish',
    'love-letter',
    'star-message',
    'modern-glass',
    'memory-message',
    'celebration-message',
    'anonymous-wish',
    'voice-greeting',
  ];

  const labels = new Set(styles.map(s => formatSlideStyleLabel(s)));
  assert.equal(labels.size, 8, 'Expected 8 distinct style labels');
  assert.equal(formatSlideStyleLabel('golden-wish'), 'Golden Wish');
  assert.equal(formatSlideStyleLabel('love-letter'), 'Love Letter');
  assert.equal(formatSlideStyleLabel('star-message'), 'Star Message');
  assert.equal(formatSlideStyleLabel('modern-glass'), 'Modern Glass');
  assert.equal(formatSlideStyleLabel('memory-message'), 'Memory Keepsake');
  assert.equal(formatSlideStyleLabel('celebration-message'), 'Celebration Glow');
  assert.equal(formatSlideStyleLabel('anonymous-wish'), 'Anonymous Wish');
  assert.equal(formatSlideStyleLabel('voice-greeting'), 'Voice Greeting');
});
