import type { UniversalAudioCandidate } from '../../types/universalAudio';

export interface MoodCinematicTagOption {
  id: string;
  label: string;
  group: 'cinematic' | 'mood';
  queryTerm: string;
  keywords: string[];
}

export const MOOD_CINEMATIC_TAGS: readonly MoodCinematicTagOption[] = [
  {
    id: 'cinematic',
    label: 'Cinematic',
    group: 'cinematic',
    queryTerm: 'cinematic orchestral',
    keywords: ['cinematic', 'orchestral', 'strings', 'score', 'film', 'epic', 'soundtrack', 'trailer', 'grand'],
  },
  {
    id: 'dramatic-swell',
    label: 'Dramatic Swell',
    group: 'cinematic',
    queryTerm: 'cinematic swell transition',
    keywords: ['swell', 'riser', 'transition', 'whoosh', 'reveal', 'impact', 'dramatic', 'boom', 'build'],
  },
  {
    id: 'emotional',
    label: 'Emotional',
    group: 'mood',
    queryTerm: 'emotional piano',
    keywords: ['emotional', 'heartfelt', 'piano', 'sentimental', 'touching', 'tender', 'ballad', 'acoustic', 'strings'],
  },
  {
    id: 'nostalgic',
    label: 'Nostalgic',
    group: 'mood',
    queryTerm: 'nostalgic warm lo-fi',
    keywords: ['nostalgic', 'warm', 'vintage', 'memory', 'lofi', 'lo-fi', 'polaroid', 'retro', 'sunset', 'golden'],
  },
  {
    id: 'celebration',
    label: 'Celebration',
    group: 'mood',
    queryTerm: 'celebration festive',
    keywords: ['celebration', 'festive', 'birthday', 'party', 'chime', 'confetti', 'joy', 'happy', 'upbeat', 'new year'],
  },
  {
    id: 'peaceful',
    label: 'Peaceful',
    group: 'mood',
    queryTerm: 'peaceful ambient',
    keywords: ['peaceful', 'calm', 'gentle', 'ambient', 'rain', 'soft', 'relaxing', 'dawn', 'still', 'serene'],
  },
  {
    id: 'uplifting',
    label: 'Uplifting',
    group: 'mood',
    queryTerm: 'uplifting inspirational',
    keywords: ['uplifting', 'inspirational', 'hopeful', 'bright', 'gratitude', 'soaring', 'positive', 'motivating'],
  },
] as const;

export function getMoodCinematicTagById(id: string): MoodCinematicTagOption | undefined {
  return MOOD_CINEMATIC_TAGS.find(t => t.id === id);
}

/**
 * Checks whether a candidate matches at least one of the selected mood/cinematic tag filters.
 * When no tags are active, returns true.
 */
export function matchesMoodCinematicTags(
  item: Pick<UniversalAudioCandidate, 'title' | 'creator' | 'description' | 'tags' | 'category'>,
  selectedTagIds: readonly string[]
): boolean {
  if (!selectedTagIds || selectedTagIds.length === 0) return true;
  const haystack = [
    item.title,
    item.creator,
    item.description || '',
    item.category,
    ...(item.tags || []),
  ]
    .join(' ')
    .toLowerCase();

  return selectedTagIds.some(tagId => {
    const option = getMoodCinematicTagById(tagId);
    if (!option) return false;
    return option.keywords.some(kw => haystack.includes(kw));
  });
}

/**
 * Builds an effective search query combining the user's typed query with active mood/cinematic
 * tag terms when the user hasn't typed their own text yet (or wants to search directly from tags).
 */
export function buildMoodEnhancedSearchQuery(rawQuery: string, selectedTagIds: readonly string[]): string {
  const trimmed = rawQuery.trim();
  if (trimmed) return trimmed;
  if (!selectedTagIds || selectedTagIds.length === 0) return '';
  const terms = selectedTagIds
    .map(id => getMoodCinematicTagById(id)?.queryTerm)
    .filter((t): t is string => Boolean(t));
  return terms.slice(0, 2).join(' ').trim();
}

/**
 * Generates a deterministic, natural-looking normalized bar height contour (0.20..1.0)
 * for an audio result card's mini waveform preview.
 */
export function generateMiniWaveformBars(seedId: string, barCount = 28): number[] {
  const count = Math.max(8, Math.min(64, Math.floor(barCount)));
  // FNV-1a 32-bit hash for deterministic per-track visual contour
  let hash = 2166136261;
  const input = seedId || 'default-audio-track';
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let state = hash >>> 0;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const pos = count > 1 ? i / (count - 1) : 0.5;
    // Gentle musical envelope so edges taper naturally while middle swells dynamically
    const envelope = 0.45 + 0.55 * Math.sin(pos * Math.PI);
    const rhythm = 0.72 + 0.28 * Math.sin(pos * Math.PI * (3 + (hash % 4)) + (hash % 7));
    const jitter = 0.35 + nextRand() * 0.65;
    const raw = envelope * rhythm * jitter;
    const clamped = Math.max(0.2, Math.min(1, Number((0.18 + raw * 0.82).toFixed(3))));
    bars.push(clamped);
  }
  return bars;
}
