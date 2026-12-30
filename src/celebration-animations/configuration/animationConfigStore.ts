import { getAdminSessionToken } from '../../lib/countdowns/countdownClient';
import { emitLocalSyncSignal } from '../../lib/countdowns/countdownRealtime';
import { createInitialPublishedConfig } from '../presets/choreographyPresets';
import type {
  MotionPreference,
  PerformanceProfile,
  PublishedAnimationConfig,
} from '../core/types';

const USER_MOTION_PREFS_KEY = 'ayou_celebration_motion_prefs_v1';
const PUBLISHED_CACHE_KEY = 'ayou_celebration_published_config_v1';
const ADMIN_DRAFT_KEY = 'ayou_celebration_admin_draft_v1';

export interface UserMotionPreferences {
  motionPreference: MotionPreference;
  performanceProfile: PerformanceProfile;
  enableOptionalSound: boolean;
}

export function detectDefaultMotionPreferences(): UserMotionPreferences {
  let prefersReduced = false;
  let lowHardware = false;
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    if (typeof navigator !== 'undefined') {
      const cores = (navigator as { hardwareConcurrency?: number }).hardwareConcurrency;
      const mem = (navigator as { deviceMemory?: number }).deviceMemory;
      if ((typeof cores === 'number' && cores <= 2) || (typeof mem === 'number' && mem <= 2)) {
        lowHardware = true;
      }
    }
  } catch {
    // defaults apply
  }
  return {
    motionPreference: prefersReduced ? 'reduced' : 'full',
    performanceProfile: lowHardware ? 'low' : 'balanced',
    enableOptionalSound: false,
  };
}

export function loadUserMotionPreferences(): UserMotionPreferences {
  const defaults = detectDefaultMotionPreferences();
  try {
    const raw = window.localStorage.getItem(USER_MOTION_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UserMotionPreferences>;
    return {
      motionPreference:
        parsed.motionPreference === 'full' ||
        parsed.motionPreference === 'reduced' ||
        parsed.motionPreference === 'minimal' ||
        parsed.motionPreference === 'paused'
          ? parsed.motionPreference
          : defaults.motionPreference,
      performanceProfile:
        parsed.performanceProfile === 'low' ||
        parsed.performanceProfile === 'balanced' ||
        parsed.performanceProfile === 'high'
          ? parsed.performanceProfile
          : defaults.performanceProfile,
      enableOptionalSound:
        typeof parsed.enableOptionalSound === 'boolean'
          ? parsed.enableOptionalSound
          : defaults.enableOptionalSound,
    };
  } catch {
    return defaults;
  }
}

export function saveUserMotionPreferences(prefs: UserMotionPreferences): void {
  try {
    window.localStorage.setItem(USER_MOTION_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadCachedPublishedAnimationConfig(): PublishedAnimationConfig {
  try {
    const raw = window.localStorage.getItem(PUBLISHED_CACHE_KEY);
    if (!raw) return createInitialPublishedConfig();
    const parsed = JSON.parse(raw) as Partial<PublishedAnimationConfig>;
    if (!Array.isArray(parsed.presets) || parsed.presets.length === 0) {
      return createInitialPublishedConfig();
    }
    return {
      presets: parsed.presets,
      assignments: parsed.assignments && typeof parsed.assignments === 'object' ? parsed.assignments : {},
      disabledGlobalIds: Array.isArray(parsed.disabledGlobalIds) ? parsed.disabledGlobalIds : [],
      publishedAt: typeof parsed.publishedAt === 'string' ? parsed.publishedAt : null,
      publishedBy: typeof parsed.publishedBy === 'string' ? parsed.publishedBy : undefined,
    };
  } catch {
    return createInitialPublishedConfig();
  }
}

export function saveCachedPublishedAnimationConfig(config: PublishedAnimationConfig): void {
  try {
    window.localStorage.setItem(PUBLISHED_CACHE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function loadAdminDraftAnimationConfig(fallback: PublishedAnimationConfig): PublishedAnimationConfig {
  try {
    const raw = window.localStorage.getItem(ADMIN_DRAFT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PublishedAnimationConfig>;
    if (!Array.isArray(parsed.presets) || parsed.presets.length === 0) return fallback;
    return {
      presets: parsed.presets,
      assignments: parsed.assignments && typeof parsed.assignments === 'object' ? parsed.assignments : {},
      disabledGlobalIds: Array.isArray(parsed.disabledGlobalIds) ? parsed.disabledGlobalIds : [],
      publishedAt: typeof parsed.publishedAt === 'string' ? parsed.publishedAt : null,
      publishedBy: typeof parsed.publishedBy === 'string' ? parsed.publishedBy : undefined,
    };
  } catch {
    return fallback;
  }
}

export function saveAdminDraftAnimationConfig(draft: PublishedAnimationConfig): void {
  try {
    window.localStorage.setItem(ADMIN_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

export function clearAdminDraftAnimationConfig(): void {
  try {
    window.localStorage.removeItem(ADMIN_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export async function fetchPublishedAnimationConfig(): Promise<PublishedAnimationConfig> {
  try {
    const res = await fetch('/api/countdowns/animations/config', { cache: 'no-store' });
    if (!res.ok) return loadCachedPublishedAnimationConfig();
    const data = (await res.json()) as { config?: PublishedAnimationConfig };
    if (data.config && Array.isArray(data.config.presets) && data.config.presets.length > 0) {
      saveCachedPublishedAnimationConfig(data.config);
      return data.config;
    }
    return loadCachedPublishedAnimationConfig();
  } catch {
    return loadCachedPublishedAnimationConfig();
  }
}

export async function publishAdminAnimationConfig(
  draft: PublishedAnimationConfig
): Promise<PublishedAnimationConfig> {
  const token = getAdminSessionToken();
  if (!token) {
    throw new Error('Administrator session is required to publish motion configurations.');
  }
  const res = await fetch('/api/countdowns/admin/animations/config', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ config: draft }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    config?: PublishedAnimationConfig;
    error?: string;
  };
  if (!res.ok || !data.config) {
    throw new Error(data.error || `Failed to publish motion configuration (${res.status}).`);
  }
  saveCachedPublishedAnimationConfig(data.config);
  clearAdminDraftAnimationConfig();
  emitLocalSyncSignal({ kind: 'animations-updated', config: data.config }, { broadcast: false });
  return data.config;
}
