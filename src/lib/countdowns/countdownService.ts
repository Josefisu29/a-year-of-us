import type {
  CountdownEvent,
  CountdownRuntimeStatus,
  CountdownSnapshot,
  CountdownStage,
  CountdownTimingMode,
  ScheduledNotificationMilestone,
} from '../../types/countdown';
import {
  COMMON_TIMEZONES,
  GLOBAL_WAVE_ZONES,
  getBrowserTimeZone,
  getRegionDefaultTimeZone,
  getTimeZoneOffsetSummary,
  getZonedWallClock,
  isValidIanaTimeZone,
  REGION_DEFAULT_TIMEZONE,
  REGION_OPTIONS,
} from './timezoneService';

export interface GlobalWaveZoneStatus {
  id: string;
  city: string;
  regionCode: string;
  state: 'celebrating' | 'arriving-next' | 'upcoming';
  remainingMs: number;
  targetInstantMs: number;
  localTimeFormatted: string;
}

export interface GlobalCelebrationWaveSummary {
  isLocalWave: boolean;
  totalZones: number;
  celebratingCount: number;
  progressPercent: number;
  firstZoneCity: string;
  nextZone: GlobalWaveZoneStatus | null;
  zones: GlobalWaveZoneStatus[];
}

import {
  resolveEventSchedule,
  normalizeCanonicalMode,
  type CanonicalCountdownMode,
  type ResolvedEventSchedule,
} from './eventTimeResolver';
import {
  determineStageAndRemaining,
  hasCelebrationCompleted,
  markCelebrationTriggered,
} from './countdownCompletionManager';
import {
  getParticipantTimezonePreference,
  setParticipantPreferredTimeZone,
  resetToDeviceTimeZone,
  subscribeParticipantTimeZone,
  useParticipantTimeZone,
} from './participantTimezoneManager';
import {
  getAuthoritativeNowMs,
  getServerClockOffsetMs,
  subscribeAuthoritativeTick,
  syncServerClock,
} from './clockSynchronizationService';

export {
  COMMON_TIMEZONES,
  GLOBAL_WAVE_ZONES,
  REGION_DEFAULT_TIMEZONE,
  REGION_OPTIONS,
  getBrowserTimeZone,
  getRegionDefaultTimeZone,
  getTimeZoneOffsetSummary,
  getZonedWallClock,
  isValidIanaTimeZone,
  resolveEventSchedule,
  normalizeCanonicalMode,
  hasCelebrationCompleted,
  markCelebrationTriggered,
  getParticipantTimezonePreference,
  setParticipantPreferredTimeZone,
  resetToDeviceTimeZone,
  subscribeParticipantTimeZone,
  useParticipantTimeZone,
  getAuthoritativeNowMs,
  getServerClockOffsetMs,
  subscribeAuthoritativeTick,
  syncServerClock,
};

export type { CanonicalCountdownMode, ResolvedEventSchedule };


/**
 * Computes a comprehensive, authoritative snapshot of an event at a specific UTC instant.
 * Perfectly separates calendar definition, event timezone, arrival UTC, and display timezone.
 */
export function computeCountdownSnapshot(
  event: CountdownEvent,
  authoritativeNowMs: number,
  participantTimeZone?: string,
  displayTimeZoneOverride?: string
): CountdownSnapshot {
  const schedule = resolveEventSchedule(
    event,
    authoritativeNowMs,
    participantTimeZone,
    displayTimeZoneOverride
  );

  if (schedule.isInvalidDate) {
    return {
      eventId: event.id,
      isInvalidDate: true,
      stage: 'completed',
      runtimeStatus: event.lifecycleStatus === 'archived' ? 'archived' : 'celebrated',
      effectiveTimeZone: schedule.displayTimeZone,
      anchorTimeZone: schedule.anchorTimeZone,
      targetInstantMs: Number.NaN,
      endInstantMs: Number.NaN,
      afterglowEndsMs: Number.NaN,
      nowMs: authoritativeNowMs,
      remainingMs: 0,
      totalSecondsRemaining: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      progressPercent: 100,
      occurrenceKey: 'invalid',
      targetDateFormatted: 'Date unavailable',
      targetTimeFormatted: '',
    };
  }

  const stageRes = determineStageAndRemaining({
    targetInstantMs: schedule.targetInstantMs,
    endInstantMs: schedule.endInstantMs,
    afterglowEndsMs: schedule.afterglowEndsMs,
    authoritativeNowMs,
    isMultiDay: schedule.canonicalMode === 'multi-day',
  });

  const runtimeStatus: CountdownRuntimeStatus =
    event.lifecycleStatus === 'archived' ? 'archived' : stageRes.runtimeStatus;

  // Gentle progress bar relative to event creation or 365-day anchor
  const createdMs = Date.parse(event.createdAt);
  const anchorStartMs =
    Number.isFinite(createdMs) && createdMs < schedule.targetInstantMs
      ? Math.max(createdMs, schedule.targetInstantMs - 365 * 86400 * 1000)
      : schedule.targetInstantMs - 365 * 86400 * 1000;
  const totalSpan = Math.max(1000, schedule.targetInstantMs - anchorStartMs);
  const progressPercent =
    stageRes.remainingMs === 0
      ? 100
      : Math.max(0, Math.min(99.9, ((authoritativeNowMs - anchorStartMs) / totalSpan) * 100));

  return {
    eventId: event.id,
    isInvalidDate: false,
    stage: stageRes.stage,
    runtimeStatus,
    effectiveTimeZone: schedule.displayTimeZone,
    anchorTimeZone: schedule.anchorTimeZone,
    targetInstantMs: schedule.targetInstantMs,
    endInstantMs: schedule.endInstantMs,
    afterglowEndsMs: schedule.afterglowEndsMs,
    nowMs: authoritativeNowMs,
    remainingMs: stageRes.remainingMs,
    totalSecondsRemaining: stageRes.totalSecondsRemaining,
    days: stageRes.days,
    hours: stageRes.hours,
    minutes: stageRes.minutes,
    seconds: stageRes.seconds,
    progressPercent,
    occurrenceKey: schedule.occurrenceKey,
    targetDateFormatted: schedule.targetDateFormatted,
    targetTimeFormatted: schedule.targetTimeFormatted,
  };
}

export function formatCountdownCompact(snap: CountdownSnapshot): string {
  if (snap.isInvalidDate) return 'Schedule unavailable';
  if (snap.stage === 'arrival') return 'Happening now';
  if (snap.stage === 'live') return 'Live celebration';
  if (snap.stage === 'afterglow') return 'Celebrating · Afterglow';
  if (snap.stage === 'completed') return 'Celebrated';
  if (snap.days > 0) {
    return `${snap.days}d ${String(snap.hours).padStart(2, '0')}h ${String(snap.minutes).padStart(2, '0')}m`;
  }
  if (snap.hours > 0) {
    return `${snap.hours}h ${String(snap.minutes).padStart(2, '0')}m ${String(snap.seconds).padStart(2, '0')}s`;
  }
  return `${snap.minutes}m ${String(snap.seconds).padStart(2, '0')}s`;
}

export function getStageLabel(stage: CountdownStage): string {
  switch (stage) {
    case 'distant':
      return 'On the horizon';
    case 'approaching':
      return 'Approaching soon';
    case 'final-day':
      return 'Final 24 hours';
    case 'final-hour':
      return 'Final hour';
    case 'final-ten-minutes':
      return 'Final ten minutes';
    case 'final-minute':
      return 'Final minute';
    case 'final-ten-seconds':
      return 'Final countdown';
    case 'arrival':
      return 'Grand Reveal';
    case 'live':
      return 'Live Celebration';
    case 'afterglow':
      return 'Afterglow';
    case 'completed':
      return 'Celebrated';
  }
}

export function resolveTimingModeLabel(timingMode: CountdownTimingMode): string {
  switch (timingMode) {
    case 'local-time':
      return 'Your local midnight';
    case 'fixed-global':
      return 'Shared global moment';
    case 'selected-location':
      return 'Event location time';
    case 'multi-day':
      return 'Multi-day celebration';
    case 'recurring':
      return 'Annual celebration';
  }
}

export interface ParticipantArrivalComputation {
  effectiveTimeZone: string;
  targetInstantMs: number;
  endInstantMs: number;
  afterglowEndsMs: number;
  occurrenceKey: string;
  arrivalUtc: string;
  isInvalidDate: boolean;
  isLocalMidnightMode: boolean;
}

/**
 * Authoritatively computes a participant's exact UTC arrival instant for an event.
 * Used identically on client and server to guarantee absolute arrival instant agreement.
 */
export function computeParticipantArrivalUtcMs(
  event: CountdownEvent,
  participantTimeZone: string | undefined,
  referenceNowMs: number
): ParticipantArrivalComputation {
  const safeTz = isValidIanaTimeZone(participantTimeZone)
    ? participantTimeZone!
    : isValidIanaTimeZone(event.timeZone)
      ? event.timeZone
      : 'UTC';

  const schedule = resolveEventSchedule(event, referenceNowMs, safeTz, safeTz);

  return {
    effectiveTimeZone: schedule.displayTimeZone,
    targetInstantMs: schedule.targetInstantMs,
    endInstantMs: schedule.endInstantMs,
    afterglowEndsMs: schedule.afterglowEndsMs,
    occurrenceKey: schedule.occurrenceKey,
    arrivalUtc: Number.isFinite(schedule.targetInstantMs)
      ? new Date(schedule.targetInstantMs).toISOString()
      : '',
    isInvalidDate: schedule.isInvalidDate,
    isLocalMidnightMode: normalizeCanonicalMode(event.timingMode) === 'local-time',
  };
}

export const SCHEDULED_MILESTONE_OFFSETS_MS: Record<
  Exclude<ScheduledNotificationMilestone, 'confirmation'>,
  number
> = {
  '1d': 24 * 60 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '10m': 10 * 60 * 1000,
  '1m': 60 * 1000,
  arrival: 0,
};

export interface ReminderScheduleEntry {
  milestone: Exclude<ScheduledNotificationMilestone, 'confirmation'>;
  scheduledForMs: number;
  scheduledForUtc: string;
}

export function computeReminderScheduleTimestamps(
  targetInstantMs: number,
  joinedAtMs: number
): ReminderScheduleEntry[] {
  if (!Number.isFinite(targetInstantMs)) return [];
  const order: Array<Exclude<ScheduledNotificationMilestone, 'confirmation'>> = [
    '1d',
    '1h',
    '10m',
    '1m',
    'arrival',
  ];
  const entries: ReminderScheduleEntry[] = [];
  for (const milestone of order) {
    const scheduledForMs = targetInstantMs - SCHEDULED_MILESTONE_OFFSETS_MS[milestone];
    if (milestone !== 'arrival' && scheduledForMs < joinedAtMs) {
      continue;
    }
    entries.push({
      milestone,
      scheduledForMs,
      scheduledForUtc: new Date(scheduledForMs).toISOString(),
    });
  }
  return entries;
}

export function isWithinQuietHours(
  nowMs: number,
  timeZone: string,
  startHour: number,
  endHour: number
): boolean {
  const zoned = getZonedWallClock(nowMs, timeZone);
  const hour = zoned.hour;
  const s = ((Math.floor(startHour) % 24) + 24) % 24;
  const e = ((Math.floor(endHour) % 24) + 24) % 24;
  if (s === e) return false;
  if (s < e) return hour >= s && hour < e;
  return hour >= s || hour < e;
}

/**
 * Computes real timezone-by-timezone Global Celebration Wave progress across the 20 worldwide hubs.
 */
export function computeGlobalCelebrationWave(
  event: CountdownEvent,
  authoritativeNowMs: number
): GlobalCelebrationWaveSummary {
  const isLocalWave = normalizeCanonicalMode(event.timingMode) === 'local-time';

  const zones: GlobalWaveZoneStatus[] = GLOBAL_WAVE_ZONES.map(zone => {
    let targetMs: number;
    if (isLocalWave) {
      const schedule = resolveEventSchedule(event, authoritativeNowMs, zone.id, zone.id);
      targetMs = schedule.targetInstantMs;
    } else {
      const schedule = resolveEventSchedule(event, authoritativeNowMs, 'UTC', zone.id);
      targetMs = schedule.targetInstantMs;
    }

    const remainingMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - authoritativeNowMs) : 0;
    let localTimeFormatted = '';
    if (Number.isFinite(targetMs)) {
      try {
        const zoned = getZonedWallClock(targetMs, zone.id);
        const monthName = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
          zoned.month - 1
        ];
        const h12 = zoned.hour % 12 || 12;
        const ampm = zoned.hour >= 12 ? 'PM' : 'AM';
        localTimeFormatted = `${monthName} ${zoned.day}, ${h12}:${String(zoned.minute).padStart(2, '0')} ${ampm}`;
      } catch {
        localTimeFormatted = '';
      }
    }

    return {
      id: zone.id,
      city: zone.city,
      regionCode: zone.regionCode,
      state: remainingMs === 0 ? 'celebrating' : 'upcoming',
      remainingMs,
      targetInstantMs: targetMs,
      localTimeFormatted,
    };
  });

  let nextZone: GlobalWaveZoneStatus | null = null;
  for (const z of zones) {
    if (z.state === 'upcoming') {
      if (!nextZone || z.remainingMs < nextZone.remainingMs) {
        nextZone = z;
      }
    }
  }
  if (nextZone) {
    nextZone.state = 'arriving-next';
  }

  const celebratingCount = zones.filter(z => z.state === 'celebrating').length;
  const progressPercent = Math.round((celebratingCount / zones.length) * 100);

  return {
    isLocalWave,
    totalZones: zones.length,
    celebratingCount,
    progressPercent,
    firstZoneCity: GLOBAL_WAVE_ZONES[0].city,
    nextZone,
    zones,
  };
}
