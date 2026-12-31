import type { CountdownRuntimeStatus, CountdownStage } from '../../types/countdown';

const triggeredCelebrations = new Set<string>();

function getStorageKey(eventId: string, occurrenceKey: string): string {
  return `ayou_celebrated_${eventId}_${occurrenceKey}`;
}

/**
 * Checks whether the celebration workflow has already been triggered for an event occurrence.
 * Checks both in-memory set and localStorage so page reloads never duplicate execution.
 */
export function hasCelebrationCompleted(eventId: string, occurrenceKey: string): boolean {
  const key = `${eventId}:${occurrenceKey}`;
  if (triggeredCelebrations.has(key)) return true;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      if (window.localStorage.getItem(getStorageKey(eventId, occurrenceKey)) === '1') {
        triggeredCelebrations.add(key);
        return true;
      }
    } catch {
      // Ignore
    }
  }
  return false;
}

/**
 * Marks a celebration as triggered for an event occurrence.
 * Returns true if this is the very first time (allowing execution), or false if already triggered.
 */
export function markCelebrationTriggered(eventId: string, occurrenceKey: string): boolean {
  const key = `${eventId}:${occurrenceKey}`;
  if (triggeredCelebrations.has(key)) return false;
  triggeredCelebrations.add(key);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getStorageKey(eventId, occurrenceKey), '1');
    } catch {
      // Ignore
    }
  }
  return true;
}

export interface StageDeterminationResult {
  stage: CountdownStage;
  runtimeStatus: CountdownRuntimeStatus;
  remainingMs: number;
  totalSecondsRemaining: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isAtOrPastZero: boolean;
  isGrandRevealWindow: boolean;
  isAfterglowWindow: boolean;
}

/**
 * Authoritatively computes countdown numbers and stage transition from authoritative UTC timestamps.
 * Formula: remainingMilliseconds = Math.max(0, targetInstantMs - authoritativeNowMs).
 * Strictly avoids negative values, timer drift, or phantom jumps.
 */
export function determineStageAndRemaining(params: {
  targetInstantMs: number;
  endInstantMs: number;
  afterglowEndsMs: number;
  authoritativeNowMs: number;
  isMultiDay?: boolean;
}): StageDeterminationResult {
  const { targetInstantMs, endInstantMs, afterglowEndsMs, authoritativeNowMs, isMultiDay } = params;

  if (!Number.isFinite(targetInstantMs)) {
    return {
      stage: 'completed',
      runtimeStatus: 'celebrated',
      remainingMs: 0,
      totalSecondsRemaining: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isAtOrPastZero: true,
      isGrandRevealWindow: false,
      isAfterglowWindow: false,
    };
  }

  const rawRemainingMs = targetInstantMs - authoritativeNowMs;
  const isAtOrPastZero = rawRemainingMs <= 0;
  const remainingMs = Math.max(0, rawRemainingMs);
  const totalSecondsRemaining = Math.ceil(remainingMs / 1000);

  const days = Math.floor(totalSecondsRemaining / 86400);
  const hours = Math.floor((totalSecondsRemaining % 86400) / 3600);
  const minutes = Math.floor((totalSecondsRemaining % 3600) / 60);
  const seconds = totalSecondsRemaining % 60;

  // Upcoming countdown stages
  if (!isAtOrPastZero) {
    let stage: CountdownStage = 'distant';
    if (totalSecondsRemaining <= 10) stage = 'final-ten-seconds';
    else if (totalSecondsRemaining <= 60) stage = 'final-minute';
    else if (totalSecondsRemaining <= 600) stage = 'final-ten-minutes';
    else if (totalSecondsRemaining <= 3600) stage = 'final-hour';
    else if (totalSecondsRemaining <= 86400) stage = 'final-day';
    else if (totalSecondsRemaining <= 7 * 86400) stage = 'approaching';

    return {
      stage,
      runtimeStatus: 'upcoming',
      remainingMs,
      totalSecondsRemaining,
      days,
      hours,
      minutes,
      seconds,
      isAtOrPastZero: false,
      isGrandRevealWindow: false,
      isAfterglowWindow: false,
    };
  }

  // The moment has arrived (elapsed time >= 0)
  const elapsedMs = authoritativeNowMs - targetInstantMs;

  // Grand Reveal: the first 30 seconds after zero
  if (elapsedMs >= 0 && elapsedMs < 30_000) {
    return {
      stage: 'arrival',
      runtimeStatus: 'live',
      remainingMs: 0,
      totalSecondsRemaining: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isAtOrPastZero: true,
      isGrandRevealWindow: true,
      isAfterglowWindow: false,
    };
  }

  // Multi-day active window
  if (isMultiDay && endInstantMs > targetInstantMs && authoritativeNowMs < endInstantMs) {
    return {
      stage: 'live',
      runtimeStatus: 'live',
      remainingMs: 0,
      totalSecondsRemaining: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isAtOrPastZero: true,
      isGrandRevealWindow: false,
      isAfterglowWindow: false,
    };
  }

  // Post-event Afterglow window
  if (authoritativeNowMs < afterglowEndsMs) {
    return {
      stage: 'afterglow',
      runtimeStatus: 'celebrated',
      remainingMs: 0,
      totalSecondsRemaining: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isAtOrPastZero: true,
      isGrandRevealWindow: false,
      isAfterglowWindow: true,
    };
  }

  // Permanently completed / celebrated
  return {
    stage: 'completed',
    runtimeStatus: 'celebrated',
    remainingMs: 0,
    totalSecondsRemaining: 0,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    isAtOrPastZero: true,
    isGrandRevealWindow: false,
    isAfterglowWindow: false,
  };
}
