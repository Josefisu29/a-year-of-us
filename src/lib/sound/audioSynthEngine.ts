/**
 * Original procedural Web Audio synthesis engine for A Year of Us / The TechSpace.
 * Generates genuine, warm, stereo PCM audio buffers and WAV blobs completely offline
 * so all licensed instrumental themes and original sound effects play reliably
 * without broken external URLs and can be cleanly mixed into MP4/WebM exports.
 */

export type SynthRecipeKind = 'track' | 'sfx';

interface TrackRecipe {
  kind: 'track';
  durationSec: number;
  bpm: number;
  chords: number[][]; // MIDI note numbers per bar
  melody: Array<{ step: number; midi: number; durSteps: number; vel: number }>;
  bass: number[];
  padTone: 'warm-rhodes' | 'soft-piano' | 'strings' | 'afro-kalimba' | 'celebration-bells' | 'lofi-keys';
  groove: 'none' | 'gentle-pulse' | 'afro-shaker' | 'celebration-clap';
}

interface SfxRecipe {
  kind: 'sfx';
  durationSec: number;
  style:
    | 'celebration-sparkle'
    | 'birthday-chime'
    | 'new-year-swell'
    | 'cinematic-whoosh'
    | 'emotional-riser'
    | 'memory-reveal-harp'
    | 'camera-shutter'
    | 'page-turn'
    | 'notification-bell'
    | 'ambient-hearth'
    | 'ambient-rain'
    | 'intro-stinger'
    | 'outro-resolve'
    | 'gratitude-bloom'
    | 'short-theme-sunrise'
    | 'short-theme-lagos';
}

export type SynthRecipe = TrackRecipe | SfxRecipe;

const SAMPLE_RATE = 44100;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const TRACK_RECIPES: Record<string, TrackRecipe> = {
  'track-golden-december': {
    kind: 'track', durationSec: 20, bpm: 84,
    chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]],
    bass: [48, 45, 41, 43],
    melody: [
      { step: 0, midi: 76, durSteps: 2, vel: 0.45 }, { step: 2, midi: 74, durSteps: 2, vel: 0.4 },
      { step: 4, midi: 72, durSteps: 4, vel: 0.48 }, { step: 8, midi: 76, durSteps: 2, vel: 0.42 },
      { step: 10, midi: 79, durSteps: 2, vel: 0.46 }, { step: 12, midi: 76, durSteps: 4, vel: 0.4 },
      { step: 16, midi: 72, durSteps: 2, vel: 0.44 }, { step: 18, midi: 74, durSteps: 2, vel: 0.4 },
      { step: 20, midi: 76, durSteps: 4, vel: 0.5 }, { step: 24, midi: 74, durSteps: 4, vel: 0.42 },
    ],
    padTone: 'soft-piano', groove: 'none',
  },
  'track-lagos-sunset': {
    kind: 'track', durationSec: 20, bpm: 102,
    chords: [[62, 65, 69, 72], [58, 62, 65, 69], [60, 64, 67, 70], [57, 60, 64, 69]],
    bass: [50, 46, 48, 45],
    melody: [
      { step: 0, midi: 77, durSteps: 1.5, vel: 0.5 }, { step: 2, midi: 74, durSteps: 1.5, vel: 0.45 },
      { step: 4, midi: 76, durSteps: 2, vel: 0.48 }, { step: 7, midi: 72, durSteps: 2, vel: 0.45 },
      { step: 10, midi: 74, durSteps: 2, vel: 0.5 }, { step: 14, midi: 77, durSteps: 2, vel: 0.48 },
      { step: 16, midi: 79, durSteps: 2, vel: 0.52 }, { step: 19, midi: 77, durSteps: 1.5, vel: 0.45 },
      { step: 22, midi: 74, durSteps: 2, vel: 0.48 }, { step: 26, midi: 72, durSteps: 3, vel: 0.46 },
    ],
    padTone: 'afro-kalimba', groove: 'afro-shaker',
  },
  'track-midnight-confetti': {
    kind: 'track', durationSec: 20, bpm: 112,
    chords: [[65, 69, 72, 76], [67, 71, 74, 79], [64, 67, 71, 76], [69, 72, 76, 79]],
    bass: [53, 55, 52, 45],
    melody: [
      { step: 0, midi: 81, durSteps: 2, vel: 0.5 }, { step: 3, midi: 79, durSteps: 1.5, vel: 0.46 },
      { step: 6, midi: 76, durSteps: 2, vel: 0.5 }, { step: 8, midi: 79, durSteps: 2, vel: 0.52 },
      { step: 12, midi: 83, durSteps: 3, vel: 0.54 }, { step: 16, midi: 81, durSteps: 2, vel: 0.5 },
      { step: 20, midi: 79, durSteps: 2, vel: 0.48 }, { step: 24, midi: 84, durSteps: 4, vel: 0.55 },
    ],
    padTone: 'celebration-bells', groove: 'celebration-clap',
  },
  'track-letters-by-window': {
    kind: 'track', durationSec: 20, bpm: 74,
    chords: [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]],
    bass: [45, 41, 48, 43],
    melody: [
      { step: 0, midi: 72, durSteps: 3, vel: 0.42 }, { step: 4, midi: 76, durSteps: 3, vel: 0.46 },
      { step: 8, midi: 74, durSteps: 4, vel: 0.44 }, { step: 14, midi: 72, durSteps: 2, vel: 0.4 },
      { step: 16, midi: 69, durSteps: 4, vel: 0.44 }, { step: 22, midi: 71, durSteps: 2, vel: 0.42 },
      { step: 24, midi: 72, durSteps: 4, vel: 0.46 },
    ],
    padTone: 'strings', groove: 'none',
  },
  'track-sunday-veranda': {
    kind: 'track', durationSec: 20, bpm: 90,
    chords: [[60, 64, 67, 71], [62, 65, 69, 72], [64, 67, 71, 74], [60, 64, 67, 72]],
    bass: [48, 50, 52, 48],
    melody: [
      { step: 0, midi: 76, durSteps: 2, vel: 0.46 }, { step: 3, midi: 74, durSteps: 2, vel: 0.42 },
      { step: 6, midi: 72, durSteps: 2, vel: 0.44 }, { step: 10, midi: 76, durSteps: 2, vel: 0.48 },
      { step: 14, midi: 79, durSteps: 3, vel: 0.5 }, { step: 18, midi: 76, durSteps: 2, vel: 0.45 },
      { step: 22, midi: 74, durSteps: 2, vel: 0.44 }, { step: 26, midi: 72, durSteps: 4, vel: 0.46 },
    ],
    padTone: 'warm-rhodes', groove: 'gentle-pulse',
  },
  'track-velvet-horizon': {
    kind: 'track', durationSec: 20, bpm: 80,
    chords: [[55, 59, 62, 66], [52, 55, 59, 64], [57, 60, 64, 67], [50, 54, 57, 62]],
    bass: [43, 40, 45, 38],
    melody: [
      { step: 0, midi: 74, durSteps: 4, vel: 0.46 }, { step: 6, midi: 76, durSteps: 2, vel: 0.44 },
      { step: 8, midi: 78, durSteps: 4, vel: 0.5 }, { step: 14, midi: 74, durSteps: 2, vel: 0.42 },
      { step: 16, midi: 71, durSteps: 4, vel: 0.46 }, { step: 22, midi: 74, durSteps: 4, vel: 0.48 },
    ],
    padTone: 'strings', groove: 'gentle-pulse',
  },
  'track-polaroid-morning': {
    kind: 'track', durationSec: 20, bpm: 86,
    chords: [[63, 67, 70, 74], [60, 63, 67, 70], [58, 62, 65, 68], [58, 62, 65, 70]],
    bass: [51, 48, 46, 46],
    melody: [
      { step: 0, midi: 79, durSteps: 2, vel: 0.42 }, { step: 3, midi: 77, durSteps: 2, vel: 0.4 },
      { step: 6, midi: 75, durSteps: 3, vel: 0.44 }, { step: 10, midi: 74, durSteps: 2, vel: 0.4 },
      { step: 14, midi: 75, durSteps: 3, vel: 0.44 }, { step: 18, midi: 79, durSteps: 2, vel: 0.46 },
      { step: 22, midi: 77, durSteps: 3, vel: 0.44 }, { step: 26, midi: 75, durSteps: 4, vel: 0.45 },
    ],
    padTone: 'lofi-keys', groove: 'gentle-pulse',
  },
  'track-first-light-toast': {
    kind: 'track', durationSec: 20, bpm: 108,
    chords: [[62, 66, 69, 73], [64, 68, 71, 74], [59, 62, 66, 69], [57, 61, 64, 69]],
    bass: [50, 52, 47, 45],
    melody: [
      { step: 0, midi: 78, durSteps: 2, vel: 0.5 }, { step: 2, midi: 81, durSteps: 2, vel: 0.52 },
      { step: 5, midi: 76, durSteps: 2, vel: 0.46 }, { step: 8, midi: 78, durSteps: 3, vel: 0.5 },
      { step: 12, midi: 81, durSteps: 2, vel: 0.52 }, { step: 16, midi: 83, durSteps: 3, vel: 0.54 },
      { step: 20, midi: 81, durSteps: 2, vel: 0.48 }, { step: 24, midi: 78, durSteps: 4, vel: 0.5 },
    ],
    padTone: 'celebration-bells', groove: 'afro-shaker',
  },
  'track-candlelight-vows': {
    kind: 'track', durationSec: 20, bpm: 72,
    chords: [[60, 64, 67, 71], [64, 67, 71, 74], [65, 69, 72, 76], [62, 65, 69, 72]],
    bass: [48, 52, 53, 50],
    melody: [
      { step: 0, midi: 76, durSteps: 3, vel: 0.42 }, { step: 4, midi: 79, durSteps: 3, vel: 0.46 },
      { step: 8, midi: 81, durSteps: 4, vel: 0.48 }, { step: 14, midi: 79, durSteps: 2, vel: 0.42 },
      { step: 16, midi: 76, durSteps: 4, vel: 0.45 }, { step: 22, midi: 74, durSteps: 4, vel: 0.44 },
    ],
    padTone: 'soft-piano', groove: 'none',
  },
  'track-best-friends-roadtrip': {
    kind: 'track', durationSec: 20, bpm: 110,
    chords: [[60, 64, 67, 72], [65, 69, 72, 77], [67, 71, 74, 79], [60, 64, 67, 74]],
    bass: [48, 53, 55, 48],
    melody: [
      { step: 0, midi: 79, durSteps: 1.5, vel: 0.5 }, { step: 2, midi: 81, durSteps: 1.5, vel: 0.48 },
      { step: 4, midi: 84, durSteps: 2, vel: 0.52 }, { step: 8, midi: 81, durSteps: 2, vel: 0.48 },
      { step: 11, midi: 79, durSteps: 2, vel: 0.46 }, { step: 14, midi: 76, durSteps: 2, vel: 0.48 },
      { step: 18, midi: 79, durSteps: 2, vel: 0.5 }, { step: 22, midi: 84, durSteps: 4, vel: 0.52 },
    ],
    padTone: 'afro-kalimba', groove: 'celebration-clap',
  },
  'track-quiet-gratitude': {
    kind: 'track', durationSec: 20, bpm: 70,
    chords: [[57, 61, 64, 69], [54, 57, 61, 64], [59, 62, 66, 69], [52, 56, 59, 64]],
    bass: [45, 42, 47, 40],
    melody: [
      { step: 0, midi: 73, durSteps: 4, vel: 0.42 }, { step: 6, midi: 76, durSteps: 3, vel: 0.45 },
      { step: 10, midi: 73, durSteps: 3, vel: 0.42 }, { step: 14, midi: 71, durSteps: 2, vel: 0.4 },
      { step: 18, midi: 69, durSteps: 4, vel: 0.44 }, { step: 24, midi: 73, durSteps: 4, vel: 0.45 },
    ],
    padTone: 'warm-rhodes', groove: 'none',
  },
  'track-palm-wine-echoes': {
    kind: 'track', durationSec: 20, bpm: 98,
    chords: [[59, 63, 66, 71], [56, 59, 63, 68], [61, 64, 68, 71], [54, 58, 61, 66]],
    bass: [47, 44, 49, 42],
    melody: [
      { step: 0, midi: 75, durSteps: 1.5, vel: 0.48 }, { step: 2, midi: 78, durSteps: 1.5, vel: 0.5 },
      { step: 5, midi: 76, durSteps: 2, vel: 0.46 }, { step: 8, midi: 75, durSteps: 2, vel: 0.48 },
      { step: 12, midi: 71, durSteps: 2, vel: 0.46 }, { step: 16, midi: 75, durSteps: 2, vel: 0.5 },
      { step: 20, midi: 78, durSteps: 2, vel: 0.52 }, { step: 24, midi: 75, durSteps: 4, vel: 0.48 },
    ],
    padTone: 'afro-kalimba', groove: 'afro-shaker',
  },
  'track-still-waters': {
    kind: 'track', durationSec: 20, bpm: 66,
    chords: [[60, 67, 71, 74], [57, 64, 67, 72], [53, 60, 64, 69], [55, 62, 67, 71]],
    bass: [48, 45, 41, 43],
    melody: [
      { step: 0, midi: 76, durSteps: 5, vel: 0.36 }, { step: 8, midi: 74, durSteps: 5, vel: 0.36 },
      { step: 16, midi: 72, durSteps: 6, vel: 0.38 }, { step: 24, midi: 71, durSteps: 4, vel: 0.35 },
    ],
    padTone: 'strings', groove: 'none',
  },
  'track-new-chapter-overture': {
    kind: 'track', durationSec: 20, bpm: 94,
    chords: [[60, 64, 67, 72], [62, 67, 71, 74], [64, 67, 72, 76], [65, 69, 72, 77]],
    bass: [48, 50, 52, 53],
    melody: [
      { step: 0, midi: 72, durSteps: 2, vel: 0.48 }, { step: 2, midi: 76, durSteps: 2, vel: 0.5 },
      { step: 4, midi: 79, durSteps: 3, vel: 0.52 }, { step: 8, midi: 81, durSteps: 3, vel: 0.52 },
      { step: 12, midi: 79, durSteps: 2, vel: 0.48 }, { step: 16, midi: 84, durSteps: 4, vel: 0.56 },
      { step: 22, midi: 83, durSteps: 2, vel: 0.5 }, { step: 24, midi: 84, durSteps: 4, vel: 0.55 },
    ],
    padTone: 'soft-piano', groove: 'gentle-pulse',
  },
};

const SFX_RECIPES: Record<string, SfxRecipe> = {
  'sfx-celebration-sparkle': { kind: 'sfx', durationSec: 1.8, style: 'celebration-sparkle' },
  'sfx-birthday-chime': { kind: 'sfx', durationSec: 2.2, style: 'birthday-chime' },
  'sfx-new-year-swell': { kind: 'sfx', durationSec: 2.8, style: 'new-year-swell' },
  'sfx-cinematic-whoosh': { kind: 'sfx', durationSec: 1.4, style: 'cinematic-whoosh' },
  'sfx-emotional-riser': { kind: 'sfx', durationSec: 2.4, style: 'emotional-riser' },
  'sfx-memory-reveal-harp': { kind: 'sfx', durationSec: 2.0, style: 'memory-reveal-harp' },
  'sfx-camera-shutter': { kind: 'sfx', durationSec: 0.45, style: 'camera-shutter' },
  'sfx-page-turn': { kind: 'sfx', durationSec: 0.65, style: 'page-turn' },
  'sfx-notification-bell': { kind: 'sfx', durationSec: 1.1, style: 'notification-bell' },
  'sfx-ambient-hearth': { kind: 'sfx', durationSec: 6.0, style: 'ambient-hearth' },
  'sfx-ambient-rain': { kind: 'sfx', durationSec: 6.0, style: 'ambient-rain' },
  'sfx-intro-stinger': { kind: 'sfx', durationSec: 2.2, style: 'intro-stinger' },
  'sfx-outro-resolve': { kind: 'sfx', durationSec: 2.6, style: 'outro-resolve' },
  'sfx-gratitude-bloom': { kind: 'sfx', durationSec: 2.4, style: 'gratitude-bloom' },
  'sfx-short-theme-sunrise': { kind: 'sfx', durationSec: 4.5, style: 'short-theme-sunrise' },
  'sfx-short-theme-lagos': { kind: 'sfx', durationSec: 4.5, style: 'short-theme-lagos' },
};

function renderTrackSamples(recipe: TrackRecipe): [Float32Array, Float32Array] {
  const totalSamples = Math.floor(recipe.durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const beatSec = 60 / recipe.bpm;
  const barSec = beatSec * 4;
  const stepSec = beatSec / 2; // eighth-note grid

  const addTone = (
    startSec: number,
    durSec: number,
    freq: number,
    amp: number,
    pan: number,
    harmonics: number[],
    attackSec: number,
    decayRate: number
  ) => {
    const startIdx = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const endIdx = Math.min(totalSamples, Math.floor((startSec + durSec) * SAMPLE_RATE));
    const panL = Math.cos(((pan + 1) * Math.PI) / 4);
    const panR = Math.sin(((pan + 1) * Math.PI) / 4);
    const attackSamples = Math.max(1, Math.floor(attackSec * SAMPLE_RATE));
    const releaseSamples = Math.max(1, Math.floor(0.06 * SAMPLE_RATE));

    for (let i = startIdx; i < endIdx; i += 1) {
      const local = i - startIdx;
      const t = local / SAMPLE_RATE;
      let env = Math.exp(-t * decayRate);
      if (local < attackSamples) env *= local / attackSamples;
      if (endIdx - i < releaseSamples) env *= (endIdx - i) / releaseSamples;

      let sample = 0;
      for (let h = 0; h < harmonics.length; h += 1) {
        if (harmonics[h] === 0) continue;
        sample += harmonics[h] * Math.sin(2 * Math.PI * freq * (h + 1) * t);
      }
      const val = sample * amp * env;
      left[i] += val * panL;
      right[i] += val * panR;
    }
  };

  // Pad / Chord progression
  const numBars = Math.ceil(recipe.durationSec / barSec);
  for (let bar = 0; bar < numBars; bar += 1) {
    const chord = recipe.chords[bar % recipe.chords.length];
    const bassMidi = recipe.bass[bar % recipe.bass.length];
    const barStart = bar * barSec;

    // Warm bass foundation
    addTone(barStart, barSec * 0.96, midiToHz(bassMidi), 0.16, 0, [1, 0.25, 0.08], 0.05, 0.7);

    // Chord voices
    chord.forEach((midi, idx) => {
      const pan = ((idx / Math.max(1, chord.length - 1)) - 0.5) * 0.65;
      const strum = recipe.padTone === 'afro-kalimba' ? idx * 0.045 : idx * 0.025;
      if (recipe.padTone === 'strings') {
        addTone(barStart + strum, barSec * 1.05, midiToHz(midi), 0.075, pan, [1, 0.35, 0.18, 0.08], 0.45, 0.22);
      } else if (recipe.padTone === 'afro-kalimba') {
        addTone(barStart + strum, barSec * 0.65, midiToHz(midi), 0.11, pan, [1, 0.18, 0.3, 0.05], 0.008, 2.2);
        addTone(barStart + beatSec * 2 + strum, barSec * 0.5, midiToHz(midi), 0.08, -pan, [1, 0.16, 0.24], 0.008, 2.4);
      } else if (recipe.padTone === 'celebration-bells') {
        addTone(barStart + strum, barSec * 0.9, midiToHz(midi), 0.09, pan, [1, 0.4, 0.2, 0.12], 0.012, 1.5);
      } else if (recipe.padTone === 'lofi-keys') {
        addTone(barStart + strum, barSec * 0.92, midiToHz(midi), 0.095, pan, [1, 0.22, 0.06], 0.03, 1.1);
      } else {
        // soft-piano / warm-rhodes
        addTone(barStart + strum, barSec * 0.95, midiToHz(midi), 0.095, pan, [1, 0.28, 0.12, 0.04], 0.018, 1.15);
      }
    });
  }

  // Melody phrase (repeats gently across duration)
  const phraseSec = 32 * stepSec;
  const repeats = Math.ceil(recipe.durationSec / phraseSec);
  for (let rep = 0; rep < repeats; rep += 1) {
    for (const note of recipe.melody) {
      const start = rep * phraseSec + note.step * stepSec;
      if (start >= recipe.durationSec - 0.1) continue;
      const dur = Math.min(note.durSteps * stepSec * 1.15, recipe.durationSec - start);
      const pan = Math.sin(note.step * 0.7) * 0.28;
      const harmonics = recipe.padTone === 'celebration-bells'
        ? [1, 0.45, 0.25, 0.12]
        : recipe.padTone === 'afro-kalimba'
          ? [1, 0.2, 0.32, 0.06]
          : [1, 0.24, 0.09];
      addTone(start, dur, midiToHz(note.midi), 0.14 * note.vel, pan, harmonics, 0.015, 1.7);
    }
  }

  // Subtle organic groove (deterministic noise seed)
  if (recipe.groove !== 'none') {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646 * 2 - 1;
    };
    const totalSteps = Math.floor(recipe.durationSec / stepSec);
    for (let s = 0; s < totalSteps; s += 1) {
      const t0 = s * stepSec;
      const startIdx = Math.floor(t0 * SAMPLE_RATE);
      // Soft kick on downbeats
      if (s % 4 === 0 || (recipe.groove === 'afro-shaker' && s % 8 === 3)) {
        const len = Math.min(totalSamples - startIdx, Math.floor(0.11 * SAMPLE_RATE));
        for (let i = 0; i < len; i += 1) {
          const dt = i / SAMPLE_RATE;
          const freq = 96 * Math.exp(-dt * 26) + 42;
          const env = Math.exp(-dt * 24) * 0.18;
          const v = Math.sin(2 * Math.PI * freq * dt) * env;
          left[startIdx + i] += v;
          right[startIdx + i] += v;
        }
      }
      // Crisp shaker / soft clap on offbeats
      if (recipe.groove === 'afro-shaker' || (recipe.groove === 'celebration-clap' && s % 4 === 2) || (recipe.groove === 'gentle-pulse' && s % 2 === 1)) {
        const amp = recipe.groove === 'celebration-clap' ? 0.055 : 0.025;
        const len = Math.min(totalSamples - startIdx, Math.floor(0.045 * SAMPLE_RATE));
        const pan = s % 2 === 0 ? 0.3 : -0.3;
        for (let i = 0; i < len; i += 1) {
          const dt = i / SAMPLE_RATE;
          const env = Math.exp(-dt * 55) * amp;
          const n = rand() * env;
          left[startIdx + i] += n * (0.5 - pan * 0.4);
          right[startIdx + i] += n * (0.5 + pan * 0.4);
        }
      }
    }
  }

  // Smooth loop-friendly fade in / fade out & gentle soft-clip limiting
  const fadeSamples = Math.floor(0.25 * SAMPLE_RATE);
  for (let i = 0; i < totalSamples; i += 1) {
    let env = 1;
    if (i < fadeSamples) env = i / fadeSamples;
    if (totalSamples - i < fadeSamples) env = Math.min(env, (totalSamples - i) / fadeSamples);
    left[i] = Math.tanh(left[i] * env * 1.15) * 0.88;
    right[i] = Math.tanh(right[i] * env * 1.15) * 0.88;
  }

  return [left, right];
}

function renderSfxSamples(recipe: SfxRecipe): [Float32Array, Float32Array] {
  const totalSamples = Math.floor(recipe.durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646 * 2 - 1;
  };

  const addChime = (startSec: number, durSec: number, midi: number, amp: number, pan = 0, decay = 2.6) => {
    const startIdx = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
    const endIdx = Math.min(totalSamples, Math.floor((startSec + durSec) * SAMPLE_RATE));
    const freq = midiToHz(midi);
    const panL = Math.cos(((pan + 1) * Math.PI) / 4);
    const panR = Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = startIdx; i < endIdx; i += 1) {
      const t = (i - startIdx) / SAMPLE_RATE;
      const env = Math.min(1, t / 0.01) * Math.exp(-t * decay);
      const val = (Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(2 * Math.PI * freq * 2 * t) + 0.14 * Math.sin(2 * Math.PI * freq * 3 * t)) * amp * env;
      left[i] += val * panL;
      right[i] += val * panR;
    }
  };

  switch (recipe.style) {
    case 'celebration-sparkle':
      [72, 76, 79, 84, 88, 91].forEach((m, i) => addChime(i * 0.085, 1.1, m, 0.18, (i - 2.5) * 0.25, 3.2));
      break;
    case 'birthday-chime':
      [67, 67, 69, 67, 72, 71].forEach((m, i) => addChime(i * 0.24, 0.9, m, 0.2, (i % 2 === 0 ? -0.2 : 0.2), 3.0));
      break;
    case 'new-year-swell':
      [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => addChime(i * 0.18, 1.8, m, 0.16, (i - 3) * 0.2, 1.4));
      break;
    case 'cinematic-whoosh': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i += 1) {
        const p = i / totalSamples;
        const env = Math.sin(Math.PI * p) ** 1.6;
        const cutoff = 0.04 + 0.24 * Math.sin(Math.PI * p);
        lp += cutoff * (rand() - lp);
        const sub = Math.sin(2 * Math.PI * (55 + 45 * p) * (i / SAMPLE_RATE)) * 0.25 * env;
        left[i] = (lp * 0.55 * env + sub) * (0.9 - p * 0.2);
        right[i] = (lp * 0.55 * env + sub) * (0.7 + p * 0.2);
      }
      break;
    }
    case 'emotional-riser':
      [57, 60, 64, 69, 72, 76].forEach((m, i) => {
        const freq = midiToHz(m);
        const pan = (i - 2.5) * 0.22;
        for (let s = 0; s < totalSamples; s += 1) {
          const p = s / totalSamples;
          const env = (p ** 1.7) * Math.sin(Math.PI * Math.min(1, p * 1.08));
          const val = Math.sin(2 * Math.PI * freq * (s / SAMPLE_RATE)) * 0.085 * env;
          left[s] += val * (0.5 - pan * 0.4);
          right[s] += val * (0.5 + pan * 0.4);
        }
      });
      break;
    case 'memory-reveal-harp':
      [64, 67, 71, 74, 76, 79, 83].forEach((m, i) => addChime(i * 0.07, 1.3, m, 0.16, -0.45 + i * 0.15, 2.4));
      break;
    case 'camera-shutter':
      for (let i = 0; i < totalSamples; i += 1) {
        const t = i / SAMPLE_RATE;
        const click1 = t < 0.045 ? rand() * Math.exp(-t * 95) * 0.75 : 0;
        const click2 = t > 0.095 && t < 0.16 ? rand() * Math.exp(-(t - 0.095) * 85) * 0.55 : 0;
        const mech = Math.sin(2 * Math.PI * 1200 * t) * Math.exp(-t * 70) * 0.25;
        const v = click1 + click2 + mech;
        left[i] = v;
        right[i] = v * 0.94;
      }
      break;
    case 'page-turn': {
      let hp = 0;
      let prev = 0;
      for (let i = 0; i < totalSamples; i += 1) {
        const p = i / totalSamples;
        const n = rand();
        hp = 0.78 * (hp + n - prev);
        prev = n;
        const env = Math.sin(Math.PI * p) ** 1.3 * (0.6 + 0.4 * Math.sin(p * Math.PI * 3));
        left[i] = hp * env * 0.28 * (1 - p * 0.4);
        right[i] = hp * env * 0.28 * (0.6 + p * 0.4);
      }
      break;
    }
    case 'notification-bell':
      addChime(0, 1.0, 79, 0.22, -0.15, 3.8);
      addChime(0.14, 0.9, 84, 0.24, 0.15, 3.5);
      break;
    case 'ambient-hearth': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i += 1) {
        const t = i / SAMPLE_RATE;
        const p = i / totalSamples;
        const fade = Math.min(1, p * 8, (1 - p) * 8);
        lp += 0.025 * (rand() - lp);
        const warmDrone = (Math.sin(2 * Math.PI * 110 * t) + 0.5 * Math.sin(2 * Math.PI * 165 * t)) * 0.05;
        const crackle = (i % 1973 === 0 || i % 3511 === 0) ? rand() * 0.16 : 0;
        left[i] = (lp * 0.25 + warmDrone + crackle) * fade;
        right[i] = (lp * 0.25 + warmDrone - crackle * 0.5) * fade;
      }
      break;
    }
    case 'ambient-rain': {
      let lpL = 0;
      let lpR = 0;
      for (let i = 0; i < totalSamples; i += 1) {
        const p = i / totalSamples;
        const fade = Math.min(1, p * 8, (1 - p) * 8);
        lpL += 0.14 * (rand() - lpL);
        lpR += 0.14 * (rand() - lpR);
        left[i] = lpL * 0.18 * fade;
        right[i] = lpR * 0.18 * fade;
      }
      break;
    }
    case 'intro-stinger':
      [60, 67, 72, 76].forEach((m, i) => addChime(i * 0.14, 1.6, m, 0.2, (i - 1.5) * 0.22, 1.8));
      break;
    case 'outro-resolve':
      [76, 74, 72, 67, 60].forEach((m, i) => addChime(i * 0.18, 1.7, m, 0.18, (i - 2) * 0.18, 1.6));
      break;
    case 'gratitude-bloom':
      [62, 66, 69, 73, 78].forEach((m, i) => addChime(i * 0.12, 1.8, m, 0.17, (i - 2) * 0.2, 1.5));
      break;
    case 'short-theme-sunrise':
      [60, 64, 67, 71, 74, 76, 79, 84].forEach((m, i) => addChime(i * 0.42, 1.8, m, 0.16, Math.sin(i) * 0.3, 1.7));
      break;
    case 'short-theme-lagos':
      [62, 65, 69, 72, 74, 72, 69, 74, 77].forEach((m, i) => addChime(i * 0.38, 1.3, m, 0.18, Math.cos(i) * 0.3, 2.2));
      break;
  }

  for (let i = 0; i < totalSamples; i += 1) {
    left[i] = Math.tanh(left[i] * 1.1) * 0.9;
    right[i] = Math.tanh(right[i] * 1.1) * 0.9;
  }

  return [left, right];
}

export function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate = SAMPLE_RATE): ArrayBuffer {
  const numChannels = 2;
  const numFrames = Math.min(left.length, right.length);
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }
  return buffer;
}

const blobCache = new Map<string, Blob>();
const objectUrlCache = new Map<string, string>();
const MAX_CACHED_TRACK_BLOBS = 4;

function pruneTrackCache(keepKey: string): void {
  const trackKeys = Array.from(blobCache.keys()).filter(k => Boolean(TRACK_RECIPES[k]) && k !== keepKey);
  while (trackKeys.length >= MAX_CACHED_TRACK_BLOBS) {
    const oldest = trackKeys.shift();
    if (!oldest) break;
    blobCache.delete(oldest);
    const oldUrl = objectUrlCache.get(oldest);
    if (oldUrl) {
      try { URL.revokeObjectURL(oldUrl); } catch { /* ignore */ }
      objectUrlCache.delete(oldest);
    }
  }
}

export function hasSynthPreset(presetId: string): boolean {
  return Boolean(TRACK_RECIPES[presetId] || SFX_RECIPES[presetId]);
}

export function synthesizePresetWavBuffer(presetId: string): ArrayBuffer {
  const trackRecipe = TRACK_RECIPES[presetId];
  if (trackRecipe) {
    const [l, r] = renderTrackSamples(trackRecipe);
    return encodeStereoWav(l, r, SAMPLE_RATE);
  }
  const sfxRecipe = SFX_RECIPES[presetId];
  if (sfxRecipe) {
    const [l, r] = renderSfxSamples(sfxRecipe);
    return encodeStereoWav(l, r, SAMPLE_RATE);
  }
  throw new Error(`Unknown studio audio preset "${presetId}".`);
}

export function getSynthesizedAudioBlob(presetId: string): Blob {
  const cached = blobCache.get(presetId);
  if (cached) {
    // Refresh LRU order
    blobCache.delete(presetId);
    blobCache.set(presetId, cached);
    return cached;
  }
  if (TRACK_RECIPES[presetId]) pruneTrackCache(presetId);
  const wav = synthesizePresetWavBuffer(presetId);
  const blob = new Blob([wav], { type: 'audio/wav' });
  blobCache.set(presetId, blob);
  return blob;
}

export function getSynthesizedAudioUrl(presetId: string): string {
  const existing = objectUrlCache.get(presetId);
  if (existing && blobCache.has(presetId)) return existing;
  if (existing) {
    try { URL.revokeObjectURL(existing); } catch { /* ignore */ }
    objectUrlCache.delete(presetId);
  }
  const blob = getSynthesizedAudioBlob(presetId);
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(presetId, url);
  return url;
}

export function getSynthPresetDuration(presetId: string): number {
  return TRACK_RECIPES[presetId]?.durationSec ?? SFX_RECIPES[presetId]?.durationSec ?? 0;
}
