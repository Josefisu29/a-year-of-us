import type {
  CountdownCategory,
  CountdownEvent,
  CountdownRuntimeStatus,
  CountdownSnapshot,
  CountdownStage,
  CountdownThemeId,
  CountdownTimingMode,
  MilestoneKey,
} from '../../types/countdown';

export interface TimeZoneOption {
  id: string;
  label: string;
  region: string;
}

export const COMMON_TIMEZONES: TimeZoneOption[] = [
  { id: 'Africa/Lagos', label: 'Lagos (WAT)', region: 'NG' },
  { id: 'UTC', label: 'UTC (Global)', region: 'GLOBAL' },
  { id: 'Europe/London', label: 'London (GMT/BST)', region: 'GB' },
  { id: 'Europe/Paris', label: 'Paris (CET/CEST)', region: 'FR' },
  { id: 'America/New_York', label: 'New York (ET)', region: 'US' },
  { id: 'America/Los_Angeles', label: 'Los Angeles (PT)', region: 'US' },
  { id: 'America/Toronto', label: 'Toronto (ET)', region: 'CA' },
  { id: 'America/Sao_Paulo', label: 'São Paulo (BRT)', region: 'BR' },
  { id: 'Africa/Johannesburg', label: 'Johannesburg (SAST)', region: 'ZA' },
  { id: 'Africa/Nairobi', label: 'Nairobi (EAT)', region: 'KE' },
  { id: 'Asia/Dubai', label: 'Dubai (GST)', region: 'AE' },
  { id: 'Asia/Kolkata', label: 'Mumbai / Delhi (IST)', region: 'IN' },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)', region: 'SG' },
  { id: 'Asia/Tokyo', label: 'Tokyo (JST)', region: 'JP' },
  { id: 'Australia/Sydney', label: 'Sydney (AEST/AEDT)', region: 'AU' },
  { id: 'Pacific/Auckland', label: 'Auckland (NZST/NZDT)', region: 'NZ' },
];

export const COUNTDOWN_CATEGORIES: { id: CountdownCategory; label: string }[] = [
  { id: 'worldwide', label: 'Worldwide' },
  { id: 'national', label: 'National Holidays' },
  { id: 'cultural', label: 'Cultural' },
  { id: 'religious', label: 'Religious' },
  { id: 'seasonal', label: 'Seasonal' },
  { id: 'personal', label: 'Personal Milestones' },
  { id: 'community', label: 'Community' },
  { id: 'entertainment', label: 'Special Occasions' },
  { id: 'user-public', label: 'Community Created' },
];

export const REGION_OPTIONS: { code: string; label: string }[] = [
  { code: 'ALL', label: 'All regions' },
  { code: 'GLOBAL', label: 'Worldwide' },
  { code: 'NG', label: 'Nigeria' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'US', label: 'United States' },
  { code: 'CA', label: 'Canada' },
  { code: 'ZA', label: 'South Africa' },
  { code: 'KE', label: 'Kenya' },
  { code: 'GH', label: 'Ghana' },
  { code: 'AE', label: 'United Arab Emirates' },
  { code: 'IN', label: 'India' },
  { code: 'JP', label: 'Japan' },
  { code: 'AU', label: 'Australia' },
];

export interface CountdownThemeDefinition {
  id: CountdownThemeId;
  label: string;
  description: string;
  surfaceBg: string;
  accent: string;
  accentSoft: string;
  textPrimary: string;
  textMuted: string;
  scrim: string;
  defaultParticles: CountdownEvent['visual']['particleStyle'];
}

export const COUNTDOWN_THEMES: Record<CountdownThemeId, CountdownThemeDefinition> = {
  'new-year': {
    id: 'new-year',
    label: 'Midnight Champagne',
    description: 'Deep twilight indigo with warm gold illumination and fireworks.',
    surfaceBg: 'linear-gradient(155deg, #0b1322 0%, #16233a 52%, #2b2114 100%)',
    accent: '#e2bc72',
    accentSoft: 'rgba(226, 188, 114, 0.2)',
    textPrimary: '#fdf9f1',
    textMuted: '#cbd3de',
    scrim: 'linear-gradient(180deg, rgba(8,14,26,0.58) 0%, rgba(8,14,26,0.42) 45%, rgba(8,14,26,0.86) 100%)',
    defaultParticles: 'fireworks',
  },
  christmas: {
    id: 'christmas',
    label: 'Evergreen Candlelight',
    description: 'Warm pine sanctuary with golden lantern light and soft snowfall.',
    surfaceBg: 'linear-gradient(155deg, #10241d 0%, #1d3c30 50%, #3d241b 100%)',
    accent: '#e5be79',
    accentSoft: 'rgba(229, 190, 121, 0.22)',
    textPrimary: '#fdfbf6',
    textMuted: '#d6dfd7',
    scrim: 'linear-gradient(180deg, rgba(11,26,20,0.56) 0%, rgba(11,26,20,0.38) 45%, rgba(11,26,20,0.84) 100%)',
    defaultParticles: 'snowfall',
  },
  valentines: {
    id: 'valentines',
    label: 'Conservatory Rose',
    description: 'Velvet burgundy dusk with warm candlelight and drifting petals.',
    surfaceBg: 'linear-gradient(155deg, #271019 0%, #4a1c2b 52%, #2c1614 100%)',
    accent: '#f0b6be',
    accentSoft: 'rgba(240, 182, 190, 0.22)',
    textPrimary: '#fff8f9',
    textMuted: '#e7ced3',
    scrim: 'linear-gradient(180deg, rgba(34,12,20,0.56) 0%, rgba(34,12,20,0.40) 45%, rgba(34,12,20,0.86) 100%)',
    defaultParticles: 'petals',
  },
  independence: {
    id: 'independence',
    label: 'Heritage Emerald',
    description: 'Sunlit architectural green and crisp ivory ceremonial warmth.',
    surfaceBg: 'linear-gradient(155deg, #0d2b20 0%, #18513b 52%, #1d3328 100%)',
    accent: '#f4f0e4',
    accentSoft: 'rgba(244, 240, 228, 0.22)',
    textPrimary: '#ffffff',
    textMuted: '#d8e7df',
    scrim: 'linear-gradient(180deg, rgba(10,33,24,0.55) 0%, rgba(10,33,24,0.42) 45%, rgba(10,33,24,0.85) 100%)',
    defaultParticles: 'gold-motes',
  },
  cultural: {
    id: 'cultural',
    label: 'Crescent Lantern',
    description: 'Emerald night sky illuminated by warm brass lantern glow.',
    surfaceBg: 'linear-gradient(155deg, #0f2526 0%, #1b3d3b 54%, #3c2b14 100%)',
    accent: '#e8c47a',
    accentSoft: 'rgba(232, 196, 122, 0.2)',
    textPrimary: '#fcf9f2',
    textMuted: '#d3deda',
    scrim: 'linear-gradient(180deg, rgba(12,30,31,0.58) 0%, rgba(12,30,31,0.42) 45%, rgba(12,30,31,0.86) 100%)',
    defaultParticles: 'lanterns',
  },
  seasonal: {
    id: 'seasonal',
    label: 'Golden Horizon',
    description: 'Warm amber solstice light fading into serene evening dusk.',
    surfaceBg: 'linear-gradient(155deg, #2d1f14 0%, #5c3e22 50%, #1e2824 100%)',
    accent: '#f0cc8b',
    accentSoft: 'rgba(240, 204, 139, 0.22)',
    textPrimary: '#fffaf0',
    textMuted: '#e7dac6',
    scrim: 'linear-gradient(180deg, rgba(31,21,13,0.54) 0%, rgba(31,21,13,0.40) 45%, rgba(31,21,13,0.85) 100%)',
    defaultParticles: 'gold-motes',
  },
  'personal-gold': {
    id: 'personal-gold',
    label: 'Warm Champagne',
    description: 'Refined celebration linen and golden warmth for personal milestones.',
    surfaceBg: 'linear-gradient(155deg, #2c2419 0%, #4b3d28 52%, #241e17 100%)',
    accent: '#e6c585',
    accentSoft: 'rgba(230, 197, 133, 0.24)',
    textPrimary: '#fffcf5',
    textMuted: '#dfd4c1',
    scrim: 'linear-gradient(180deg, rgba(28,22,15,0.52) 0%, rgba(28,22,15,0.38) 45%, rgba(28,22,15,0.84) 100%)',
    defaultParticles: 'gold-motes',
  },
  'personal-evergreen': {
    id: 'personal-evergreen',
    label: 'Botanical Forest',
    description: 'A Year of Us signature deep forest green with quiet linen accents.',
    surfaceBg: 'linear-gradient(155deg, #132c24 0%, #21483d 55%, #162a23 100%)',
    accent: '#dfc18b',
    accentSoft: 'rgba(223, 193, 139, 0.22)',
    textPrimary: '#fbf8f1',
    textMuted: '#cfe0d8',
    scrim: 'linear-gradient(180deg, rgba(16,38,31,0.55) 0%, rgba(16,38,31,0.4) 45%, rgba(16,38,31,0.84) 100%)',
    defaultParticles: 'gold-motes',
  },
  'personal-midnight': {
    id: 'personal-midnight',
    label: 'Starlit Ink',
    description: 'Quiet deep navy sky for weddings, engagements, and evening toasts.',
    surfaceBg: 'linear-gradient(155deg, #0e1627 0%, #1d2d4a 55%, #121a2d 100%)',
    accent: '#d9c298',
    accentSoft: 'rgba(217, 194, 152, 0.22)',
    textPrimary: '#f7f9fc',
    textMuted: '#c5d1e2',
    scrim: 'linear-gradient(180deg, rgba(12,18,32,0.56) 0%, rgba(12,18,32,0.42) 45%, rgba(12,18,32,0.86) 100%)',
    defaultParticles: 'gold-motes',
  },
  'personal-rose': {
    id: 'personal-rose',
    label: 'Blush Heirloom',
    description: 'Soft terracotta-rose atmosphere for anniversaries and birthdays.',
    surfaceBg: 'linear-gradient(155deg, #331921 0%, #5c2e3b 52%, #2b181c 100%)',
    accent: '#f2c7cb',
    accentSoft: 'rgba(242, 199, 203, 0.22)',
    textPrimary: '#fff9fa',
    textMuted: '#e7d0d4',
    scrim: 'linear-gradient(180deg, rgba(38,18,24,0.55) 0%, rgba(38,18,24,0.4) 45%, rgba(38,18,24,0.85) 100%)',
    defaultParticles: 'petals',
  },
  'dawn-lilac': {
    id: 'dawn-lilac',
    label: 'Dawn Lilac',
    description: 'Soft twilight lavender rising into warm sunrise gold and champagne mist.',
    surfaceBg: 'linear-gradient(155deg, #1d1830 0%, #3a2d57 52%, #4a353a 100%)',
    accent: '#ebd2ff',
    accentSoft: 'rgba(235, 210, 255, 0.22)',
    textPrimary: '#fcfaff',
    textMuted: '#ded6ec',
    scrim: 'linear-gradient(180deg, rgba(24,18,40,0.54) 0%, rgba(24,18,40,0.38) 45%, rgba(24,18,40,0.84) 100%)',
    defaultParticles: 'gold-motes',
  },
};

export interface PersonalCountdownTemplate {
  id: string;
  label: string;
  category: CountdownCategory;
  timingMode: CountdownTimingMode;
  themeId: CountdownThemeId;
  defaultSubtitle: string;
  defaultMessage: string;
  defaultAfterglowHeadline: string;
  encouragementCategory: CountdownEvent['encouragementCategory'];
}

export const PERSONAL_COUNTDOWN_TEMPLATES: PersonalCountdownTemplate[] = [
  {
    id: 'birthday',
    label: 'Birthday Celebration',
    category: 'personal',
    timingMode: 'local-time',
    themeId: 'personal-gold',
    defaultSubtitle: 'Counting down to another bright chapter',
    defaultMessage: 'Every year with you brings more warmth, laughter, and stories worth keeping.',
    defaultAfterglowHeadline: 'Happy Birthday!',
    encouragementCategory: 'celebration',
  },
  {
    id: 'anniversary',
    label: 'Anniversary',
    category: 'personal',
    timingMode: 'selected-location',
    themeId: 'personal-rose',
    defaultSubtitle: 'Honouring every season we have shared',
    defaultMessage: 'Thank you for every quiet morning, shared dream, and steady kindness.',
    defaultAfterglowHeadline: 'Happy Anniversary',
    encouragementCategory: 'love',
  },
  {
    id: 'wedding',
    label: 'Wedding Day',
    category: 'personal',
    timingMode: 'selected-location',
    themeId: 'personal-evergreen',
    defaultSubtitle: 'Together with the people we love most',
    defaultMessage: 'We cannot wait to gather with family and friends as we begin this chapter.',
    defaultAfterglowHeadline: 'The Celebration Begins',
    encouragementCategory: 'love',
  },
  {
    id: 'graduation',
    label: 'Graduation Milestone',
    category: 'personal',
    timingMode: 'selected-location',
    themeId: 'personal-midnight',
    defaultSubtitle: 'Every late night led to this moment',
    defaultMessage: 'Celebrating years of dedication, curiosity, and resilience.',
    defaultAfterglowHeadline: 'Congratulations, Graduate!',
    encouragementCategory: 'encouragement',
  },
  {
    id: 'reunion',
    label: 'Family Reunion & Trip',
    category: 'personal',
    timingMode: 'multi-day',
    themeId: 'seasonal',
    defaultSubtitle: 'Miles apart, finally under one roof',
    defaultMessage: 'Counting every sunrise until we are all around the same table again.',
    defaultAfterglowHeadline: 'Welcome Together!',
    encouragementCategory: 'friendship',
  },
  {
    id: 'goal',
    label: 'Personal Goal & Launch',
    category: 'personal',
    timingMode: 'fixed-global',
    themeId: 'personal-evergreen',
    defaultSubtitle: 'Steady steps toward a meaningful horizon',
    defaultMessage: 'Small daily progress builds something extraordinary.',
    defaultAfterglowHeadline: 'You Made It!',
    encouragementCategory: 'new-beginnings',
  },
];

export const DEFAULT_MILESTONES: MilestoneKey[] = [
  '30d',
  '14d',
  '7d',
  '3d',
  '1d',
  '12h',
  '6h',
  '1h',
  '30m',
  '10m',
  '1m',
  'arrival',
  'post-event',
];

export function isValidIanaTimeZone(tz: string | undefined): boolean {
  if (!tz || typeof tz !== 'string' || tz.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidIanaTimeZone(tz) ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * Extracts wall-clock parts for a UTC epoch timestamp in a given IANA timezone.
 */
export function getZonedParts(utcMs: number, timeZone: string): DateParts {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  const lookup: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      lookup[p.type] = Number(p.value);
    }
  }
  const hour = lookup.hour === 24 ? 0 : (lookup.hour ?? 0);
  return {
    year: lookup.year ?? 1970,
    month: lookup.month ?? 1,
    day: lookup.day ?? 1,
    hour,
    minute: lookup.minute ?? 0,
    second: lookup.second ?? 0,
  };
}

/**
 * Converts a wall-clock date/time in an IANA timezone to the exact canonical UTC epoch (ms).
 * Uses iterative Intl.DateTimeFormat offset convergence (never manual hour math),
 * handling DST spring-forward and fall-back transitions cleanly.
 */
export function resolveWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): number {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  if (!Number.isFinite(desiredAsUtc)) return Number.NaN;

  // Iteratively refine UTC guess so zonedParts(guess) == desired wall clock
  let guess = desiredAsUtc;
  for (let i = 0; i < 4; i += 1) {
    const actual = getZonedParts(guess, safeTz);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
      0
    );
    const delta = desiredAsUtc - actualAsUtc;
    if (delta === 0) break;
    guess += delta;
  }
  return guess;
}

export function resolveEffectiveTimeZone(
  event: Pick<CountdownEvent, 'timingMode' | 'timeZone' | 'allowTimezoneSwitch'>,
  viewerTimeZone?: string,
  overrideTimeZone?: string
): string {
  const safeViewer = isValidIanaTimeZone(viewerTimeZone) ? viewerTimeZone! : getBrowserTimeZone();
  const safeEvent = isValidIanaTimeZone(event.timeZone) ? event.timeZone : 'UTC';

  if (overrideTimeZone && isValidIanaTimeZone(overrideTimeZone) && event.allowTimezoneSwitch) {
    return overrideTimeZone;
  }
  if (event.timingMode === 'local-time') {
    return safeViewer;
  }
  if (event.timingMode === 'selected-location') {
    return overrideTimeZone && isValidIanaTimeZone(overrideTimeZone) ? overrideTimeZone : safeEvent;
  }
  return safeEvent;
}

export function computeEventWindow(
  event: CountdownEvent,
  nowMs: number,
  viewerTimeZone?: string,
  overrideTimeZone?: string
): {
  isInvalidDate: boolean;
  effectiveTimeZone: string;
  targetInstantMs: number;
  endInstantMs: number;
  afterglowEndsMs: number;
  occurrenceKey: string;
} {
  const effectiveTimeZone = resolveEffectiveTimeZone(event, viewerTimeZone, overrideTimeZone);
  const afterglowMs = Math.max(0, Math.min(720, event.afterglow?.durationHours ?? 72)) * 3600 * 1000;

  // Determine base start and duration
  const parsedTarget = Date.parse(event.targetUtc);
  const parsedEnd = event.endUtc ? Date.parse(event.endUtc) : Number.NaN;
  const multiDayDurationMs =
    event.timingMode === 'multi-day' && Number.isFinite(parsedTarget) && Number.isFinite(parsedEnd) && parsedEnd > parsedTarget
      ? parsedEnd - parsedTarget
      : 0;

  const isRecurring = event.timingMode === 'recurring' || event.recurrence === 'annual';
  const usesWallClock =
    event.timingMode === 'local-time' ||
    event.timingMode === 'selected-location' ||
    isRecurring;

  if (usesWallClock && event.wallClock) {
    const wc = event.wallClock;
    if (
      !Number.isInteger(wc.month) || wc.month < 1 || wc.month > 12 ||
      !Number.isInteger(wc.day) || wc.day < 1 || wc.day > 31
    ) {
      return {
        isInvalidDate: true,
        effectiveTimeZone,
        targetInstantMs: Number.NaN,
        endInstantMs: Number.NaN,
        afterglowEndsMs: Number.NaN,
        occurrenceKey: 'invalid',
      };
    }

    const nowParts = getZonedParts(nowMs, effectiveTimeZone);
    let targetYear = wc.year && !isRecurring ? wc.year : nowParts.year;

    let targetInstantMs = resolveWallClockToUtcMs(
      targetYear,
      wc.month,
      wc.day,
      wc.hour ?? 0,
      wc.minute ?? 0,
      wc.second ?? 0,
      effectiveTimeZone
    );
    if (!Number.isFinite(targetInstantMs)) {
      return {
        isInvalidDate: true,
        effectiveTimeZone,
        targetInstantMs: Number.NaN,
        endInstantMs: Number.NaN,
        afterglowEndsMs: Number.NaN,
        occurrenceKey: 'invalid',
      };
    }

    let endInstantMs = targetInstantMs + multiDayDurationMs;
    let afterglowEndsMs = endInstantMs + afterglowMs;

    // For recurring celebrations, roll forward to next year only after afterglow finishes
    if (isRecurring) {
      while (nowMs >= afterglowEndsMs) {
        targetYear += 1;
        targetInstantMs = resolveWallClockToUtcMs(
          targetYear,
          wc.month,
          wc.day,
          wc.hour ?? 0,
          wc.minute ?? 0,
          wc.second ?? 0,
          effectiveTimeZone
        );
        endInstantMs = targetInstantMs + multiDayDurationMs;
        afterglowEndsMs = endInstantMs + afterglowMs;
      }
    }

    return {
      isInvalidDate: false,
      effectiveTimeZone,
      targetInstantMs,
      endInstantMs,
      afterglowEndsMs,
      occurrenceKey: `${targetYear}-${String(wc.month).padStart(2, '0')}-${String(wc.day).padStart(2, '0')}`,
    };
  }

  // Fixed-global or multi-day using canonical UTC timestamps
  if (!Number.isFinite(parsedTarget)) {
    return {
      isInvalidDate: true,
      effectiveTimeZone,
      targetInstantMs: Number.NaN,
      endInstantMs: Number.NaN,
      afterglowEndsMs: Number.NaN,
      occurrenceKey: 'invalid',
    };
  }

  const endInstantMs =
    Number.isFinite(parsedEnd) && parsedEnd >= parsedTarget ? parsedEnd : parsedTarget;
  const afterglowEndsMs = endInstantMs + afterglowMs;

  return {
    isInvalidDate: false,
    effectiveTimeZone,
    targetInstantMs: parsedTarget,
    endInstantMs,
    afterglowEndsMs,
    occurrenceKey: new Date(parsedTarget).toISOString().slice(0, 10),
  };
}

export function determineCountdownStage(params: {
  nowMs: number;
  targetInstantMs: number;
  endInstantMs: number;
  afterglowEndsMs: number;
  timingMode: CountdownTimingMode;
}): { stage: CountdownStage; runtimeStatus: CountdownRuntimeStatus } {
  const { nowMs, targetInstantMs, endInstantMs, afterglowEndsMs, timingMode } = params;
  const remainingMs = targetInstantMs - nowMs;

  if (remainingMs > 0) {
    const remainingSec = Math.ceil(remainingMs / 1000);
    if (remainingSec <= 10) return { stage: 'final-ten-seconds', runtimeStatus: 'upcoming' };
    if (remainingSec <= 60) return { stage: 'final-minute', runtimeStatus: 'upcoming' };
    if (remainingSec <= 600) return { stage: 'final-ten-minutes', runtimeStatus: 'upcoming' };
    if (remainingSec <= 3600) return { stage: 'final-hour', runtimeStatus: 'upcoming' };
    if (remainingSec <= 86400) return { stage: 'final-day', runtimeStatus: 'upcoming' };
    if (remainingSec <= 7 * 86400) return { stage: 'approaching', runtimeStatus: 'upcoming' };
    return { stage: 'distant', runtimeStatus: 'upcoming' };
  }

  const elapsedSinceStartMs = nowMs - targetInstantMs;

  // Grand Reveal moment: first 30 seconds at zero
  if (elapsedSinceStartMs >= 0 && elapsedSinceStartMs < 30_000) {
    return { stage: 'arrival', runtimeStatus: 'live' };
  }

  // Multi-day event actively in progress between start and end
  if (timingMode === 'multi-day' && endInstantMs > targetInstantMs && nowMs < endInstantMs) {
    return { stage: 'live', runtimeStatus: 'live' };
  }

  // Post-event Afterglow window
  if (nowMs < afterglowEndsMs) {
    return { stage: 'afterglow', runtimeStatus: 'celebrated' };
  }

  return { stage: 'completed', runtimeStatus: 'celebrated' };
}

export function computeCountdownSnapshot(
  event: CountdownEvent,
  authoritativeNowMs: number,
  viewerTimeZone?: string,
  overrideTimeZone?: string
): CountdownSnapshot {
  const windowInfo = computeEventWindow(event, authoritativeNowMs, viewerTimeZone, overrideTimeZone);

  if (windowInfo.isInvalidDate) {
    return {
      eventId: event.id,
      isInvalidDate: true,
      stage: 'completed',
      runtimeStatus: event.lifecycleStatus === 'archived' ? 'archived' : 'celebrated',
      effectiveTimeZone: windowInfo.effectiveTimeZone,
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

  const { targetInstantMs, endInstantMs, afterglowEndsMs, effectiveTimeZone, occurrenceKey } = windowInfo;
  const remainingMs = Math.max(0, targetInstantMs - authoritativeNowMs);
  const totalSecondsRemaining = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSecondsRemaining / 86400);
  const hours = Math.floor((totalSecondsRemaining % 86400) / 3600);
  const minutes = Math.floor((totalSecondsRemaining % 3600) / 60);
  const seconds = totalSecondsRemaining % 60;

  const { stage, runtimeStatus: computedStatus } = determineCountdownStage({
    nowMs: authoritativeNowMs,
    targetInstantMs,
    endInstantMs,
    afterglowEndsMs,
    timingMode: event.timingMode,
  });

  const runtimeStatus: CountdownRuntimeStatus =
    event.lifecycleStatus === 'archived' ? 'archived' : computedStatus;

  // Compute gentle progress bar relative to a 365-day year or event creation time
  const createdMs = Date.parse(event.createdAt);
  const anchorStartMs =
    Number.isFinite(createdMs) && createdMs < targetInstantMs
      ? Math.max(createdMs, targetInstantMs - 365 * 86400 * 1000)
      : targetInstantMs - 365 * 86400 * 1000;
  const totalSpan = Math.max(1000, targetInstantMs - anchorStartMs);
  const progressPercent =
    remainingMs === 0
      ? 100
      : Math.max(0, Math.min(99.9, ((authoritativeNowMs - anchorStartMs) / totalSpan) * 100));

  let targetDateFormatted = '';
  let targetTimeFormatted = '';
  try {
    const dt = new Date(targetInstantMs);
    targetDateFormatted = new Intl.DateTimeFormat('en', {
      timeZone: effectiveTimeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(dt);
    targetTimeFormatted = new Intl.DateTimeFormat('en', {
      timeZone: effectiveTimeZone,
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(dt);
  } catch {
    targetDateFormatted = new Date(targetInstantMs).toUTCString();
  }

  return {
    eventId: event.id,
    isInvalidDate: false,
    stage,
    runtimeStatus,
    effectiveTimeZone,
    targetInstantMs,
    endInstantMs,
    afterglowEndsMs,
    nowMs: authoritativeNowMs,
    remainingMs,
    totalSecondsRemaining,
    days,
    hours,
    minutes,
    seconds,
    progressPercent,
    occurrenceKey,
    targetDateFormatted,
    targetTimeFormatted,
  };
}

export function formatCountdownCompact(snap: CountdownSnapshot): string {
  if (snap.isInvalidDate) return 'Schedule unavailable';
  if (snap.stage === 'arrival') return 'Happening now';
  if (snap.stage === 'live') return 'Live celebration';
  if (snap.stage === 'afterglow') return 'Celebrating · Afterglow';
  if (snap.stage === 'completed') return 'Celebrated';
  if (snap.days > 0) return `${snap.days}d ${String(snap.hours).padStart(2, '0')}h ${String(snap.minutes).padStart(2, '0')}m`;
  if (snap.hours > 0) return `${snap.hours}h ${String(snap.minutes).padStart(2, '0')}m ${String(snap.seconds).padStart(2, '0')}s`;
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

export interface GlobalWaveZone {
  id: string;
  city: string;
  regionCode: string;
}

export const GLOBAL_WAVE_ZONES: GlobalWaveZone[] = [
  { id: 'Pacific/Kiritimati', city: 'Kiritimati', regionCode: 'KI' },
  { id: 'Pacific/Auckland', city: 'Auckland', regionCode: 'NZ' },
  { id: 'Australia/Sydney', city: 'Sydney', regionCode: 'AU' },
  { id: 'Asia/Tokyo', city: 'Tokyo', regionCode: 'JP' },
  { id: 'Asia/Singapore', city: 'Singapore', regionCode: 'SG' },
  { id: 'Asia/Kolkata', city: 'Mumbai', regionCode: 'IN' },
  { id: 'Asia/Dubai', city: 'Dubai', regionCode: 'AE' },
  { id: 'Africa/Lagos', city: 'Lagos', regionCode: 'NG' },
  { id: 'Europe/London', city: 'London', regionCode: 'GB' },
  { id: 'America/Sao_Paulo', city: 'São Paulo', regionCode: 'BR' },
  { id: 'America/New_York', city: 'New York', regionCode: 'US' },
  { id: 'America/Los_Angeles', city: 'Los Angeles', regionCode: 'US' },
  { id: 'Pacific/Honolulu', city: 'Honolulu', regionCode: 'US' },
];

export interface GlobalWaveZoneStatus {
  id: string;
  city: string;
  regionCode: string;
  state: 'celebrating' | 'arriving-next' | 'upcoming';
  remainingMs: number;
  targetInstantMs: number;
}

export interface GlobalCelebrationWaveSummary {
  totalZones: number;
  celebratingCount: number;
  progressPercent: number;
  firstZoneCity: string;
  nextZone: GlobalWaveZoneStatus | null;
  zones: GlobalWaveZoneStatus[];
}

/**
 * Computes real timezone-by-timezone Global Celebration Wave progress using IANA
 * wall-clock resolution from Pacific/Kiritimati (UTC+14) to Pacific/Honolulu (UTC-10),
 * so global local-time celebrations reflect the real sweeping wave across Earth.
 */
export function computeGlobalCelebrationWave(
  event: CountdownEvent,
  authoritativeNowMs: number
): GlobalCelebrationWaveSummary {
  const wc = event.wallClock;
  const isLocalWave =
    Boolean(wc) &&
    (event.timingMode === 'local-time' ||
      (event.timingMode === 'recurring' && event.allowTimezoneSwitch));

  // Determine the anchor year for the current wave using the earliest zone (Kiritimati)
  let anchorYear = getZonedParts(authoritativeNowMs, 'Pacific/Kiritimati').year;
  if (wc) {
    if (wc.year && event.recurrence !== 'annual' && event.timingMode !== 'recurring') {
      anchorYear = wc.year;
    } else {
      // If Honolulu has already finished its celebration window for anchorYear, advance wave to next year
      const honoluluTarget = resolveWallClockToUtcMs(
        anchorYear,
        wc.month,
        wc.day,
        wc.hour ?? 0,
        wc.minute ?? 0,
        wc.second ?? 0,
        'Pacific/Honolulu'
      );
      const afterglowMs = Math.max(1, event.afterglow?.durationHours ?? 24) * 3600 * 1000;
      if (Number.isFinite(honoluluTarget) && authoritativeNowMs >= honoluluTarget + afterglowMs) {
        anchorYear += 1;
      }
    }
  }

  const zones: GlobalWaveZoneStatus[] = GLOBAL_WAVE_ZONES.map(zone => {
    let targetMs: number;
    if (isLocalWave && wc) {
      targetMs = resolveWallClockToUtcMs(
        anchorYear,
        wc.month,
        wc.day,
        wc.hour ?? 0,
        wc.minute ?? 0,
        wc.second ?? 0,
        zone.id
      );
    } else {
      const snap = computeEventWindow(event, authoritativeNowMs, zone.id, zone.id);
      targetMs = snap.targetInstantMs;
    }

    const remainingMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - authoritativeNowMs) : 0;
    return {
      id: zone.id,
      city: zone.city,
      regionCode: zone.regionCode,
      state: remainingMs === 0 ? 'celebrating' : 'upcoming',
      remainingMs,
      targetInstantMs: targetMs,
    };
  });

  // Mark the nearest upcoming zone as 'arriving-next'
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
    totalZones: zones.length,
    celebratingCount,
    progressPercent,
    firstZoneCity: GLOBAL_WAVE_ZONES[0].city,
    nextZone,
    zones,
  };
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
 * Computes a participant's exact authoritative UTC arrival instant using their stored
 * IANA timezone (DST-aware via Intl.DateTimeFormat, never manual offset math).
 * - In 'local-time' mode (default for worldwide New Year 2027), celebrates at
 *   Jan 1 00:00:00 in the participant's chosen IANA timezone.
 * - In 'fixed-global' mode, every participant shares the creator's exact UTC instant.
 */
export function computeParticipantArrivalUtcMs(
  event: CountdownEvent,
  participantTimeZone: string | undefined,
  referenceNowMs: number
): ParticipantArrivalComputation {
  const safeParticipantTz = isValidIanaTimeZone(participantTimeZone)
    ? participantTimeZone!
    : isValidIanaTimeZone(event.timeZone)
      ? event.timeZone
      : 'UTC';

  const override = event.timingMode === 'fixed-global' ? undefined : safeParticipantTz;
  const win = computeEventWindow(event, referenceNowMs, safeParticipantTz, override);

  return {
    effectiveTimeZone: win.effectiveTimeZone,
    targetInstantMs: win.targetInstantMs,
    endInstantMs: win.endInstantMs,
    afterglowEndsMs: win.afterglowEndsMs,
    occurrenceKey: win.occurrenceKey,
    arrivalUtc: Number.isFinite(win.targetInstantMs)
      ? new Date(win.targetInstantMs).toISOString()
      : '',
    isInvalidDate: win.isInvalidDate,
    isLocalMidnightMode: event.timingMode === 'local-time',
  };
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

export const SCHEDULED_MILESTONE_OFFSETS_MS: Record<
  Exclude<import('../../types/countdown').ScheduledNotificationMilestone, 'confirmation'>,
  number
> = {
  '1d': 24 * 60 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '10m': 10 * 60 * 1000,
  '1m': 60 * 1000,
  arrival: 0,
};

export interface ReminderScheduleEntry {
  milestone: Exclude<import('../../types/countdown').ScheduledNotificationMilestone, 'confirmation'>;
  scheduledForMs: number;
  scheduledForUtc: string;
}

/**
 * Returns authoritative UTC schedule instants for a participant's reminders based on their
 * exact arrival UTC instant. Skips any pre-arrival reminder that already passed before `joinedAtMs`.
 */
export function computeReminderScheduleTimestamps(
  targetInstantMs: number,
  joinedAtMs: number
): ReminderScheduleEntry[] {
  if (!Number.isFinite(targetInstantMs)) return [];
  const order: Array<Exclude<import('../../types/countdown').ScheduledNotificationMilestone, 'confirmation'>> = [
    '1d',
    '1h',
    '10m',
    '1m',
    'arrival',
  ];
  const entries: ReminderScheduleEntry[] = [];
  for (const milestone of order) {
    const scheduledForMs = targetInstantMs - SCHEDULED_MILESTONE_OFFSETS_MS[milestone];
    // Never schedule pre-arrival reminders that have already passed before the participant joined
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
  const parts = getZonedParts(nowMs, timeZone);
  const hour = parts.hour;
  const s = ((Math.floor(startHour) % 24) + 24) % 24;
  const e = ((Math.floor(endHour) % 24) + 24) % 24;
  if (s === e) return false;
  if (s < e) return hour >= s && hour < e;
  return hour >= s || hour < e;
}

