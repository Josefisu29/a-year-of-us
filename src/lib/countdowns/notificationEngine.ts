import type {
  CountdownEvent,
  CountdownNotificationPrefs,
  CountdownNotificationRecord,
  CountdownSnapshot,
  EncouragementCategory,
  MilestoneKey,
} from '../../types/countdown';
import { getBrowserTimeZone, getZonedParts } from './countdownEngine';

export const MILESTONE_THRESHOLDS_SEC: Record<MilestoneKey, number> = {
  '30d': 30 * 86400,
  '14d': 14 * 86400,
  '7d': 7 * 86400,
  '3d': 3 * 86400,
  '1d': 86400,
  '12h': 12 * 3600,
  '6h': 6 * 3600,
  '1h': 3600,
  '30m': 1800,
  '10m': 600,
  '1m': 60,
  arrival: 0,
  'post-event': -3600, // 1 hour after arrival
};

export const MILESTONE_LABELS: Record<MilestoneKey, string> = {
  '30d': '30 days before',
  '14d': '14 days before',
  '7d': '7 days before',
  '3d': '3 days before',
  '1d': '1 day before',
  '12h': '12 hours before',
  '6h': '6 hours before',
  '1h': '1 hour before',
  '30m': '30 minutes before',
  '10m': '10 minutes before',
  '1m': '1 minute before',
  arrival: 'At event arrival',
  'post-event': 'Post-event greeting',
};

export const CURATED_ENCOURAGEMENT_LIBRARY: Record<
  EncouragementCategory,
  { headline: string; body: string }[]
> = {
  hope: [
    {
      headline: 'A bright horizon ahead',
      body: 'Something meaningful is getting closer—leave a wish for the chapter about to begin.',
    },
    {
      headline: 'Looking forward together',
      body: 'Every countdown carries the quiet promise of renewal and shared joy.',
    },
  ],
  gratitude: [
    {
      headline: 'Pause and give thanks',
      body: 'Before the moment arrives, take a breath to appreciate the people who walked this year with you.',
    },
    {
      headline: 'Carried by kindness',
      body: 'Gratitude turns an ordinary calendar date into a treasured keepsake.',
    },
  ],
  encouragement: [
    {
      headline: 'Every step counted',
      body: 'Look how far you have come—this milestone is almost within reach.',
    },
    {
      headline: 'Steady toward the moment',
      body: 'All the quiet effort behind the scenes is about to be celebrated.',
    },
  ],
  excitement: [
    {
      headline: 'Almost time to celebrate',
      body: 'Gather your favourite people and step onto the celebration stage.',
    },
    {
      headline: 'The final stretch is here',
      body: 'Feel the anticipation rising as the countdown draws closer to zero.',
    },
  ],
  reflection: [
    {
      headline: 'Remembering what mattered',
      body: 'Take a quiet moment to note one memory you want to carry into what comes next.',
    },
    {
      headline: 'Honouring the journey',
      body: 'Every season leaves lessons and stories worth preserving.',
    },
  ],
  celebration: [
    {
      headline: 'Ready to raise a glass',
      body: 'Everything is set—join the gathering and share your warmest wish.',
    },
    {
      headline: 'A moment meant to be shared',
      body: 'Celebrations shine brightest when counted down side by side.',
    },
  ],
  love: [
    {
      headline: 'Celebrating the hearts that matter',
      body: 'A thoughtful word right now can make this occasion unforgettable.',
    },
    {
      headline: 'Close in spirit, near in time',
      body: 'Love is counted in the moments we notice and cherish together.',
    },
  ],
  friendship: [
    {
      headline: 'Better with your circle',
      body: 'Invite a friend to count down with you and leave a note on the wish wall.',
    },
    {
      headline: 'Shared laughter ahead',
      body: 'Some moments are simply sweeter when shared with people who know your story.',
    },
  ],
  'new-beginnings': [
    {
      headline: 'A fresh page is turning',
      body: 'Step into the new chapter with intention, warmth, and an open heart.',
    },
    {
      headline: 'Here is to what comes next',
      body: 'The clock is guiding us toward a clean, hopeful beginning.',
    },
  ],
};

export function createDefaultNotificationPrefs(timeZone?: string): CountdownNotificationPrefs {
  return {
    enabled: true,
    channels: {
      inApp: true,
      browserPush: false,
    },
    quietHoursEnabled: true,
    quietHoursStart: 22,
    quietHoursEnd: 7,
    frequency: 'key-only',
    personalizedMessages: true,
    timeZone: timeZone || getBrowserTimeZone(),
    eventOverrides: {},
  };
}

/**
 * Checks whether a UTC timestamp falls within a user's quiet hours in their configured IANA timezone.
 * Correctly handles overnight quiet windows (e.g. 22:00 to 07:00) and daytime windows (e.g. 13:00 to 15:00).
 */
export function isWithinQuietHours(
  nowMs: number,
  prefs: Pick<CountdownNotificationPrefs, 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd' | 'timeZone'>
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const start = Math.max(0, Math.min(23, Math.floor(prefs.quietHoursStart)));
  const end = Math.max(0, Math.min(23, Math.floor(prefs.quietHoursEnd)));
  if (start === end) return false;
  const { hour } = getZonedParts(nowMs, prefs.timeZone);
  if (start < end) {
    return hour >= start && hour < end;
  }
  // Overnight wrap (e.g. 22 -> 7)
  return hour >= start || hour < end;
}

export function getAllowedMilestonesForFrequency(
  frequency: CountdownNotificationPrefs['frequency']
): MilestoneKey[] {
  if (frequency === 'arrival-only') return ['arrival', 'post-event'];
  if (frequency === 'key-only') return ['14d', '7d', '1d', '1h', '10m', 'arrival', 'post-event'];
  return ['30d', '14d', '7d', '3d', '1d', '12h', '6h', '1h', '30m', '10m', '1m', 'arrival', 'post-event'];
}

export function buildDeliveryKey(
  eventId: string,
  milestone: MilestoneKey,
  occurrenceKey: string
): string {
  return `${eventId}:${milestone}:${occurrenceKey}`;
}

export function pickMilestoneCopy(
  event: CountdownEvent,
  milestone: MilestoneKey,
  personalized: boolean
): { headline: string; body: string } {
  const custom = event.milestoneMessages?.find(m => m.milestone === milestone);
  if (custom && custom.headline.trim()) {
    return { headline: custom.headline.trim(), body: custom.body.trim() };
  }
  if (milestone === 'arrival') {
    return {
      headline: event.afterglow?.greetingHeadline || `${event.title} has arrived!`,
      body: event.afterglow?.celebrationMessage || 'Step onto the celebration stage and share the moment.',
    };
  }
  if (milestone === 'post-event') {
    return {
      headline: `Afterglow · ${event.title}`,
      body: event.afterglow?.thankYouMessage || 'Preserve your memories and read wishes from the celebration.',
    };
  }
  const pool =
    CURATED_ENCOURAGEMENT_LIBRARY[event.encouragementCategory] ||
    CURATED_ENCOURAGEMENT_LIBRARY.celebration;
  const idx = milestone.length % pool.length;
  const curated = pool[idx];
  const label = MILESTONE_LABELS[milestone];
  if (!personalized) {
    return {
      headline: `${event.title} · ${label}`,
      body: `Countdown reminder: ${label} for ${event.title}.`,
    };
  }
  return {
    headline: `${event.title} · ${label}`,
    body: `${curated.headline}: ${curated.body}`,
  };
}

/**
 * Evaluates which countdown milestone notifications are due right now for a single event,
 * enforcing user opt-in/opt-out, frequency filters, quiet hours, and idempotent duplicate prevention.
 */
export function evaluateDueNotifications(params: {
  event: CountdownEvent;
  snapshot: CountdownSnapshot;
  prefs: CountdownNotificationPrefs;
  existingDeliveryKeys: Set<string>;
  nowMs: number;
}): CountdownNotificationRecord[] {
  const { event, snapshot, prefs, existingDeliveryKeys, nowMs } = params;
  if (!prefs.enabled || snapshot.isInvalidDate) return [];

  const override = prefs.eventOverrides[event.id];
  if (override && override.enabled === false) return [];

  const frequencyAllowed = new Set(getAllowedMilestonesForFrequency(prefs.frequency));
  const eventMilestones = override?.milestones?.length ? override.milestones : event.milestones;
  const quietNow = isWithinQuietHours(nowMs, prefs);
  const signedDeltaSec = Math.round((snapshot.targetInstantMs - nowMs) / 1000);

  const due: CountdownNotificationRecord[] = [];
  for (const milestone of eventMilestones) {
    if (!frequencyAllowed.has(milestone)) continue;
    const thresholdSec = MILESTONE_THRESHOLDS_SEC[milestone];
    // Window width so notifications fire reliably even after brief offline gaps without firing ancient past milestones
    const windowSec = milestone === '1m' ? 60 : milestone === '10m' ? 300 : milestone === 'arrival' ? 120 : 1800;
    const isDue = signedDeltaSec <= thresholdSec && signedDeltaSec >= thresholdSec - windowSec;
    if (!isDue) continue;

    const deliveryKey = buildDeliveryKey(event.id, milestone, snapshot.occurrenceKey);
    if (existingDeliveryKeys.has(deliveryKey)) continue;

    const copy = pickMilestoneCopy(event, milestone, prefs.personalizedMessages);
    // Arrival notifications bypass quiet hours only if user explicitly chose arrival; otherwise respect quiet hours
    const deferred = quietNow && milestone !== 'arrival';
    due.push({
      id: `notif-${deliveryKey}-${nowMs}`,
      deliveryKey,
      eventId: event.id,
      eventTitle: event.title,
      milestone,
      headline: copy.headline,
      body: copy.body,
      category: event.encouragementCategory,
      channel: prefs.channels.browserPush ? 'browser-push' : 'in-app',
      status: deferred ? 'deferred-quiet-hours' : 'delivered',
      attempts: deferred ? 0 : 1,
      read: false,
      createdAt: new Date(nowMs).toISOString(),
    });
  }
  return due;
}

/**
 * Retries failed or quiet-hours-deferred notifications once outside quiet hours,
 * capping retries at `maxAttempts` to prevent unbounded retry loops.
 */
export function retryPendingNotifications(params: {
  records: CountdownNotificationRecord[];
  prefs: CountdownNotificationPrefs;
  nowMs: number;
  deliver: (record: CountdownNotificationRecord) => boolean;
  maxAttempts?: number;
}): CountdownNotificationRecord[] {
  const { records, prefs, nowMs, deliver, maxAttempts = 3 } = params;
  const quietNow = isWithinQuietHours(nowMs, prefs);
  return records.map(rec => {
    if (rec.status === 'delivered') return rec;
    if (rec.attempts >= maxAttempts) return rec;
    if (rec.status === 'deferred-quiet-hours' && quietNow) return rec;
    const ok = deliver(rec);
    return {
      ...rec,
      attempts: rec.attempts + 1,
      status: ok ? 'delivered' : 'failed',
    };
  });
}
