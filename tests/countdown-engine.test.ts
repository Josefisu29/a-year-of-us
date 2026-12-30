import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CountdownEvent } from '../src/types/countdown';
import {
  computeCountdownSnapshot,
  formatCountdownCompact,
  isValidIanaTimeZone,
  resolveWallClockToUtcMs,
} from '../src/lib/countdowns/countdownEngine';

function makeBaseEvent(overrides: Partial<CountdownEvent> = {}): CountdownEvent {
  return {
    id: 'test-event-1',
    slug: 'test-event-1',
    kind: 'general',
    title: 'Test Celebration',
    subtitle: 'Subtitle',
    description: 'Description',
    category: 'worldwide',
    regions: ['GLOBAL'],
    locationLabel: 'Global',
    timingMode: 'fixed-global',
    targetUtc: '2027-01-01T00:00:00.000Z',
    timeZone: 'UTC',
    recurrence: 'none',
    privacy: 'public',
    lifecycleStatus: 'published',
    featured: false,
    ownerId: 'system',
    ownerDisplayName: 'System',
    visual: {
      themeId: 'new-year',
      typography: 'editorial-serif',
      countdownStyle: 'classic-grid',
      particleStyle: 'fireworks',
      enableParallax: true,
    },
    audio: { defaultVolume: 0.45, silentByDefault: true },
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
      greetingHeadline: 'Happy Moment!',
      celebrationMessage: 'Celebrating together',
      thankYouMessage: 'Thank you',
      allowMemoryPreservation: true,
      showNextCelebrations: true,
    },
    milestones: ['7d', '1d', '1h', '10m', '1m', 'arrival', 'post-event'],
    milestoneMessages: [],
    encouragementCategory: 'celebration',
    metrics: {
      verifiedParticipants: 0,
      activeMembers: 0,
      liveViewers: 0,
      wishCount: 0,
      reactionCount: 0,
      shareCount: 0,
      impressions: 0,
      visits: 0,
      stageVisits: 0,
      completions: 0,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Living Countdown Engine', () => {
  it('validates real IANA timezones and rejects bogus ones', () => {
    assert.equal(isValidIanaTimeZone('Africa/Lagos'), true);
    assert.equal(isValidIanaTimeZone('America/New_York'), true);
    assert.equal(isValidIanaTimeZone('Europe/London'), true);
    assert.equal(isValidIanaTimeZone('UTC'), true);
    assert.equal(isValidIanaTimeZone('Mars/Olympus'), false);
    assert.equal(isValidIanaTimeZone(''), false);
  });

  it('resolves wall-clock times accurately across DST transitions without manual hour math', () => {
    // America/New_York in winter (EST = UTC-5)
    const winterMs = resolveWallClockToUtcMs(2026, 1, 15, 12, 0, 0, 'America/New_York');
    assert.equal(new Date(winterMs).toISOString(), '2026-01-15T17:00:00.000Z');

    // America/New_York in summer (EDT = UTC-4)
    const summerMs = resolveWallClockToUtcMs(2026, 7, 15, 12, 0, 0, 'America/New_York');
    assert.equal(new Date(summerMs).toISOString(), '2026-07-15T16:00:00.000Z');

    // Europe/London in BST (UTC+1) vs GMT (UTC+0)
    const londonSummer = resolveWallClockToUtcMs(2026, 6, 21, 10, 0, 0, 'Europe/London');
    assert.equal(new Date(londonSummer).toISOString(), '2026-06-21T09:00:00.000Z');

    const londonWinter = resolveWallClockToUtcMs(2026, 12, 25, 0, 0, 0, 'Europe/London');
    assert.equal(new Date(londonWinter).toISOString(), '2026-12-25T00:00:00.000Z');
  });

  it('handles local-time mode differently per viewer timezone (midnight in Lagos vs New York)', () => {
    const newYear = makeBaseEvent({
      timingMode: 'local-time',
      recurrence: 'annual',
      wallClock: { month: 1, day: 1, hour: 0, minute: 0, second: 0 },
    });
    // 2026-12-31 23:30 UTC is already 2027-01-01 00:30 in Lagos (WAT = UTC+1) -> afterglow
    // while still 5h30m before midnight in New York (EST = UTC-5) -> final-day
    const nowMs = Date.parse('2026-12-31T23:30:00.000Z');
    const lagosSnap = computeCountdownSnapshot(newYear, nowMs, 'Africa/Lagos');
    const nySnap = computeCountdownSnapshot(newYear, nowMs, 'America/New_York');

    assert.equal(lagosSnap.stage, 'afterglow');
    assert.equal(lagosSnap.runtimeStatus, 'celebrated');
    assert.equal(nySnap.stage, 'final-day');
    assert.equal(nySnap.hours, 5);
    assert.equal(nySnap.minutes, 30);
  });

  it('rolls recurring annual events forward after afterglow ends', () => {
    const christmas = makeBaseEvent({
      timingMode: 'recurring',
      recurrence: 'annual',
      timeZone: 'UTC',
      wallClock: { month: 12, day: 25, hour: 0, minute: 0, second: 0 },
      afterglow: {
        durationHours: 24,
        greetingHeadline: 'Merry Christmas',
        celebrationMessage: 'Joy',
        thankYouMessage: 'Thanks',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
    });
    // On Dec 27, 2026 (past 24h afterglow of Dec 25, 2026), it rolls to Dec 25, 2027
    const dec27 = Date.parse('2026-12-27T12:00:00.000Z');
    const snap = computeCountdownSnapshot(christmas, dec27, 'UTC');
    assert.equal(snap.occurrenceKey, '2027-12-25');
    assert.equal(snap.stage, 'distant');
    assert.ok(snap.days > 360);
  });

  it('progresses accurately through every countdown stage including multi-day live & afterglow', () => {
    const multiDay = makeBaseEvent({
      timingMode: 'multi-day',
      targetUtc: '2027-03-10T00:00:00.000Z',
      endUtc: '2027-03-12T23:59:59.000Z',
      afterglow: {
        durationHours: 12,
        greetingHeadline: 'Eid Mubarak',
        celebrationMessage: 'Celebration',
        thankYouMessage: 'Peace',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
    });
    const targetMs = Date.parse('2027-03-10T00:00:00.000Z');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 10 * 86400_000, 'UTC').stage, 'distant');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 3 * 86400_000, 'UTC').stage, 'approaching');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 12 * 3600_000, 'UTC').stage, 'final-day');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 30 * 60_000, 'UTC').stage, 'final-hour');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 5 * 60_000, 'UTC').stage, 'final-ten-minutes');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 30_000, 'UTC').stage, 'final-minute');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs - 5_000, 'UTC').stage, 'final-ten-seconds');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs + 5_000, 'UTC').stage, 'arrival');
    assert.equal(computeCountdownSnapshot(multiDay, targetMs + 6 * 3600_000, 'UTC').stage, 'live');
    assert.equal(computeCountdownSnapshot(multiDay, Date.parse('2027-03-13T02:00:00.000Z'), 'UTC').stage, 'afterglow');
    assert.equal(computeCountdownSnapshot(multiDay, Date.parse('2027-03-14T12:00:00.000Z'), 'UTC').stage, 'completed');
  });

  it('handles invalid dates gracefully without crashing or returning NaN', () => {
    const broken = makeBaseEvent({ timingMode: 'fixed-global', targetUtc: 'not-a-date' });
    const snap = computeCountdownSnapshot(broken, Date.now(), 'UTC');
    assert.equal(snap.isInvalidDate, true);
    assert.equal(formatCountdownCompact(snap), 'Schedule unavailable');
  });
});
