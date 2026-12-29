import type { Experience } from '../../data/seed';
import type { AudioSearchResult } from '../../audio/contracts/audio.types';
import type { AudioAsset } from '../../types/soundStudio';
import {
  filterHardcodedSounds,
  findHardcodedSoundById,
  type HardcodedSoundEntry,
} from './hardcodedSoundLibrary';
import { isSafePublicAudioUrl } from '../sharing';

export type ExperienceBgTrackSource = 'hardcoded' | 'user-audio' | 'online';

export interface ExperienceBgTrackOption {
  value: string;
  id: string;
  source: ExperienceBgTrackSource;
  title: string;
  group: 'music' | 'ambient' | 'user' | 'online';
  groupLabel: string;
  durationSec?: number;
}

export interface ExperienceBgTrackSelection {
  backgroundTrackId?: string;
  backgroundTrackSource?: ExperienceBgTrackSource;
  backgroundTrackTitle?: string;
  backgroundTrackVolume?: number;
  backgroundTrackFade?: boolean;
  backgroundTrackAutoplay?: boolean;
  backgroundTrackUrl?: string;
  backgroundTrackProvider?: 'openverse' | 'wikimedia';
  backgroundTrackAttribution?: string;
  backgroundTrackLicenceName?: string;
}

export function clampAudioVolume(volume: number | undefined, fallback = 0.48): number {
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return fallback;
  return Math.max(0.1, Math.min(1, Math.round(volume * 100) / 100));
}

export function buildExperienceBgTrackValue(
  source?: ExperienceBgTrackSource,
  id?: string
): string {
  if (!id) return '';
  return `${source || 'hardcoded'}:${id}`;
}

export function getExperienceBgTrackOptions(
  userAudioAssets: AudioAsset[] = []
): {
  music: ExperienceBgTrackOption[];
  ambient: ExperienceBgTrackOption[];
  user: ExperienceBgTrackOption[];
  all: ExperienceBgTrackOption[];
} {
  const musicEntries = filterHardcodedSounds({ shelf: 'music' });
  const ambientEntries = filterHardcodedSounds({ shelf: 'ambient-loop' });

  const toHardcodedOption = (
    entry: HardcodedSoundEntry,
    group: 'music' | 'ambient',
    groupLabel: string
  ): ExperienceBgTrackOption => ({
    value: buildExperienceBgTrackValue('hardcoded', entry.id),
    id: entry.id,
    source: 'hardcoded',
    title: entry.title,
    group,
    groupLabel,
    durationSec: entry.durationSec,
  });

  const music = musicEntries.map(e => toHardcodedOption(e, 'music', 'TechSpace Studio Music'));
  const ambient = ambientEntries.map(e => toHardcodedOption(e, 'ambient', 'Ambient Soundscapes'));
  const user: ExperienceBgTrackOption[] = userAudioAssets
    .filter(a => Boolean(a && a.id))
    .map(asset => ({
      value: buildExperienceBgTrackValue('user-audio', asset.id),
      id: asset.id,
      source: 'user-audio',
      title: asset.title || asset.fileName || 'Local Audio',
      group: 'user',
      groupLabel: 'My Audio (This Device)',
      durationSec: asset.durationSec,
    }));

  return {
    music,
    ambient,
    user,
    all: [...music, ...ambient, ...user],
  };
}

export function parseExperienceBgTrackSelection(
  rawValue: string,
  userAudioAssets: AudioAsset[] = [],
  existing?: Pick<
    Experience,
    | 'backgroundTrackId'
    | 'backgroundTrackSource'
    | 'backgroundTrackTitle'
    | 'backgroundTrackVolume'
    | 'backgroundTrackFade'
    | 'backgroundTrackAutoplay'
    | 'backgroundTrackUrl'
    | 'backgroundTrackProvider'
    | 'backgroundTrackAttribution'
    | 'backgroundTrackLicenceName'
  >
): ExperienceBgTrackSelection {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) {
    return {
      backgroundTrackId: undefined,
      backgroundTrackSource: undefined,
      backgroundTrackTitle: undefined,
      backgroundTrackVolume: undefined,
      backgroundTrackFade: undefined,
      backgroundTrackAutoplay: undefined,
      backgroundTrackUrl: undefined,
      backgroundTrackProvider: undefined,
      backgroundTrackAttribution: undefined,
      backgroundTrackLicenceName: undefined,
    };
  }

  const sepIdx = trimmed.indexOf(':');
  const rawSource = sepIdx > 0 ? trimmed.slice(0, sepIdx) : 'hardcoded';
  const id = sepIdx > 0 ? trimmed.slice(sepIdx + 1) : trimmed;
  if (!id) {
    return parseExperienceBgTrackSelection('');
  }

  if (rawSource === 'online') {
    if (existing?.backgroundTrackSource === 'online' && existing.backgroundTrackId === id) {
      return {
        backgroundTrackId: existing.backgroundTrackId,
        backgroundTrackSource: 'online',
        backgroundTrackTitle: existing.backgroundTrackTitle,
        backgroundTrackVolume: clampAudioVolume(existing.backgroundTrackVolume, 0.48),
        backgroundTrackFade: existing.backgroundTrackFade ?? true,
        backgroundTrackAutoplay: existing.backgroundTrackAutoplay ?? false,
        backgroundTrackUrl: existing.backgroundTrackUrl,
        backgroundTrackProvider: existing.backgroundTrackProvider,
        backgroundTrackAttribution: existing.backgroundTrackAttribution,
        backgroundTrackLicenceName: existing.backgroundTrackLicenceName,
      };
    }
    return parseExperienceBgTrackSelection('');
  }

  if (rawSource === 'user-audio') {
    const localAsset = userAudioAssets.find(a => a.id === id);
    if (!localAsset) return parseExperienceBgTrackSelection('');
    return {
      backgroundTrackId: localAsset.id,
      backgroundTrackSource: 'user-audio',
      backgroundTrackTitle: localAsset.title || localAsset.fileName || 'My Audio',
      backgroundTrackVolume: clampAudioVolume(existing?.backgroundTrackVolume, 0.48),
      backgroundTrackFade: existing?.backgroundTrackFade ?? true,
      backgroundTrackAutoplay: existing?.backgroundTrackAutoplay ?? false,
      backgroundTrackUrl: undefined,
      backgroundTrackProvider: undefined,
      backgroundTrackAttribution: undefined,
      backgroundTrackLicenceName: undefined,
    };
  }

  const hardcoded = findHardcodedSoundById(id);
  if (!hardcoded) return parseExperienceBgTrackSelection('');

  return {
    backgroundTrackId: hardcoded.id,
    backgroundTrackSource: 'hardcoded',
    backgroundTrackTitle: hardcoded.title,
    backgroundTrackVolume: clampAudioVolume(existing?.backgroundTrackVolume, 0.48),
    backgroundTrackFade: existing?.backgroundTrackFade ?? true,
    backgroundTrackAutoplay: existing?.backgroundTrackAutoplay ?? false,
    backgroundTrackUrl: undefined,
    backgroundTrackProvider: undefined,
    backgroundTrackAttribution: undefined,
    backgroundTrackLicenceName: undefined,
  };
}

export function applyExperienceBgTrack(
  experience: Experience,
  rawValue: string,
  userAudioAssets: AudioAsset[] = []
): Experience {
  const selection = parseExperienceBgTrackSelection(rawValue, userAudioAssets, experience);
  return {
    ...experience,
    ...selection,
  };
}

export function applyExperienceOnlineBgTrack(
  experience: Experience,
  item: AudioSearchResult
): Experience {
  const url = item.streamUrl || item.previewUrl || '';
  if (!isSafePublicAudioUrl(url)) {
    throw new Error('Selected online audio item does not have a valid HTTPS playback URL.');
  }
  const provider: 'openverse' | 'wikimedia' =
    item.providerId === 'wikimedia' ? 'wikimedia' : 'openverse';
  const attribution =
    item.licence.attributionText ||
    `“${item.title}” by ${item.creator} (${item.licence.name}) via ${item.providerLabel}`;
  return {
    ...experience,
    backgroundTrackId: `${provider}-${item.id}`,
    backgroundTrackSource: 'online',
    backgroundTrackTitle: item.title,
    backgroundTrackVolume: clampAudioVolume(experience.backgroundTrackVolume, 0.48),
    backgroundTrackFade: experience.backgroundTrackFade ?? true,
    backgroundTrackAutoplay: experience.backgroundTrackAutoplay ?? false,
    backgroundTrackUrl: url,
    backgroundTrackProvider: provider,
    backgroundTrackAttribution: attribution.slice(0, 300),
    backgroundTrackLicenceName: item.licence.name,
  };
}

export function updateExperienceBgAudioSettings(
  experience: Experience,
  patch: {
    volume?: number;
    fade?: boolean;
    autoplay?: boolean;
  }
): Experience {
  return {
    ...experience,
    backgroundTrackVolume:
      patch.volume !== undefined
        ? clampAudioVolume(patch.volume, experience.backgroundTrackVolume ?? 0.48)
        : experience.backgroundTrackVolume,
    backgroundTrackFade:
      patch.fade !== undefined ? patch.fade : experience.backgroundTrackFade,
    backgroundTrackAutoplay:
      patch.autoplay !== undefined ? patch.autoplay : experience.backgroundTrackAutoplay,
  };
}

/**
 * Smoothly ramps an HTMLAudioElement's volume over `durationMs` (for fade-in / fade-out).
 * Returns a cancel function so overlapping ramps never fight each other.
 */
export function rampAudioElementVolume(
  audio: HTMLAudioElement,
  fromVolume: number,
  toVolume: number,
  durationMs: number,
  onDone?: () => void
): () => void {
  const startVol = Math.max(0, Math.min(1, fromVolume));
  const endVol = Math.max(0, Math.min(1, toVolume));
  if (durationMs <= 16 || typeof window === 'undefined') {
    audio.volume = endVol;
    onDone?.();
    return () => {};
  }
  let rafId = 0;
  let cancelled = false;
  const startTime = performance.now();
  audio.volume = startVol;

  const step = (now: number) => {
    if (cancelled) return;
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 2);
    audio.volume = Math.max(0, Math.min(1, startVol + (endVol - startVol) * eased));
    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      onDone?.();
    }
  };
  rafId = window.requestAnimationFrame(step);
  return () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
  };
}
