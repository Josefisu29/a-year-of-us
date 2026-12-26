import type { AudioAsset, MusicTrack, SceneSoundCue, SoundtrackSelection, StoryMood } from '../../types/soundStudio';
import { canUseInWrappedStory } from './audioRightsService';

export function createSoundtrackFromLicensedTrack(
  track: MusicTrack,
  existing?: SoundtrackSelection,
  mood?: StoryMood
): SoundtrackSelection {
  const rights = canUseInWrappedStory(track);
  if (!rights.allowed) {
    throw new Error(rights.reason || 'This track is not licensed for Wrapped stories.');
  }
  const duration = Math.max(1, track.durationSec || 20);
  return {
    trackId: track.id,
    source: 'licensed-catalogue',
    title: track.title,
    artist: track.artist,
    mood: mood || track.moods[0] || existing?.mood,
    synthPresetId: track.synthPresetId,
    durationSec: duration,
    trimStartSec: 0,
    trimEndSec: duration,
    startOffsetSec: existing?.startOffsetSec ?? 0,
    volume: existing?.volume ?? 0.68,
    fadeInSec: existing?.fadeInSec ?? 1.2,
    fadeOutSec: existing?.fadeOutSec ?? 1.8,
    loop: existing?.loop ?? true,
    narrationAssetId: existing?.narrationAssetId,
    narrationTitle: existing?.narrationTitle,
    narrationVolume: existing?.narrationVolume ?? 0.95,
    musicDuckingVolume: existing?.musicDuckingVolume ?? 0.28,
    sceneCues: existing?.sceneCues || [],
    licenceSummary: track.licence.summary,
    attributionText: track.licence.rights.attributionText,
    rightsVerified: true,
  };
}

export function createSoundtrackFromUserAudio(
  asset: AudioAsset,
  existing?: SoundtrackSelection,
  mood?: StoryMood
): SoundtrackSelection {
  const rights = canUseInWrappedStory(asset);
  if (!rights.allowed) {
    throw new Error(rights.reason || 'Confirm your usage rights in My Audio before attaching this track to a story.');
  }
  const duration = Math.max(1, asset.durationSec || 20);
  return {
    trackId: asset.id,
    source: asset.source,
    title: asset.title,
    artist: asset.artist,
    mood: mood || existing?.mood,
    mediaBlobId: asset.mediaBlobId,
    durationSec: duration,
    trimStartSec: 0,
    trimEndSec: duration,
    startOffsetSec: existing?.startOffsetSec ?? 0,
    volume: existing?.volume ?? 0.72,
    fadeInSec: existing?.fadeInSec ?? 1.0,
    fadeOutSec: existing?.fadeOutSec ?? 1.5,
    loop: existing?.loop ?? true,
    narrationAssetId: existing?.narrationAssetId,
    narrationTitle: existing?.narrationTitle,
    narrationVolume: existing?.narrationVolume ?? 0.95,
    musicDuckingVolume: existing?.musicDuckingVolume ?? 0.28,
    sceneCues: existing?.sceneCues || [],
    licenceSummary: asset.licence.summary,
    attributionText: asset.licence.rights.attributionText,
    rightsVerified: asset.userRightsConfirmed || asset.source === 'original-sound',
  };
}

export function clampSoundtrackPatch(
  current: SoundtrackSelection,
  patch: Partial<SoundtrackSelection>
): SoundtrackSelection {
  const next: SoundtrackSelection = { ...current, ...patch };
  const maxDur = Math.max(1, next.durationSec || 20);
  next.trimStartSec = Math.max(0, Math.min(maxDur - 0.5, Number(next.trimStartSec) || 0));
  next.trimEndSec = Math.max(next.trimStartSec + 0.5, Math.min(maxDur, Number(next.trimEndSec) || maxDur));
  next.startOffsetSec = Math.max(0, Math.min(60, Number(next.startOffsetSec) || 0));
  next.volume = Math.max(0, Math.min(1, Number(next.volume)));
  next.narrationVolume = Math.max(0, Math.min(1, Number(next.narrationVolume)));
  next.musicDuckingVolume = Math.max(0, Math.min(1, Number(next.musicDuckingVolume)));
  const span = Math.max(0.5, next.trimEndSec - next.trimStartSec);
  next.fadeInSec = Math.max(0, Math.min(Math.min(5, span / 2), Number(next.fadeInSec) || 0));
  next.fadeOutSec = Math.max(0, Math.min(Math.min(5, span / 2), Number(next.fadeOutSec) || 0));
  return next;
}

export function upsertSceneSoundCue(
  cues: SceneSoundCue[],
  sceneId: string,
  soundEffectId: string | null,
  volume = 0.75
): SceneSoundCue[] {
  const filtered = cues.filter(c => c.sceneId !== sceneId);
  if (!soundEffectId) return filtered;
  return [
    ...filtered,
    {
      sceneId,
      soundEffectId,
      volume: Math.max(0, Math.min(1, volume)),
      offsetSec: 0,
    },
  ];
}
