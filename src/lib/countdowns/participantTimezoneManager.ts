import { useEffect, useState } from 'react';

import { getBrowserTimeZone, isValidIanaTimeZone } from './timezoneService';

export interface ParticipantTimezoneRecord {
  timeZone: string;
  deviceTimeZone: string;
  source: 'detected' | 'manual';
  updatedAt: string;
}

const STORAGE_KEY = 'ayou_participant_timezone_pref';
const LEGACY_STORAGE_KEY = 'ayou_user_timezone';

let inMemoryPreference: ParticipantTimezoneRecord | null = null;
const listeners = new Set<(pref: ParticipantTimezoneRecord) => void>();

function readStorage(): ParticipantTimezoneRecord | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return inMemoryPreference;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ParticipantTimezoneRecord>;
      if (parsed.timeZone && isValidIanaTimeZone(parsed.timeZone)) {
        return {
          timeZone: parsed.timeZone,
          deviceTimeZone: isValidIanaTimeZone(parsed.deviceTimeZone) ? parsed.deviceTimeZone! : getBrowserTimeZone(),
          source: parsed.source === 'manual' ? 'manual' : 'detected',
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    }

    // Check legacy migration
    const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy && isValidIanaTimeZone(legacy)) {
      const rec: ParticipantTimezoneRecord = {
        timeZone: legacy,
        deviceTimeZone: getBrowserTimeZone(),
        source: 'manual',
        updatedAt: new Date().toISOString(),
      };
      writeStorage(rec);
      return rec;
    }
  } catch {
    // Ignore storage parse errors
  }
  return null;
}

function writeStorage(record: ParticipantTimezoneRecord): void {
  inMemoryPreference = record;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore quota errors
    }
  }
  for (const listener of Array.from(listeners)) {
    try {
      listener(record);
    } catch {
      // Isolate listener error
    }
  }
}

/**
 * Returns the participant's saved timezone preference, initializing on first use
 * from browser detection if no preference has been saved yet.
 * Never silently overwrites an existing manual preference on reopen.
 */
export function getParticipantTimezonePreference(): ParticipantTimezoneRecord {
  const currentDevice = getBrowserTimeZone();
  const existing = inMemoryPreference || readStorage();
  if (existing) {
    inMemoryPreference = {
      ...existing,
      deviceTimeZone: currentDevice,
    };
    return inMemoryPreference;
  }

  // First use initialization: detect, validate, and store
  const initial: ParticipantTimezoneRecord = {
    timeZone: currentDevice,
    deviceTimeZone: currentDevice,
    source: 'detected',
    updatedAt: new Date().toISOString(),
  };
  writeStorage(initial);
  return initial;
}

/**
 * Explicitly sets and persists the participant's preferred IANA timezone.
 */
export function setParticipantPreferredTimeZone(
  timeZone: string,
  source: 'manual' | 'detected' = 'manual'
): ParticipantTimezoneRecord {
  const cleanTz = timeZone.trim();
  const safeTz = isValidIanaTimeZone(cleanTz) ? cleanTz : getBrowserTimeZone();
  const deviceTz = getBrowserTimeZone();
  const record: ParticipantTimezoneRecord = {
    timeZone: safeTz,
    deviceTimeZone: deviceTz,
    source,
    updatedAt: new Date().toISOString(),
  };
  writeStorage(record);
  return record;
}

/**
 * Resets the participant's timezone preference back to their physical device's current timezone.
 */
export function resetToDeviceTimeZone(): ParticipantTimezoneRecord {
  const currentDevice = getBrowserTimeZone();
  return setParticipantPreferredTimeZone(currentDevice, 'detected');
}

/**
 * Subscribes to participant timezone changes across components and storage events.
 */
export function subscribeParticipantTimeZone(
  listener: (pref: ParticipantTimezoneRecord) => void
): () => void {
  listeners.add(listener);

  if (typeof window !== 'undefined' && listeners.size === 1) {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed && isValidIanaTimeZone(parsed.timeZone)) {
            inMemoryPreference = parsed;
            for (const l of Array.from(listeners)) l(parsed);
          }
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    listeners.delete(listener);
  };
}

/**
 * React hook that binds components reactively to the participant's persistent IANA timezone preference.
 */
export function useParticipantTimeZone(): {
  timeZone: string;
  source: 'detected' | 'manual';
  deviceTimeZone: string;
  isDevice: boolean;
  setTimeZone: (tz: string) => void;
  resetToDevice: () => void;
} {
  const [pref, setPref] = useState<ParticipantTimezoneRecord>(() => getParticipantTimezonePreference());

  useEffect(() => {
    return subscribeParticipantTimeZone(updated => {
      setPref(updated);
    });
  }, []);

  return {
    timeZone: pref.timeZone,
    source: pref.source,
    deviceTimeZone: pref.deviceTimeZone,
    isDevice: pref.timeZone === pref.deviceTimeZone,
    setTimeZone: (tz: string) => {
      const rec = setParticipantPreferredTimeZone(tz, 'manual');
      setPref(rec);
    },
    resetToDevice: () => {
      const rec = resetToDeviceTimeZone();
      setPref(rec);
    },
  };
}
