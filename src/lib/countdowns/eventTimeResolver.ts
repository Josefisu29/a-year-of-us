import type {
  CountdownEvent,
  CountdownTimingMode,
} from '../../types/countdown';
import {
  convertWallClockToUtcMs,
  getBrowserTimeZone,
  getZonedWallClock,
  isValidIanaTimeZone,
} from './timezoneService';
import { DateTime } from 'luxon';

export type CanonicalCountdownMode =
  | 'local-time'
  | 'fixed-timezone'
  | 'global-instant'
  | 'multi-day'
  | 'recurring'
  | 'duration';

export interface ResolvedEventSchedule {
  eventId: string;
  timingMode: CountdownTimingMode;
  canonicalMode: CanonicalCountdownMode;
  /** The authoritative IANA timezone where the target instant was determined */
  anchorTimeZone: string;
  /** The participant's display IANA timezone used to format dates and times */
  displayTimeZone: string;
  /** Exact authoritative UTC epoch (ms) when countdown reaches zero */
  targetInstantMs: number;
  /** Optional end instant for multi-day events */
  endInstantMs: number;
  /** Instant when afterglow window concludes */
  afterglowEndsMs: number;
  /** Formatted date in display timezone (e.g. 'Fri, January 1, 2027') */
  targetDateFormatted: string;
  /** Formatted time in display timezone (e.g. '12:00 AM UTC' or '01:00 AM WAT') */
  targetTimeFormatted: string;
  /** Occurrence key for idempotency and notification deduplication */
  occurrenceKey: string;
  isInvalidDate: boolean;
  isCompleted: boolean;
}

/**
 * Normalizes legacy timingMode strings into canonical modes:
 * - 'local-time' -> 'local-time' (Mode A)
 * - 'selected-location' | 'fixed-timezone' -> 'fixed-timezone' (Mode B)
 * - 'fixed-global' | 'global-instant' -> 'global-instant' (Mode C)
 * - 'multi-day' -> 'multi-day'
 * - 'recurring' -> 'recurring'
 */
export function normalizeCanonicalMode(mode: CountdownTimingMode | string): CanonicalCountdownMode {
  if (mode === 'local-time') return 'local-time';
  if (mode === 'selected-location' || mode === 'fixed-timezone') return 'fixed-timezone';
  if (mode === 'fixed-global' || mode === 'global-instant') return 'global-instant';
  if (mode === 'multi-day') return 'multi-day';
  if (mode === 'recurring') return 'recurring';
  return 'fixed-timezone';
}

/**
 * Authoritatively resolves an event's UTC arrival instant, display timezone,
 * and afterglow window based on the 3 fundamental countdown modes.
 *
 * Mode A (Local Time): target instant depends on the participant's IANA timezone.
 * Mode B (Fixed Timezone): target instant is anchored to the event's location timezone.
 * Mode C (Global Instant): target instant is an invariant UTC epoch for all participants.
 */
export function resolveEventSchedule(
  event: CountdownEvent,
  authoritativeNowMs: number,
  participantTimeZone?: string,
  displayTimeZoneOverride?: string
): ResolvedEventSchedule {
  const canonicalMode = normalizeCanonicalMode(event.timingMode);
  const safeParticipantTz = isValidIanaTimeZone(participantTimeZone)
    ? participantTimeZone!
    : getBrowserTimeZone();
  const safeDisplayTz = isValidIanaTimeZone(displayTimeZoneOverride)
    ? displayTimeZoneOverride!
    : safeParticipantTz;
  const safeEventTz = isValidIanaTimeZone(event.timeZone) ? event.timeZone : 'UTC';

  const afterglowHours = Math.max(0, Math.min(720, event.afterglow?.durationHours ?? 72));
  const afterglowSpanMs = afterglowHours * 3600 * 1000;

  // Mode A: LOCAL TIMEZONE COUNTDOWN & RECURRING ANNUAL EVENTS
  if (canonicalMode === 'local-time' || canonicalMode === 'recurring') {
    const anchorTimeZone = canonicalMode === 'recurring' ? safeEventTz : safeDisplayTz;
    const wc = event.wallClock || parseWallClockFromTargetUtc(event.targetUtc);

    if (!wc || !Number.isInteger(wc.month) || !Number.isInteger(wc.day)) {
      return buildInvalidSchedule(event, anchorTimeZone, safeDisplayTz);
    }

    let year = resolveTargetYearForEvent(event, wc, authoritativeNowMs, anchorTimeZone);
    let targetInstantMs = convertWallClockToUtcMs(
      year,
      wc.month,
      wc.day,
      wc.hour ?? 0,
      wc.minute ?? 0,
      wc.second ?? 0,
      anchorTimeZone
    );

    let endInstantMs = targetInstantMs;
    let afterglowEndsMs = endInstantMs + afterglowSpanMs;

    if (canonicalMode === 'recurring') {
      let guard = 0;
      while (authoritativeNowMs >= afterglowEndsMs && guard < 10) {
        guard += 1;
        year += 1;
        targetInstantMs = convertWallClockToUtcMs(
          year,
          wc.month,
          wc.day,
          wc.hour ?? 0,
          wc.minute ?? 0,
          wc.second ?? 0,
          anchorTimeZone
        );
        endInstantMs = targetInstantMs;
        afterglowEndsMs = endInstantMs + afterglowSpanMs;
      }
    }

    if (!Number.isFinite(targetInstantMs)) {
      return buildInvalidSchedule(event, anchorTimeZone, safeDisplayTz);
    }

    const occurrenceKey = `${year}-${String(wc.month).padStart(2, '0')}-${String(wc.day).padStart(2, '0')}`;

    return formatResolvedSchedule({
      event,
      canonicalMode,
      anchorTimeZone,
      displayTimeZone: safeDisplayTz,
      targetInstantMs,
      endInstantMs,
      afterglowEndsMs,
      occurrenceKey,
      authoritativeNowMs,
    });
  }


  // Mode B: FIXED TIMEZONE COUNTDOWN
  // The event is anchored to one specific event timezone (e.g., Lagos, London, or Tokyo).
  // Everyone arrives at the exact same instant, but sees the converted local time for their zone.
  if (canonicalMode === 'fixed-timezone') {
    const anchorTimeZone = safeEventTz;
    const wc = event.wallClock || parseWallClockFromTargetUtc(event.targetUtc);

    let targetInstantMs: number;
    let year = 2027;

    if (wc && Number.isInteger(wc.month) && Number.isInteger(wc.day)) {
      year = wc.year ?? resolveTargetYearForEvent(event, wc, authoritativeNowMs, anchorTimeZone);
      targetInstantMs = convertWallClockToUtcMs(
        year,
        wc.month,
        wc.day,
        wc.hour ?? 0,
        wc.minute ?? 0,
        wc.second ?? 0,
        anchorTimeZone
      );
    } else {
      targetInstantMs = Date.parse(event.targetUtc);
    }

    if (!Number.isFinite(targetInstantMs)) {
      return buildInvalidSchedule(event, anchorTimeZone, safeDisplayTz);
    }

    const endInstantMs = targetInstantMs;
    const afterglowEndsMs = endInstantMs + afterglowSpanMs;
    const occurrenceKey = `${year}-${String(wc?.month ?? 1).padStart(2, '0')}-${String(wc?.day ?? 1).padStart(2, '0')}`;

    return formatResolvedSchedule({
      event,
      canonicalMode,
      anchorTimeZone,
      displayTimeZone: safeDisplayTz,
      targetInstantMs,
      endInstantMs,
      afterglowEndsMs,
      occurrenceKey,
      authoritativeNowMs,
    });
  }

  // Mode C: GLOBAL UTC INSTANT COUNTDOWN (and multi-day / fixed duration)
  // An exact canonical UTC instant. Display is converted to viewer's timezone without shifting the instant.
  const targetInstantMs = Date.parse(event.targetUtc);
  if (!Number.isFinite(targetInstantMs)) {
    return buildInvalidSchedule(event, 'UTC', safeDisplayTz);
  }

  const parsedEnd = event.endUtc ? Date.parse(event.endUtc) : Number.NaN;
  const endInstantMs = Number.isFinite(parsedEnd) && parsedEnd >= targetInstantMs ? parsedEnd : targetInstantMs;
  const afterglowEndsMs = endInstantMs + afterglowSpanMs;
  const occurrenceKey = new Date(targetInstantMs).toISOString().slice(0, 10);

  return formatResolvedSchedule({
    event,
    canonicalMode,
    anchorTimeZone: safeEventTz,
    displayTimeZone: safeDisplayTz,
    targetInstantMs,
    endInstantMs,
    afterglowEndsMs,
    occurrenceKey,
    authoritativeNowMs,
  });
}

function resolveTargetYearForEvent(
  event: CountdownEvent,
  wc: { month: number; day: number; year?: number; hour?: number; minute?: number; second?: number },
  nowMs: number,
  timeZone: string
): number {

  if (event.id === 'gen-new-year-2027' || event.slug === 'new-year-2027') {
    return 2027;
  }
  if (wc.year && event.recurrence !== 'annual' && event.timingMode !== 'recurring') {
    return wc.year;
  }





  const zoned = getZonedWallClock(nowMs, timeZone);
  let year = zoned.year;
  const afterglowMs = (event.afterglow?.durationHours ?? 24) * 3600 * 1000;

  // Check this year's occurrence
  let targetInstant = convertWallClockToUtcMs(year, wc.month, wc.day, wc.hour ?? 0, wc.minute ?? 0, wc.second ?? 0, timeZone);
  if (Number.isFinite(targetInstant) && nowMs >= targetInstant + afterglowMs) {
    year += 1;
  }
  return year;
}



function parseWallClockFromTargetUtc(targetUtc: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} | null {
  if (!targetUtc || typeof targetUtc !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/.exec(targetUtc);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: match[4] ? Number(match[4]) : 0,
    minute: match[5] ? Number(match[5]) : 0,
    second: match[6] ? Number(match[6]) : 0,
  };
}

function formatResolvedSchedule(params: {
  event: CountdownEvent;
  canonicalMode: CanonicalCountdownMode;
  anchorTimeZone: string;
  displayTimeZone: string;
  targetInstantMs: number;
  endInstantMs: number;
  afterglowEndsMs: number;
  occurrenceKey: string;
  authoritativeNowMs: number;
}): ResolvedEventSchedule {
  const {
    event,
    canonicalMode,
    anchorTimeZone,
    displayTimeZone,
    targetInstantMs,
    endInstantMs,
    afterglowEndsMs,
    occurrenceKey,
    authoritativeNowMs,
  } = params;

  let targetDateFormatted = '';
  let targetTimeFormatted = '';

  try {
    const dt = DateTime.fromMillis(targetInstantMs, { zone: displayTimeZone });
    if (dt.isValid) {
      targetDateFormatted = dt.toFormat('ccc, LLLL d, yyyy'); // e.g. 'Fri, January 1, 2027'
      targetTimeFormatted = dt.toFormat('h:mm a ZZZZ'); // e.g. '12:00 AM UTC' or '1:00 AM WAT'
    } else {
      throw new Error('Invalid date');
    }
  } catch {
    const d = new Date(targetInstantMs);
    targetDateFormatted = d.toUTCString().slice(0, 16);
    targetTimeFormatted = d.toUTCString().slice(17);
  }

  return {
    eventId: event.id,
    timingMode: event.timingMode,
    canonicalMode,
    anchorTimeZone,
    displayTimeZone,
    targetInstantMs,
    endInstantMs,
    afterglowEndsMs,
    targetDateFormatted,
    targetTimeFormatted,
    occurrenceKey,
    isInvalidDate: false,
    isCompleted: authoritativeNowMs >= afterglowEndsMs,
  };
}

function buildInvalidSchedule(
  event: CountdownEvent,
  anchorTimeZone: string,
  displayTimeZone: string
): ResolvedEventSchedule {
  return {
    eventId: event.id,
    timingMode: event.timingMode,
    canonicalMode: normalizeCanonicalMode(event.timingMode),
    anchorTimeZone,
    displayTimeZone,
    targetInstantMs: Number.NaN,
    endInstantMs: Number.NaN,
    afterglowEndsMs: Number.NaN,
    targetDateFormatted: 'Schedule unavailable',
    targetTimeFormatted: '',
    occurrenceKey: 'invalid',
    isInvalidDate: true,
    isCompleted: true,
  };
}
