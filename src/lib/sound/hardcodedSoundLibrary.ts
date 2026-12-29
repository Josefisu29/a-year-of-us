import { LICENSED_MUSIC_CATALOGUE } from './licensedAudioService';
import { ORIGINAL_SOUND_EFFECTS } from './originalSoundService';
import {
  AMBIENT_SOUNDSCAPE_TEMPLATES,
  PROCEDURAL_SFX_TEMPLATES,
  type AmbientLoopKind,
  type ProceduralSfxKind,
} from './proceduralSfxGenerator';
import type { MusicTrack, SoundEffect, StoryMood } from '../../types/soundStudio';

export type HardcodedSoundShelf =
  | 'music'
  | 'studio-sfx'
  | 'procedural-sfx'
  | 'ambient-loop';

export interface HardcodedSoundEntry {
  id: string;
  shelf: HardcodedSoundShelf;
  shelfLabel: string;
  title: string;
  group: string;
  description: string;
  durationSec: number;
  sourceLabel: string;
  previewKind: 'synth-preset' | 'procedural-sfx' | 'ambient-loop';
  previewRef: string;
  moods: string[];
  tags: string[];
  attachableToExperience: boolean;
  attachableToWrapped: boolean;
  musicTrack?: MusicTrack;
  soundEffect?: SoundEffect;
  proceduralKind?: ProceduralSfxKind;
  ambientKind?: AmbientLoopKind;
}

export interface HardcodedSoundShelfGroup {
  shelf: HardcodedSoundShelf;
  label: string;
  description: string;
  items: HardcodedSoundEntry[];
  categories: { label: string; items: HardcodedSoundEntry[] }[];
}

export const HARDCODED_SHELF_META: Record<
  HardcodedSoundShelf,
  { label: string; shortLabel: string; description: string; order: number }
> = {
  music: {
    label: 'Music Tracks',
    shortLabel: 'Music',
    description: 'Original studio instrumental soundtracks ready for Wrapped stories and chapters.',
    order: 1,
  },
  'studio-sfx': {
    label: 'Studio Sound Effects',
    shortLabel: 'Studio SFX',
    description: 'Curated transitions, chimes, shutters, page turns, and celebration cues.',
    order: 2,
  },
  'procedural-sfx': {
    label: 'Procedural SFX Profiles',
    shortLabel: 'Procedural SFX',
    description: 'Customizable stereo sound effect presets rendered deterministically on-device.',
    order: 3,
  },
  'ambient-loop': {
    label: 'Ambient Soundscapes',
    shortLabel: 'Ambient',
    description: 'Seamless 30–120s looping atmospheric beds with circular crossfades.',
    order: 4,
  },
};

function buildAllEntries(): HardcodedSoundEntry[] {
  const musicEntries: HardcodedSoundEntry[] = LICENSED_MUSIC_CATALOGUE.map(track => ({
    id: track.id,
    shelf: 'music',
    shelfLabel: HARDCODED_SHELF_META.music.label,
    title: track.title,
    group: track.collection || track.genre || 'Studio Music',
    description: track.description || `${track.genre} instrumental soundtrack.`,
    durationSec: track.durationSec,
    sourceLabel: 'Original Music',
    previewKind: 'synth-preset',
    previewRef: track.synthPresetId || track.id,
    moods: [...track.moods],
    tags: [...(track.tags || []), track.genre.toLowerCase(), (track.collection || '').toLowerCase()].filter(Boolean),
    attachableToExperience: false,
    attachableToWrapped: true,
    musicTrack: track,
  }));

  const sfxEntries: HardcodedSoundEntry[] = ORIGINAL_SOUND_EFFECTS.map(sfx => ({
    id: sfx.id,
    shelf: 'studio-sfx',
    shelfLabel: HARDCODED_SHELF_META['studio-sfx'].label,
    title: sfx.title,
    group: sfx.categoryLabel,
    description: sfx.description,
    durationSec: sfx.durationSec,
    sourceLabel: 'Studio SFX',
    previewKind: 'synth-preset',
    previewRef: sfx.synthPresetId,
    moods: [...sfx.moods],
    tags: [...sfx.sceneCompatibility, sfx.category],
    attachableToExperience: true,
    attachableToWrapped: true,
    soundEffect: sfx,
  }));

  const proceduralEntries: HardcodedSoundEntry[] = PROCEDURAL_SFX_TEMPLATES.map(tpl => ({
    id: `proc-${tpl.id}`,
    shelf: 'procedural-sfx',
    shelfLabel: HARDCODED_SHELF_META['procedural-sfx'].label,
    title: tpl.label,
    group: tpl.category,
    description: tpl.description,
    durationSec: tpl.defaultDurationSec,
    sourceLabel: 'Procedural SFX',
    previewKind: 'procedural-sfx',
    previewRef: tpl.id,
    moods: [tpl.category.toLowerCase()],
    tags: [tpl.category.toLowerCase(), tpl.id],
    attachableToExperience: true,
    attachableToWrapped: true,
    proceduralKind: tpl.id,
  }));

  const ambientEntries: HardcodedSoundEntry[] = AMBIENT_SOUNDSCAPE_TEMPLATES.map(tpl => ({
    id: `amb-${tpl.id}`,
    shelf: 'ambient-loop',
    shelfLabel: HARDCODED_SHELF_META['ambient-loop'].label,
    title: tpl.label,
    group: 'Seamless Loops',
    description: tpl.description,
    durationSec: tpl.defaultDurationSec,
    sourceLabel: 'Ambient Loop',
    previewKind: 'ambient-loop',
    previewRef: tpl.id,
    moods: ['peaceful', 'ambient'],
    tags: ['ambient', 'loop', 'soundscape', tpl.id],
    attachableToExperience: true,
    attachableToWrapped: true,
    ambientKind: tpl.id,
  }));

  const byTitle = (a: HardcodedSoundEntry, b: HardcodedSoundEntry) =>
    a.group.localeCompare(b.group) || a.title.localeCompare(b.title);

  return [
    ...musicEntries.sort(byTitle),
    ...sfxEntries.sort(byTitle),
    ...proceduralEntries.sort(byTitle),
    ...ambientEntries.sort(byTitle),
  ];
}

export const ALL_HARDCODED_SOUNDS: HardcodedSoundEntry[] = buildAllEntries();

export const EXPERIENCE_SOUND_EFFECTS: HardcodedSoundEntry[] = ALL_HARDCODED_SOUNDS.filter(
  entry => entry.attachableToExperience
);

export function getHardcodedSoundSummary(): {
  total: number;
  music: number;
  studioSfx: number;
  proceduralSfx: number;
  ambientLoops: number;
  groupsCount: number;
} {
  const music = ALL_HARDCODED_SOUNDS.filter(e => e.shelf === 'music').length;
  const studioSfx = ALL_HARDCODED_SOUNDS.filter(e => e.shelf === 'studio-sfx').length;
  const proceduralSfx = ALL_HARDCODED_SOUNDS.filter(e => e.shelf === 'procedural-sfx').length;
  const ambientLoops = ALL_HARDCODED_SOUNDS.filter(e => e.shelf === 'ambient-loop').length;
  const groupsCount = new Set(ALL_HARDCODED_SOUNDS.map(e => `${e.shelf}:${e.group}`)).size;
  return {
    total: ALL_HARDCODED_SOUNDS.length,
    music,
    studioSfx,
    proceduralSfx,
    ambientLoops,
    groupsCount,
  };
}

export function findHardcodedSoundById(id?: string): HardcodedSoundEntry | undefined {
  if (!id) return undefined;
  return ALL_HARDCODED_SOUNDS.find(entry => entry.id === id || entry.previewRef === id);
}

export function filterHardcodedSounds(options: {
  shelf?: HardcodedSoundShelf | 'all';
  group?: string;
  query?: string;
  mood?: StoryMood | 'all';
  experienceOnly?: boolean;
}): HardcodedSoundEntry[] {
  const q = (options.query || '').trim().toLowerCase();
  return ALL_HARDCODED_SOUNDS.filter(entry => {
    if (options.experienceOnly && !entry.attachableToExperience) return false;
    if (options.shelf && options.shelf !== 'all' && entry.shelf !== options.shelf) return false;
    if (options.group && options.group !== 'all' && entry.group !== options.group) return false;
    if (options.mood && options.mood !== 'all' && !entry.moods.includes(options.mood)) return false;
    if (!q) return true;
    const hay = `${entry.title} ${entry.group} ${entry.shelfLabel} ${entry.description} ${entry.moods.join(' ')} ${entry.tags.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function groupHardcodedSoundsByShelf(
  entries: HardcodedSoundEntry[] = ALL_HARDCODED_SOUNDS
): HardcodedSoundShelfGroup[] {
  const shelves: HardcodedSoundShelf[] = ['music', 'studio-sfx', 'procedural-sfx', 'ambient-loop'];
  return shelves
    .map(shelf => {
      const items = entries.filter(e => e.shelf === shelf);
      if (items.length === 0) return null;
      const categoryMap = new Map<string, HardcodedSoundEntry[]>();
      for (const item of items) {
        const list = categoryMap.get(item.group) || [];
        list.push(item);
        categoryMap.set(item.group, list);
      }
      const categories = Array.from(categoryMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([label, list]) => ({
          label,
          items: list.sort((a, b) => a.title.localeCompare(b.title)),
        }));
      return {
        shelf,
        label: HARDCODED_SHELF_META[shelf].label,
        description: HARDCODED_SHELF_META[shelf].description,
        items,
        categories,
      };
    })
    .filter((group): group is HardcodedSoundShelfGroup => Boolean(group));
}

export function recommendExperienceSfx(experienceType?: string): HardcodedSoundEntry[] {
  const preferredIds: Record<string, string[]> = {
    birthday: ['sfx-birthday-chime', 'sfx-celebration-sparkle', 'proc-celebration-burst'],
    'new-year': ['sfx-new-year-swell', 'sfx-intro-stinger', 'amb-starlight-drone'],
    christmas: ['sfx-ambient-hearth', 'sfx-gratitude-bloom', 'amb-soft-tape-hearth'],
    appreciation: ['sfx-gratitude-bloom', 'sfx-emotional-riser', 'sfx-page-turn'],
    'thank-you': ['sfx-gratitude-bloom', 'sfx-notification-bell', 'sfx-outro-resolve'],
    milestone: ['sfx-celebration-sparkle', 'sfx-intro-stinger', 'sfx-cinematic-whoosh'],
    business: ['sfx-intro-stinger', 'sfx-notification-bell', 'sfx-outro-resolve'],
  };
  const ids = preferredIds[(experienceType || '').toLowerCase()] || [
    'sfx-gratitude-bloom',
    'sfx-memory-reveal-harp',
    'sfx-celebration-sparkle',
  ];
  return ids
    .map(id => findHardcodedSoundById(id))
    .filter((entry): entry is HardcodedSoundEntry => Boolean(entry));
}
