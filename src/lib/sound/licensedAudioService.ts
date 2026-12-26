import type { AudioLicence, MusicTrack, StoryMood } from '../../types/soundStudio';
import { getSynthPresetDuration } from './audioSynthEngine';

export const STORY_MOODS: { id: StoryMood; label: string; description: string }[] = [
  { id: 'emotional', label: 'Emotional', description: 'Warm piano and reflective strings for heartfelt chapters.' },
  { id: 'nostalgic', label: 'Nostalgic', description: 'Soft vintage keys for looking back at favourite moments.' },
  { id: 'happy', label: 'Happy', description: 'Bright acoustic textures for light, joyful memories.' },
  { id: 'romantic', label: 'Romantic', description: 'Intimate, unhurried melodies for shared love stories.' },
  { id: 'inspirational', label: 'Inspirational', description: 'Rising harmonies for milestones and proud achievements.' },
  { id: 'cinematic', label: 'Cinematic', description: 'Expansive themes for widescreen year-in-review films.' },
  { id: 'peaceful', label: 'Peaceful', description: 'Quiet, restorative instrumentals for gentle reflection.' },
  { id: 'celebration', label: 'Celebration', description: 'Uplifting chimes and rhythms for birthdays and toasts.' },
  { id: 'friendship', label: 'Friendship', description: 'Playful, sunlit grooves for best friends and circles.' },
  { id: 'family', label: 'Family', description: 'Home-warm Rhodes and acoustic motifs for family albums.' },
  { id: 'gratitude', label: 'Gratitude', description: 'Tender accompaniment for thank-you notes and letters.' },
  { id: 'new-year', label: 'New Year', description: 'Hopeful overtures welcoming the next chapter.' },
];

function makeOriginalLicence(code: string, title: string, collection: string): AudioLicence {
  return {
    licenceId: `ayou-lic-${code}`,
    provider: 'The TechSpace Original Sound Library',
    reference: `TTS-AYOU-${code.toUpperCase()}`,
    permittedTerritories: ['GLOBAL'],
    summary: `Original in-house composition ("${title}") from the ${collection} collection. Verified for A Year of Us in-app playback, Wrapped soundtrack sync, and user-generated video export worldwide.`,
    rights: {
      websitePlayback: true,
      audiovisualSync: true,
      download: false,
      socialSharing: true,
      userGeneratedExport: true,
      attributionRequired: true,
      attributionText: `Music: "${title}" — The TechSpace Studio (A Year of Us Original)`,
      commercialRestrictions: 'Permitted for personal, family, community, and A Year of Us creator recaps. Standalone resale or redistribution of raw audio files is not permitted.',
      explicitContent: false,
      verificationStatus: 'verified',
    },
  };
}

export const LICENSED_MUSIC_CATALOGUE: MusicTrack[] = [
  {
    id: 'lic-golden-december',
    title: 'Golden December',
    artist: 'The TechSpace Studio',
    collection: 'Editorial Piano',
    genre: 'Acoustic Piano',
    moods: ['emotional', 'gratitude', 'nostalgic'],
    durationSec: getSynthPresetDuration('track-golden-december') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 84,
    seasonalTag: 'Year-End',
    tags: ['piano', 'warm', 'year-in-review', 'reflective'],
    synthPresetId: 'track-golden-december',
    description: 'Unhurried felt-piano chords built for opening chapters and quiet gratitude scenes.',
    licence: makeOriginalLicence('001', 'Golden December', 'Editorial Piano'),
  },
  {
    id: 'lic-lagos-sunset',
    title: 'Lagos Sunset Veranda',
    artist: 'The TechSpace Studio',
    collection: 'Nigerian Vibes',
    genre: 'Afro-Acoustic',
    moods: ['happy', 'friendship', 'celebration'],
    durationSec: getSynthPresetDuration('track-lagos-sunset') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 102,
    seasonalTag: 'Detty December',
    tags: ['nigeria', 'afro-acoustic', 'kalimba', 'warm', 'groove'],
    synthPresetId: 'track-lagos-sunset',
    description: 'Sunlit kalimba plucks and gentle shaker percussion inspired by warm Lagos evenings.',
    licence: makeOriginalLicence('002', 'Lagos Sunset Veranda', 'Nigerian Vibes'),
  },
  {
    id: 'lic-midnight-confetti',
    title: 'Midnight Confetti',
    artist: 'The TechSpace Studio',
    collection: 'Celebration Series',
    genre: 'Festive Pop Instrumental',
    moods: ['celebration', 'new-year', 'happy'],
    durationSec: getSynthPresetDuration('track-midnight-confetti') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 112,
    seasonalTag: 'New Year',
    tags: ['celebration', 'birthday', 'new-year', 'bright'],
    synthPresetId: 'track-midnight-confetti',
    description: 'Sparkling bell chords and festive claps made for birthdays, milestones, and countdowns.',
    licence: makeOriginalLicence('003', 'Midnight Confetti', 'Celebration Series'),
  },
  {
    id: 'lic-letters-by-window',
    title: 'Letters by the Window',
    artist: 'The TechSpace Studio',
    collection: 'Cinematic Stories',
    genre: 'Chamber Strings',
    moods: ['emotional', 'cinematic', 'peaceful'],
    durationSec: getSynthPresetDuration('track-letters-by-window') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 74,
    seasonalTag: 'All Seasons',
    tags: ['strings', 'cinematic', 'letters', 'deep'],
    synthPresetId: 'track-letters-by-window',
    description: 'Tender sustained strings with subtle melodic swells for personal letters and milestones.',
    licence: makeOriginalLicence('004', 'Letters by the Window', 'Cinematic Stories'),
  },
  {
    id: 'lic-sunday-veranda',
    title: 'Sunday Table & Laughter',
    artist: 'The TechSpace Studio',
    collection: 'Family Memories',
    genre: 'Warm Rhodes',
    moods: ['family', 'gratitude', 'happy'],
    durationSec: getSynthPresetDuration('track-sunday-veranda') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 90,
    seasonalTag: 'Family Gathering',
    tags: ['family', 'rhodes', 'cozy', 'home'],
    synthPresetId: 'track-sunday-veranda',
    description: 'Gentle Rhodes chords with a soft pulse tailored for family photo albums and shared meals.',
    licence: makeOriginalLicence('005', 'Sunday Table & Laughter', 'Family Memories'),
  },
  {
    id: 'lic-velvet-horizon',
    title: 'Velvet Horizon',
    artist: 'The TechSpace Studio',
    collection: 'Cinematic Stories',
    genre: 'Cinematic Ambient',
    moods: ['cinematic', 'inspirational', 'emotional'],
    durationSec: getSynthPresetDuration('track-velvet-horizon') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 80,
    seasonalTag: 'Year-End',
    tags: ['widescreen', 'film', 'inspirational', 'epic'],
    synthPresetId: 'track-velvet-horizon',
    description: 'Widescreen string harmony with measured momentum for creator recaps and documentaries.',
    licence: makeOriginalLicence('006', 'Velvet Horizon', 'Cinematic Stories'),
  },
  {
    id: 'lic-polaroid-morning',
    title: 'Polaroid Morning',
    artist: 'The TechSpace Studio',
    collection: 'International Sounds',
    genre: 'Lo-Fi Keys',
    moods: ['nostalgic', 'friendship', 'peaceful'],
    durationSec: getSynthPresetDuration('track-polaroid-morning') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 86,
    seasonalTag: 'Everyday',
    tags: ['lofi', 'polaroid', 'nostalgia', 'memories'],
    synthPresetId: 'track-polaroid-morning',
    description: 'Soft lo-fi electric keys for candid snapshots, coffee runs, and quiet weekend stories.',
    licence: makeOriginalLicence('007', 'Polaroid Morning', 'International Sounds'),
  },
  {
    id: 'lic-first-light-toast',
    title: 'First Light Toast',
    artist: 'The TechSpace Studio',
    collection: 'Celebration Series',
    genre: 'Afro-Fusion Instrumental',
    moods: ['new-year', 'celebration', 'inspirational'],
    durationSec: getSynthPresetDuration('track-first-light-toast') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 108,
    seasonalTag: 'New Year',
    tags: ['toast', 'new-year', 'afro-fusion', 'uplifting'],
    synthPresetId: 'track-first-light-toast',
    description: 'Joyful chimes over a subtle Afro-shaker rhythm welcoming fresh chapters and ambitions.',
    licence: makeOriginalLicence('008', 'First Light Toast', 'Celebration Series'),
  },
  {
    id: 'lic-candlelight-vows',
    title: 'Candlelight & Quiet Vows',
    artist: 'The TechSpace Studio',
    collection: 'Romantic Moments',
    genre: 'Intimate Piano',
    moods: ['romantic', 'emotional', 'peaceful'],
    durationSec: getSynthPresetDuration('track-candlelight-vows') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 72,
    seasonalTag: 'Anniversary',
    tags: ['romantic', 'anniversary', 'love', 'piano'],
    synthPresetId: 'track-candlelight-vows',
    description: 'Delicate piano voicing crafted for partner stories, anniversaries, and private dedications.',
    licence: makeOriginalLicence('009', 'Candlelight & Quiet Vows', 'Romantic Moments'),
  },
  {
    id: 'lic-best-friends-roadtrip',
    title: 'Windows Down With Us',
    artist: 'The TechSpace Studio',
    collection: 'Friends',
    genre: 'Upbeat Acoustic',
    moods: ['friendship', 'happy', 'celebration'],
    durationSec: getSynthPresetDuration('track-best-friends-roadtrip') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 110,
    seasonalTag: 'Summer / Holiday',
    tags: ['friends', 'roadtrip', 'fun', 'upbeat'],
    synthPresetId: 'track-best-friends-roadtrip',
    description: 'Crisp acoustic plucks and handclaps celebrating inside jokes and shared adventures.',
    licence: makeOriginalLicence('010', 'Windows Down With Us', 'Friends'),
  },
  {
    id: 'lic-quiet-gratitude',
    title: 'Thank You For Staying',
    artist: 'The TechSpace Studio',
    collection: 'Gratitude',
    genre: 'Warm Rhodes',
    moods: ['gratitude', 'family', 'emotional'],
    durationSec: getSynthPresetDuration('track-quiet-gratitude') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 70,
    seasonalTag: 'Appreciation',
    tags: ['gratitude', 'appreciation', 'thank-you', 'gentle'],
    synthPresetId: 'track-quiet-gratitude',
    description: 'Sincere, unhurried Rhodes harmony designed to sit softly beneath spoken or written thanks.',
    licence: makeOriginalLicence('011', 'Thank You For Staying', 'Gratitude'),
  },
  {
    id: 'lic-palm-wine-echoes',
    title: 'Palm Wine Echoes',
    artist: 'The TechSpace Studio',
    collection: 'Nigerian Vibes',
    genre: 'Highlife Acoustic',
    moods: ['nostalgic', 'family', 'friendship'],
    durationSec: getSynthPresetDuration('track-palm-wine-echoes') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 98,
    seasonalTag: 'Festive',
    tags: ['nigeria', 'highlife', 'west-africa', 'family', 'warm'],
    synthPresetId: 'track-palm-wine-echoes',
    description: 'Warm West African highlife-inspired acoustic progression for heritage and homecoming reels.',
    licence: makeOriginalLicence('012', 'Palm Wine Echoes', 'Nigerian Vibes'),
  },
  {
    id: 'lic-still-waters',
    title: 'Still Waters at Dawn',
    artist: 'The TechSpace Studio',
    collection: 'International Sounds',
    genre: 'Ambient Strings',
    moods: ['peaceful', 'nostalgic', 'gratitude'],
    durationSec: getSynthPresetDuration('track-still-waters') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 66,
    seasonalTag: 'Reflection',
    tags: ['calm', 'peaceful', 'journal', 'ambient'],
    synthPresetId: 'track-still-waters',
    description: 'Minimalist ambient chords leaving generous room for narration and quiet reflections.',
    licence: makeOriginalLicence('013', 'Still Waters at Dawn', 'International Sounds'),
  },
  {
    id: 'lic-new-chapter-overture',
    title: 'New Chapter Overture',
    artist: 'The TechSpace Studio',
    collection: 'Cinematic Stories',
    genre: 'Uplifting Piano',
    moods: ['inspirational', 'new-year', 'cinematic'],
    durationSec: getSynthPresetDuration('track-new-chapter-overture') || 20,
    format: 'Studio WAV (44.1 kHz · Stereo)',
    source: 'licensed-catalogue',
    bpm: 94,
    seasonalTag: 'New Year',
    tags: ['overture', 'milestones', 'future', 'hopeful'],
    synthPresetId: 'track-new-chapter-overture',
    description: 'Steadily building piano theme celebrating growth, resilience, and hopes for the year ahead.',
    licence: makeOriginalLicence('014', 'New Chapter Overture', 'Cinematic Stories'),
  },
];

export function getLicensedTrackById(id: string): MusicTrack | undefined {
  return LICENSED_MUSIC_CATALOGUE.find(t => t.id === id);
}

export function getLicensedGenres(): string[] {
  return Array.from(new Set(LICENSED_MUSIC_CATALOGUE.map(t => t.genre))).sort();
}

export function getLicensedCollections(): string[] {
  return Array.from(new Set(LICENSED_MUSIC_CATALOGUE.map(t => t.collection || 'Studio'))).sort();
}

export function filterLicensedTracks(options: {
  query?: string;
  mood?: StoryMood | 'all';
  genre?: string;
  collection?: string;
  maxDurationSec?: number;
}): MusicTrack[] {
  const q = (options.query || '').trim().toLowerCase();
  return LICENSED_MUSIC_CATALOGUE.filter(track => {
    if (options.mood && options.mood !== 'all' && !track.moods.includes(options.mood)) return false;
    if (options.genre && options.genre !== 'all' && track.genre !== options.genre) return false;
    if (options.collection && options.collection !== 'all' && track.collection !== options.collection) return false;
    if (options.maxDurationSec && options.maxDurationSec > 0 && track.durationSec > options.maxDurationSec) return false;
    if (!q) return true;
    const hay = `${track.title} ${track.artist} ${track.genre} ${track.collection || ''} ${track.description || ''} ${(track.tags || []).join(' ')} ${track.moods.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export interface SoundtrackRecommendation {
  track: MusicTrack;
  reason: string;
}

const EXPERIENCE_MOOD_MAP: Record<string, StoryMood[]> = {
  personal: ['nostalgic', 'emotional', 'inspirational'],
  creator: ['cinematic', 'inspirational', 'happy'],
  family: ['family', 'gratitude', 'nostalgic'],
  friends: ['friendship', 'happy', 'celebration'],
  relationship: ['romantic', 'emotional', 'peaceful'],
  appreciation: ['gratitude', 'emotional', 'family'],
  community: ['celebration', 'inspirational', 'friendship'],
};

/**
 * Transparent, deterministic soundtrack recommendations based solely on selected
 * story mood, experience type, and template theme. Never fabricates listening history.
 */
export function recommendSoundtracksForStory(options: {
  mood?: StoryMood;
  experienceType?: string;
  theme?: 'midnight' | 'warm' | 'celebration';
  limit?: number;
}): SoundtrackRecommendation[] {
  const targetMoods = new Set<StoryMood>();
  if (options.mood) targetMoods.add(options.mood);
  const expMoods = EXPERIENCE_MOOD_MAP[options.experienceType || 'personal'] || ['nostalgic', 'gratitude'];
  expMoods.forEach(m => targetMoods.add(m));
  if (options.theme === 'celebration') targetMoods.add('celebration');
  if (options.theme === 'midnight') targetMoods.add('cinematic');
  if (options.theme === 'warm') targetMoods.add('gratitude');

  const scored = LICENSED_MUSIC_CATALOGUE.map(track => {
    let score = 0;
    const matchedMoods: string[] = [];
    if (options.mood && track.moods.includes(options.mood)) {
      score += 5;
      matchedMoods.push(options.mood);
    }
    for (const m of track.moods) {
      if (targetMoods.has(m)) {
        score += 2;
        if (!matchedMoods.includes(m)) matchedMoods.push(m);
      }
    }
    return {
      track,
      score,
      reason: matchedMoods.length
        ? `Matched to ${matchedMoods.slice(0, 2).join(' & ')} story mood (${track.genre})`
        : `Studio editorial pairing (${track.genre})`,
    };
  });

  return scored
    .sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title))
    .slice(0, options.limit || 4)
    .map(({ track, reason }) => ({ track, reason }));
}
