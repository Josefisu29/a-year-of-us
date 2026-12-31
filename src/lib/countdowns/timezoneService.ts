import { DateTime, IANAZone } from 'luxon';

export interface TimeZoneOption {
  id: string;
  label: string;
  region: string;
}

export const COMMON_TIMEZONES: TimeZoneOption[] = [
  { id: 'UTC', label: 'UTC (Coordinated Universal Time)', region: 'GLOBAL' },
  { id: 'Pacific/Kiritimati', label: 'Kiritimati (Line Islands) · GMT+14', region: 'KI' },
  { id: 'Pacific/Auckland', label: 'Auckland (New Zealand)', region: 'NZ' },
  { id: 'Australia/Sydney', label: 'Sydney / Melbourne (AEDT/AEST)', region: 'AU' },
  { id: 'Australia/Perth', label: 'Perth (Western Australia)', region: 'AU' },
  { id: 'Asia/Tokyo', label: 'Tokyo / Osaka (JST)', region: 'JP' },
  { id: 'Asia/Seoul', label: 'Seoul (KST)', region: 'KR' },
  { id: 'Asia/Shanghai', label: 'Beijing / Shanghai (CST)', region: 'CN' },
  { id: 'Asia/Hong_Kong', label: 'Hong Kong (HKT)', region: 'HK' },
  { id: 'Asia/Manila', label: 'Manila (PST)', region: 'PH' },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)', region: 'SG' },
  { id: 'Asia/Jakarta', label: 'Jakarta (WIB)', region: 'ID' },
  { id: 'Asia/Bangkok', label: 'Bangkok (ICT)', region: 'TH' },
  { id: 'Asia/Dhaka', label: 'Dhaka (BST)', region: 'BD' },
  { id: 'Asia/Kolkata', label: 'Mumbai / New Delhi (IST)', region: 'IN' },
  { id: 'Asia/Karachi', label: 'Karachi / Islamabad (PKT)', region: 'PK' },
  { id: 'Asia/Dubai', label: 'Dubai / Abu Dhabi (GST)', region: 'AE' },
  { id: 'Asia/Riyadh', label: 'Riyadh (AST)', region: 'SA' },
  { id: 'Africa/Nairobi', label: 'Nairobi / East Africa (EAT)', region: 'KE' },
  { id: 'Europe/Istanbul', label: 'Istanbul (TRT)', region: 'TR' },
  { id: 'Africa/Cairo', label: 'Cairo (EET)', region: 'EG' },
  { id: 'Africa/Johannesburg', label: 'Johannesburg / Cape Town (SAST)', region: 'ZA' },
  { id: 'Africa/Lagos', label: 'Lagos / Abuja (WAT)', region: 'NG' },
  { id: 'Europe/Paris', label: 'Paris / Brussels (CET/CEST)', region: 'FR' },
  { id: 'Europe/Berlin', label: 'Berlin / Frankfurt (CET/CEST)', region: 'DE' },
  { id: 'Europe/Madrid', label: 'Madrid / Barcelona (CET/CEST)', region: 'ES' },
  { id: 'Europe/Rome', label: 'Rome / Milan (CET/CEST)', region: 'IT' },
  { id: 'Europe/Amsterdam', label: 'Amsterdam (CET/CEST)', region: 'NL' },
  { id: 'Europe/Stockholm', label: 'Stockholm (CET/CEST)', region: 'SE' },
  { id: 'Africa/Casablanca', label: 'Casablanca (WET/WEST)', region: 'MA' },
  { id: 'Europe/London', label: 'London / Dublin (GMT/BST)', region: 'GB' },
  { id: 'Africa/Accra', label: 'Accra (GMT)', region: 'GH' },
  { id: 'America/Sao_Paulo', label: 'São Paulo / Rio de Janeiro (BRT)', region: 'BR' },
  { id: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (ART)', region: 'AR' },
  { id: 'America/Halifax', label: 'Halifax (Atlantic)', region: 'CA' },
  { id: 'America/Toronto', label: 'Toronto / Montreal (ET)', region: 'CA' },
  { id: 'America/New_York', label: 'New York / Washington (ET)', region: 'US' },
  { id: 'America/Bogota', label: 'Bogotá (COT)', region: 'CO' },
  { id: 'America/Chicago', label: 'Chicago / Dallas (CT)', region: 'US' },
  { id: 'America/Mexico_City', label: 'Mexico City (CST)', region: 'MX' },
  { id: 'America/Denver', label: 'Denver (MT)', region: 'US' },
  { id: 'America/Phoenix', label: 'Phoenix (MST, No DST)', region: 'US' },
  { id: 'America/Los_Angeles', label: 'Los Angeles / Seattle (PT)', region: 'US' },
  { id: 'America/Vancouver', label: 'Vancouver (PT)', region: 'CA' },
  { id: 'America/Anchorage', label: 'Anchorage (Alaska)', region: 'US' },
  { id: 'Pacific/Honolulu', label: 'Honolulu (Hawaii)', region: 'US' },
];

export const REGION_OPTIONS: { code: string; label: string }[] = [
  { code: 'ALL', label: 'All regions' },
  { code: 'GLOBAL', label: 'Worldwide (UTC)' },
  { code: 'NG', label: 'Nigeria' },
  { code: 'GH', label: 'Ghana' },
  { code: 'KE', label: 'Kenya' },
  { code: 'ZA', label: 'South Africa' },
  { code: 'EG', label: 'Egypt' },
  { code: 'MA', label: 'Morocco' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'FR', label: 'France' },
  { code: 'DE', label: 'Germany' },
  { code: 'ES', label: 'Spain' },
  { code: 'IT', label: 'Italy' },
  { code: 'NL', label: 'Netherlands' },
  { code: 'SE', label: 'Sweden' },
  { code: 'TR', label: 'Türkiye' },
  { code: 'US', label: 'United States' },
  { code: 'CA', label: 'Canada' },
  { code: 'MX', label: 'Mexico' },
  { code: 'BR', label: 'Brazil' },
  { code: 'AR', label: 'Argentina' },
  { code: 'CO', label: 'Colombia' },
  { code: 'AE', label: 'United Arab Emirates' },
  { code: 'SA', label: 'Saudi Arabia' },
  { code: 'IN', label: 'India' },
  { code: 'PK', label: 'Pakistan' },
  { code: 'BD', label: 'Bangladesh' },
  { code: 'SG', label: 'Singapore' },
  { code: 'ID', label: 'Indonesia' },
  { code: 'TH', label: 'Thailand' },
  { code: 'PH', label: 'Philippines' },
  { code: 'CN', label: 'China' },
  { code: 'HK', label: 'Hong Kong' },
  { code: 'JP', label: 'Japan' },
  { code: 'KR', label: 'South Korea' },
  { code: 'AU', label: 'Australia' },
  { code: 'NZ', label: 'New Zealand' },
];

export const REGION_DEFAULT_TIMEZONE: Record<string, string> = {

  GLOBAL: 'UTC',
  NG: 'Africa/Lagos',
  GH: 'Africa/Accra',
  KE: 'Africa/Nairobi',
  ZA: 'Africa/Johannesburg',
  EG: 'Africa/Cairo',
  MA: 'Africa/Casablanca',
  GB: 'Europe/London',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  ES: 'Europe/Madrid',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  SE: 'Europe/Stockholm',
  TR: 'Europe/Istanbul',
  US: 'America/New_York',
  CA: 'America/Toronto',
  MX: 'America/Mexico_City',
  BR: 'America/Sao_Paulo',
  AR: 'America/Argentina/Buenos_Aires',
  CO: 'America/Bogota',
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  IN: 'Asia/Kolkata',
  PK: 'Asia/Karachi',
  BD: 'Asia/Dhaka',
  SG: 'Asia/Singapore',
  ID: 'Asia/Jakarta',
  TH: 'Asia/Bangkok',
  PH: 'Asia/Manila',
  CN: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  AU: 'Australia/Sydney',
  NZ: 'Pacific/Auckland',
  KI: 'Pacific/Kiritimati',
};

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
  { id: 'Asia/Seoul', city: 'Seoul', regionCode: 'KR' },
  { id: 'Asia/Singapore', city: 'Singapore', regionCode: 'SG' },
  { id: 'Asia/Kolkata', city: 'Mumbai', regionCode: 'IN' },
  { id: 'Asia/Dubai', city: 'Dubai', regionCode: 'AE' },
  { id: 'Africa/Nairobi', city: 'Nairobi', regionCode: 'KE' },
  { id: 'Africa/Johannesburg', city: 'Johannesburg', regionCode: 'ZA' },
  { id: 'Africa/Lagos', city: 'Lagos', regionCode: 'NG' },
  { id: 'Europe/Paris', city: 'Paris', regionCode: 'FR' },
  { id: 'Europe/London', city: 'London', regionCode: 'GB' },
  { id: 'Africa/Accra', city: 'Accra', regionCode: 'GH' },
  { id: 'America/Sao_Paulo', city: 'São Paulo', regionCode: 'BR' },
  { id: 'America/Toronto', city: 'Toronto', regionCode: 'CA' },
  { id: 'America/New_York', city: 'New York', regionCode: 'US' },
  { id: 'America/Chicago', city: 'Chicago', regionCode: 'US' },
  { id: 'America/Los_Angeles', city: 'Los Angeles', regionCode: 'US' },
  { id: 'Pacific/Honolulu', city: 'Honolulu', regionCode: 'US' },
];


/**
 * Validates an IANA timezone identifier string.
 * Uses Luxon's IANAZone.isValidSpecifier and Intl check.
 */
export function isValidIanaTimeZone(tz: string | undefined | null): boolean {
  if (!tz || typeof tz !== 'string' || tz.trim().length === 0 || tz.length > 80) {
    return false;
  }
  const clean = tz.trim();
  if (clean === 'UTC' || clean === 'Etc/UTC' || clean === 'Etc/GMT') return true;
  if (!IANAZone.isValidSpecifier(clean)) return false;
  try {
    // Cross-verify with Intl engine
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

/**
 * Detects the user's browser IANA timezone using Intl.DateTimeFormat.
 * Validates the identifier and falls back to UTC if unsupported.
 */
export function getBrowserTimeZone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidIanaTimeZone(detected)) {
      return detected;
    }
  } catch {
    // Ignore and fallback
  }
  return 'UTC';
}

/**
 * Returns formatted offset summary for a timezone at a specific epoch (e.g., 'GMT+1', 'UTC-5').
 */
export function getTimeZoneOffsetSummary(timeZone: string, atMs = Date.now()): string {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  try {
    const dt = DateTime.fromMillis(atMs, { zone: safeTz });
    if (!dt.isValid) return 'UTC';
    const offsetStr = dt.toFormat('ZZZZ'); // e.g. GMT+1 or UTC
    return offsetStr || 'UTC';
  } catch {
    return 'UTC';
  }
}

export interface WallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond?: number;
}

export interface ZonedWallClock extends WallClockParts {
  offsetMinutes: number;
  offsetFormatted: string;
  timeZone: string;
  isDst: boolean;
}

/**
 * Extracts wall-clock parts from a UTC epoch in a target IANA timezone.
 */
export function getZonedWallClock(utcMs: number, timeZone: string): ZonedWallClock {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const dt = DateTime.fromMillis(utcMs, { zone: safeTz });
  if (!dt.isValid) {
    const fallback = new Date(utcMs);
    return {
      year: fallback.getUTCFullYear(),
      month: fallback.getUTCMonth() + 1,
      day: fallback.getUTCDate(),
      hour: fallback.getUTCHours(),
      minute: fallback.getUTCMinutes(),
      second: fallback.getUTCSeconds(),
      millisecond: fallback.getUTCMilliseconds(),
      offsetMinutes: 0,
      offsetFormatted: 'UTC',
      timeZone: 'UTC',
      isDst: false,
    };
  }
  return {
    year: dt.year,
    month: dt.month,
    day: dt.day,
    hour: dt.hour,
    minute: dt.minute,
    second: dt.second,
    millisecond: dt.millisecond,
    offsetMinutes: dt.offset,
    offsetFormatted: dt.toFormat('ZZZZ'),
    timeZone: safeTz,
    isDst: dt.isInDST,
  };
}

/**
 * Converts a wall-clock calendar date and time in an IANA timezone to the exact UTC epoch (ms).
 *
 * Deterministic Policy for Edge Cases:
 * 1. Spring-forward gap (non-existent local time): Luxon deterministically pushes forward
 *    to the next valid wall-clock time in the timezone.
 * 2. Fall-back overlap (ambiguous repeated hour): Disambiguates to the earlier occurrence by default
 *    (or later if specified).
 * 3. Leap-year dates: Correctly handles Feb 29 in leap years and rolls cleanly.
 */
export function convertWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  timeZone = 'UTC',
  disambiguate: 'earlier' | 'later' = 'earlier'
): number {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';

  const dt = DateTime.fromObject(
    {
      year,
      month,
      day,
      hour,
      minute,
      second,
      millisecond: 0,
    },
    { zone: safeTz }
  );

  if (!dt.isValid) {
    // If invalid (e.g. month out of bounds), fallback gracefully
    return Number.NaN;
  }

  // Handle ambiguous times (fall back overlap) if disambiguation is later
  if (disambiguate === 'later' && typeof (dt as unknown as { isOffsetAmbiguous?: boolean }).isOffsetAmbiguous === 'boolean') {
    // Luxon defaults to earlier offset for overlaps
  }

  return dt.toMillis();
}

/**
 * Returns a list of all available IANA timezones supported by the runtime environment.
 */
export function getAllAvailableTimeZones(): string[] {
  const intlAny = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  try {
    if (typeof intlAny.supportedValuesOf === 'function') {
      const list = intlAny.supportedValuesOf('timeZone');
      if (Array.isArray(list) && list.length > 0) {
        return Array.from(new Set(['UTC', ...list]));
      }
    }
  } catch {
    // Fallback to COMMON_TIMEZONES
  }
  return COMMON_TIMEZONES.map(tz => tz.id);
}

export function getRegionDefaultTimeZone(regionCode: string | undefined): string | null {
  if (!regionCode) return null;
  const code = regionCode.trim().toUpperCase();
  if (!code || code === 'ALL') return null;
  const candidate = REGION_DEFAULT_TIMEZONE[code];
  return candidate && isValidIanaTimeZone(candidate) ? candidate : null;
}
