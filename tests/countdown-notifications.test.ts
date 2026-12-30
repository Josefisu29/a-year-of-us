import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CountdownEvent } from '../src/types/countdown';
import { computeCountdownSnapshot } from '../src/lib/countdowns/countdownEngine';
import {
  createDefaultNotificationPrefs,
  evaluateDueNotifications,
  isWithinQuietHours,
  retryPendingNotifications,
} from '../src/lib/countdowns/notificationEngine';

function makeEvent(): CountdownEvent {
  return {
    id: 'notif-ev-1',
    slug: 'notif-ev-1',
    kind: 'general',
    title: 'New Year Celebration',
    subtitle: 'Midnight together',
    description: 'Worldwide new year',
    category: 'worldwide',
    regions: ['GLOBAL'],
    locationLabel: 'UTC',
    timingMode: 'fixed-global',
    targetUtc: '2027-01-01T00:00:00.000Z',
    timeZone: 'UTC',
    recurrence: 'none',
    privacy: 'public',
    lifecycleStatus: 'published',
    featured: true,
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
      greetingHeadline: 'Happy 2027!',
      celebrationMessage: 'A new year begins',
      thankYouMessage: 'Thank you',
      allowMemoryPreservation: true,
      showNextCelebrations: true,
    },
    milestones: ['7d', '1d', '1h', '10m', '1m', 'arrival', 'post-event'],
    milestoneMessages: [],
    encouragementCategory: 'hope',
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
  };
}

describe('Countdown Moments Smart Notification Engine', () => {
  it('enforces overnight quiet hours accurately in user IANA timezone', () => {
    const prefs = {
      ...createDefaultNotificationPrefs('UTC'),
      quietHoursEnabled: true,
      quietHoursStart: 22,
      quietHoursEnd: 7,
      timeZone: 'UTC',
    };
    assert.equal(isWithinQuietHours(Date.parse('2026-12-31T23:00:00.000Z'), prefs), true);
    assert.equal(isWithinQuietHours(Date.parse('2027-01-01T03:00:00.000Z'), prefs), true);
    assert.equal(isWithinQuietHours(Date.parse('2026-12-31T14:00:00.000Z'), prefs), false);
  });

  it('prevents duplicate delivery via idempotent delivery keys and respects opt-out', () => {
    const event = makeEvent();
    const prefs = { ...createDefaultNotificationPrefs('UTC'), quietHoursEnabled: false };
    const oneHourBefore = Date.parse('2026-12-31T23:00:00.000Z');
    const snap = computeCountdownSnapshot(event, oneHourBefore, 'UTC');

    const keys = new Set<string>();
    const first = evaluateDueNotifications({
      event,
      snapshot: snap,
      prefs,
      existingDeliveryKeys: keys,
      nowMs: oneHourBefore,
    });
    assert.equal(first.length, 1);
    assert.equal(first[0].milestone, '1h');
    assert.equal(first[0].status, 'delivered');

    // Second evaluation with the recorded delivery key produces zero duplicates
    keys.add(first[0].deliveryKey);
    const second = evaluateDueNotifications({
      event,
      snapshot: snap,
      prefs,
      existingDeliveryKeys: keys,
      nowMs: oneHourBefore + 10_000,
    });
    assert.equal(second.length, 0);

    // Per-event opt-out suppresses delivery
    const optedOut = evaluateDueNotifications({
      event,
      snapshot: snap,
      prefs: { ...prefs, eventOverrides: { [event.id]: { enabled: false } } },
      existingDeliveryKeys: new Set(),
      nowMs: oneHourBefore,
    });
    assert.equal(optedOut.length, 0);
  });

  it('defers non-arrival reminders during quiet hours and retries cleanly after quiet hours with a retry cap', () => {
    const event = makeEvent();
    const prefs = {
      ...createDefaultNotificationPrefs('UTC'),
      quietHoursEnabled: true,
      quietHoursStart: 22,
      quietHoursEnd: 7,
      timeZone: 'UTC',
    };
    const oneHourBefore = Date.parse('2026-12-31T23:00:00.000Z'); // 23:00 UTC -> quiet hours
    const snap = computeCountdownSnapshot(event, oneHourBefore, 'UTC');

    const deferred = evaluateDueNotifications({
      event,
      snapshot: snap,
      prefs,
      existingDeliveryKeys: new Set(),
      nowMs: oneHourBefore,
    });
    assert.equal(deferred.length, 1);
    assert.equal(deferred[0].status, 'deferred-quiet-hours');

    // Still inside quiet hours -> stays deferred
    const stillDeferred = retryPendingNotifications({
      records: deferred,
      prefs,
      nowMs: Date.parse('2027-01-01T02:00:00.000Z'),
      deliver: () => true,
    });
    assert.equal(stillDeferred[0].status, 'deferred-quiet-hours');

    // Outside quiet hours -> delivered
    const delivered = retryPendingNotifications({
      records: stillDeferred,
      prefs,
      nowMs: Date.parse('2027-01-01T09:00:00.000Z'),
      deliver: () => true,
    });
    assert.equal(delivered[0].status, 'delivered');
    assert.equal(delivered[0].attempts, 1);

    // Retry cap stops retrying after maxAttempts
    let failCount = 0;
    let failing = [
      { ...deferred[0], status: 'failed' as const, attempts: 2 },
    ];
    failing = retryPendingNotifications({
      records: failing,
      prefs,
      nowMs: Date.parse('2027-01-01T09:00:00.000Z'),
      deliver: () => {
        failCount += 1;
        return false;
      },
      maxAttempts: 3,
    });
    assert.equal(failCount, 1);
    assert.equal(failing[0].attempts, 3);
    const capped = retryPendingNotifications({
      records: failing,
      prefs,
      nowMs: Date.parse('2027-01-01T10:00:00.000Z'),
      deliver: () => {
        failCount += 1;
        return true;
      },
      maxAttempts: 3,
    });
    assert.equal(failCount, 1);
    assert.equal(capped[0].status, 'failed');
  });
});
