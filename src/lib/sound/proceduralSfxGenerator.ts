import type { AudioAsset, AudioLicence } from '../../types/soundStudio';

/**
 * 24+ original deterministic procedural DSP sound-effect profiles plus
 * legacy aliases (soft-chime, notification-tone, short-whoosh, gentle-transition,
 * celebration-tone, ambient-pad, memory-reveal, cinematic-impact).
 */
export type ProceduralSfxKind =
  // 24 Wrapped Studio 4.0 profiles
  | 'soft-opening-chime'
  | 'cinematic-opening-rise'
  | 'warm-memory-reveal'
  | 'gentle-page-turn'
  | 'film-camera-shutter'
  | 'photo-transition'
  | 'smooth-whoosh'
  | 'celebration-sparkle'
  | 'joyful-accent'
  | 'emotional-piano-tone'
  | 'warm-ambient-pad'
  | 'gentle-orchestral-swell'
  | 'deep-cinematic-impact'
  | 'soft-heartbeat-ambience'
  | 'nostalgic-tape-start'
  | 'film-projector-ambience'
  | 'celebration-burst'
  | 'chapter-transition'
  | 'gratitude-reveal'
  | 'closing-warmth'
  | 'future-chapter-rise'
  | 'subtle-sparkle-trail'
  | 'gentle-atmosphere'
  | 'cinematic-closing'
  // Legacy v3.x IDs kept for backward compatibility
  | 'soft-chime'
  | 'notification-tone'
  | 'short-whoosh'
  | 'gentle-transition'
  | 'celebration-tone'
  | 'ambient-pad'
  | 'memory-reveal'
  | 'cinematic-impact';

export type AmbientLoopKind =
  | 'warm-evening-pad'
  | 'gentle-rain-window'
  | 'soft-tape-hearth'
  | 'ocean-horizon'
  | 'forest-dusk'
  | 'starlight-drone';

export interface ProceduralSfxTemplate {
  id: ProceduralSfxKind;
  label: string;
  category: 'Opening' | 'Transitions' | 'Photos & Film' | 'Emotion' | 'Celebration' | 'Ambience' | 'Closing';
  description: string;
  defaultDurationSec: number;
  defaultIntensity: number;
  defaultVolume: number;
  defaultFadeInSec: number;
  defaultFadeOutSec: number;
}

export interface AmbientSoundscapeTemplate {
  id: AmbientLoopKind;
  label: string;
  description: string;
  defaultDurationSec: number;
  defaultIntensity: number;
}

export interface ProceduralSfxConfig {
  kind: ProceduralSfxKind;
  title?: string;
  durationSec: number; // 0.3 .. 12.0
  intensity: number;   // 0.1 .. 1.0
  volume: number;      // 0.1 .. 1.0
  variation?: number;  // 0.0 .. 1.0 deterministic voicing shift
  fadeInSec?: number;  // 0.0 .. 2.0
  fadeOutSec?: number; // 0.0 .. 3.0
  pitchSemitones?: number; // -12 .. +12
}

export interface AmbientSoundscapeConfig {
  kind: AmbientLoopKind;
  title?: string;
  durationSec: number; // 30 .. 120
  intensity: number;   // 0.1 .. 1.0
  volume: number;      // 0.1 .. 1.0
  crossfadeSec?: number; // seamless circular loop crossfade 1.5 .. 4.0
}

export const PROCEDURAL_SFX_TEMPLATES: ProceduralSfxTemplate[] = [
  { id: 'soft-opening-chime', label: 'Soft Opening Chime', category: 'Opening', description: 'Delicate crystalline triad opening a story gently.', defaultDurationSec: 2.0, defaultIntensity: 0.55, defaultVolume: 0.78, defaultFadeInSec: 0.02, defaultFadeOutSec: 0.5 },
  { id: 'cinematic-opening-rise', label: 'Cinematic Opening Rise', category: 'Opening', description: 'Sweeping harmonic swell building anticipation for a title card.', defaultDurationSec: 3.2, defaultIntensity: 0.72, defaultVolume: 0.8, defaultFadeInSec: 0.12, defaultFadeOutSec: 0.45 },
  { id: 'warm-memory-reveal', label: 'Warm Memory Reveal', category: 'Emotion', description: 'Glowing harp-like arpeggio unveiling a favourite photograph.', defaultDurationSec: 2.2, defaultIntensity: 0.62, defaultVolume: 0.78, defaultFadeInSec: 0.02, defaultFadeOutSec: 0.6 },
  { id: 'gentle-page-turn', label: 'Gentle Page Turn', category: 'Photos & Film', description: 'Tactile paper rustle suited to albums and handwritten letters.', defaultDurationSec: 0.75, defaultIntensity: 0.55, defaultVolume: 0.72, defaultFadeInSec: 0.02, defaultFadeOutSec: 0.18 },
  { id: 'film-camera-shutter', label: 'Film Camera Shutter', category: 'Photos & Film', description: 'Crisp two-stage mechanical shutter click for Polaroid frames.', defaultDurationSec: 0.5, defaultIntensity: 0.7, defaultVolume: 0.76, defaultFadeInSec: 0.0, defaultFadeOutSec: 0.08 },
  { id: 'photo-transition', label: 'Photo Transition', category: 'Transitions', description: 'Soft airy tonal brush bridging adjacent photographs.', defaultDurationSec: 1.2, defaultIntensity: 0.52, defaultVolume: 0.72, defaultFadeInSec: 0.08, defaultFadeOutSec: 0.3 },
  { id: 'smooth-whoosh', label: 'Smooth Whoosh', category: 'Transitions', description: 'Wide stereo filtered breeze for crisp slide and zoom cuts.', defaultDurationSec: 1.3, defaultIntensity: 0.66, defaultVolume: 0.74, defaultFadeInSec: 0.08, defaultFadeOutSec: 0.28 },
  { id: 'celebration-sparkle', label: 'Celebration Sparkle', category: 'Celebration', description: 'Radiant ascending bell glints for milestones and birthdays.', defaultDurationSec: 2.1, defaultIntensity: 0.75, defaultVolume: 0.8, defaultFadeInSec: 0.01, defaultFadeOutSec: 0.5 },
  { id: 'joyful-accent', label: 'Joyful Accent', category: 'Celebration', description: 'Bright double-chime pop highlighting a happy beat.', defaultDurationSec: 1.0, defaultIntensity: 0.72, defaultVolume: 0.78, defaultFadeInSec: 0.01, defaultFadeOutSec: 0.25 },
  { id: 'emotional-piano-tone', label: 'Emotional Piano-Style Tone', category: 'Emotion', description: 'Resonant felt-piano ninth chord with warm overtone decay.', defaultDurationSec: 3.4, defaultIntensity: 0.6, defaultVolume: 0.76, defaultFadeInSec: 0.02, defaultFadeOutSec: 0.9 },
  { id: 'warm-ambient-pad', label: 'Warm Ambient Pad', category: 'Ambience', description: 'Rich slow-breathing chord bed for letters and quiet memories.', defaultDurationSec: 5.0, defaultIntensity: 0.48, defaultVolume: 0.68, defaultFadeInSec: 0.8, defaultFadeOutSec: 1.2 },
  { id: 'gentle-orchestral-swell', label: 'Gentle Orchestral Swell', category: 'Emotion', description: 'Layered string-style voicing swelling gracefully into a climax.', defaultDurationSec: 3.8, defaultIntensity: 0.68, defaultVolume: 0.78, defaultFadeInSec: 0.7, defaultFadeOutSec: 1.0 },
  { id: 'deep-cinematic-impact', label: 'Deep Cinematic Impact', category: 'Opening', description: 'Warm sub-bass hit with shimmering tail for bold reveals.', defaultDurationSec: 2.6, defaultIntensity: 0.82, defaultVolume: 0.82, defaultFadeInSec: 0.01, defaultFadeOutSec: 0.7 },
  { id: 'soft-heartbeat-ambience', label: 'Soft Heartbeat Ambience', category: 'Ambience', description: 'Intimate low warm pulse underneath dedication stories.', defaultDurationSec: 4.0, defaultIntensity: 0.5, defaultVolume: 0.66, defaultFadeInSec: 0.3, defaultFadeOutSec: 0.6 },
  { id: 'nostalgic-tape-start', label: 'Nostalgic Tape Start', category: 'Photos & Film', description: 'Vintage cassette motor spin-up settling into warm hiss.', defaultDurationSec: 1.8, defaultIntensity: 0.62, defaultVolume: 0.72, defaultFadeInSec: 0.02, defaultFadeOutSec: 0.25 },
  { id: 'film-projector-ambience', label: 'Film Projector Ambience', category: 'Photos & Film', description: 'Subtle rhythmic reel tick and soft analog room warmth.', defaultDurationSec: 4.5, defaultIntensity: 0.52, defaultVolume: 0.62, defaultFadeInSec: 0.25, defaultFadeOutSec: 0.5 },
  { id: 'celebration-burst', label: 'Celebration Burst', category: 'Celebration', description: 'Festive shimmering chord flourish paired with airy confetti snap.', defaultDurationSec: 2.2, defaultIntensity: 0.84, defaultVolume: 0.82, defaultFadeInSec: 0.01, defaultFadeOutSec: 0.6 },
  { id: 'chapter-transition', label: 'Chapter Transition', category: 'Transitions', description: 'Poised low-to-mid tonal turn separating major story arcs.', defaultDurationSec: 1.8, defaultIntensity: 0.58, defaultVolume: 0.74, defaultFadeInSec: 0.12, defaultFadeOutSec: 0.45 },
  { id: 'gratitude-reveal', label: 'Gratitude Reveal', category: 'Emotion', description: 'Tender major-seventh bloom made for thank-you dedications.', defaultDurationSec: 2.8, defaultIntensity: 0.56, defaultVolume: 0.76, defaultFadeInSec: 0.05, defaultFadeOutSec: 0.8 },
  { id: 'closing-warmth', label: 'Closing Warmth', category: 'Closing', description: 'Settling golden chord cadence bringing a story softly home.', defaultDurationSec: 3.4, defaultIntensity: 0.55, defaultVolume: 0.75, defaultFadeInSec: 0.06, defaultFadeOutSec: 1.2 },
  { id: 'future-chapter-rise', label: 'Future Chapter Rise', category: 'Closing', description: 'Optimistic ascending fifth voicing opening onto the year ahead.', defaultDurationSec: 3.0, defaultIntensity: 0.66, defaultVolume: 0.78, defaultFadeInSec: 0.12, defaultFadeOutSec: 0.8 },
  { id: 'subtle-sparkle-trail', label: 'Subtle Sparkle Trail', category: 'Celebration', description: 'Whisper-light cascade of high harmonics drifting across stereo.', defaultDurationSec: 2.4, defaultIntensity: 0.48, defaultVolume: 0.66, defaultFadeInSec: 0.04, defaultFadeOutSec: 0.65 },
  { id: 'gentle-atmosphere', label: 'Gentle Atmosphere', category: 'Ambience', description: 'Spacious open fifth drone with delicate breeze movement.', defaultDurationSec: 5.5, defaultIntensity: 0.42, defaultVolume: 0.62, defaultFadeInSec: 0.9, defaultFadeOutSec: 1.4 },
  { id: 'cinematic-closing', label: 'Cinematic Closing', category: 'Closing', description: 'Deep resonant final chord with lingering atmospheric tail.', defaultDurationSec: 4.0, defaultIntensity: 0.7, defaultVolume: 0.8, defaultFadeInSec: 0.08, defaultFadeOutSec: 1.5 },
];

export const AMBIENT_SOUNDSCAPE_TEMPLATES: AmbientSoundscapeTemplate[] = [
  { id: 'warm-evening-pad', label: 'Warm Evening Pad', description: 'Slow evolving harmonic pad designed to loop effortlessly behind full stories.', defaultDurationSec: 45, defaultIntensity: 0.5 },
  { id: 'gentle-rain-window', label: 'Gentle Rain on Window', description: 'Calm stereo rainfall ambience with zero harsh hiss for letters and journals.', defaultDurationSec: 45, defaultIntensity: 0.45 },
  { id: 'soft-tape-hearth', label: 'Soft Tape & Hearth', description: 'Analog warmth, quiet drone, and delicate vinyl-like texture for nostalgia.', defaultDurationSec: 60, defaultIntensity: 0.48 },
  { id: 'ocean-horizon', label: 'Ocean Horizon', description: 'Slow rolling coastal surf texture for travel reels and reflective chapters.', defaultDurationSec: 60, defaultIntensity: 0.52 },
  { id: 'forest-dusk', label: 'Forest Dusk', description: 'Airy twilight bed with warm low resonance and gentle breeze swells.', defaultDurationSec: 60, defaultIntensity: 0.44 },
  { id: 'starlight-drone', label: 'Starlight Atmosphere', description: 'Luminous shimmering ambient chord drone ideal for New Year & closing frames.', defaultDurationSec: 45, defaultIntensity: 0.5 },
];

const LEGACY_KIND_MAP: Record<string, ProceduralSfxKind> = {
  'soft-chime': 'soft-opening-chime',
  'notification-tone': 'joyful-accent',
  'short-whoosh': 'smooth-whoosh',
  'gentle-transition': 'chapter-transition',
  'celebration-tone': 'celebration-sparkle',
  'ambient-pad': 'warm-ambient-pad',
  'memory-reveal': 'warm-memory-reveal',
  'cinematic-impact': 'deep-cinematic-impact',
};

function deterministicNoise(index: number, seedOffset = 0): number {
  const x = Math.sin((index + seedOffset * 9137) * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function normalizeSfxKind(kind: ProceduralSfxKind): Exclude<ProceduralSfxKind, 'soft-chime' | 'notification-tone' | 'short-whoosh' | 'gentle-transition' | 'celebration-tone' | 'ambient-pad' | 'memory-reveal' | 'cinematic-impact'> {
  return (LEGACY_KIND_MAP[kind] || kind) as Exclude<ProceduralSfxKind, 'soft-chime' | 'notification-tone' | 'short-whoosh' | 'gentle-transition' | 'celebration-tone' | 'ambient-pad' | 'memory-reveal' | 'cinematic-impact'>;
}

export function clampProceduralSfxConfig(config: ProceduralSfxConfig): Required<ProceduralSfxConfig> {
  const normalizedKind = normalizeSfxKind(config.kind);
  const template = PROCEDURAL_SFX_TEMPLATES.find(t => t.id === normalizedKind) || PROCEDURAL_SFX_TEMPLATES[0];
  const durationSec = Math.max(0.3, Math.min(12.0, Number(config.durationSec) || template.defaultDurationSec));
  return {
    kind: template.id,
    title: (config.title || `${template.label} (Generated)`).trim().slice(0, 100),
    durationSec,
    intensity: Math.max(0.1, Math.min(1.0, Number(config.intensity) || template.defaultIntensity)),
    volume: Math.max(0.1, Math.min(1.0, Number(config.volume) || template.defaultVolume)),
    variation: Math.max(0, Math.min(1, Number(config.variation) || 0)),
    fadeInSec: Math.max(0, Math.min(Math.min(2, durationSec * 0.45), config.fadeInSec ?? template.defaultFadeInSec)),
    fadeOutSec: Math.max(0, Math.min(Math.min(3, durationSec * 0.5), config.fadeOutSec ?? template.defaultFadeOutSec)),
    pitchSemitones: Math.max(-12, Math.min(12, Math.round(Number(config.pitchSemitones) || 0))),
  };
}

function encodeStereoWavBytes(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array {
  const numSamples = Math.min(left.length, right.length);
  const dataSize = numSamples * 4;
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) wav[offset + i] = str.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }
  return wav;
}

/**
 * Generates genuine stereo 44.1 kHz 16-bit PCM WAV audio directly from deterministic DSP synthesis.
 */
export function synthesizeProceduralSfxWav(rawConfig: ProceduralSfxConfig): {
  wavBytes: Uint8Array;
  durationSec: number;
  sampleRate: number;
  channels: 2;
} {
  const cfg = clampProceduralSfxConfig(rawConfig);
  const sampleRate = 44100;
  const numSamples = Math.max(13230, Math.floor(cfg.durationSec * sampleRate));
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);
  const twoPi = Math.PI * 2;
  const dur = numSamples / sampleRate;
  const pitchMul = Math.pow(2, cfg.pitchSemitones / 12);
  const vShift = 1 + (cfg.variation - 0.5) * 0.08;
  const seedOff = Math.round(cfg.variation * 100);

  let lpStateL = 0;
  let lpStateR = 0;
  let hpState = 0;
  let prevNoise = 0;

  const addNotes = (
    freqs: number[],
    stepSec: number,
    decayRate: number,
    t: number,
    amp: number,
    overtone = 0.25,
    attack = 0.014
  ): [number, number] => {
    let sumL = 0;
    let sumR = 0;
    for (let n = 0; n < freqs.length; n++) {
      const nt = t - n * stepSec;
      if (nt < 0) continue;
      const env = Math.min(1, nt / attack) * Math.exp(-nt * decayRate);
      const f = freqs[n] * pitchMul;
      const tone = Math.sin(twoPi * f * nt) + Math.sin(twoPi * f * 2 * nt) * overtone * cfg.intensity;
      const pan = freqs.length > 1 ? n / (freqs.length - 1) : 0.5;
      sumL += tone * env * amp * (1 - pan * 0.45);
      sumR += tone * env * amp * (0.55 + pan * 0.45);
    }
    return [sumL, sumR];
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = t / dur;
    let l = 0;
    let r = 0;

    switch (cfg.kind) {
      case 'soft-opening-chime': {
        [l, r] = addNotes([523.25 * vShift, 659.25, 783.99], 0.075, 2.2 / Math.max(0.5, dur * 0.6), t, 0.34, 0.32, 0.012);
        break;
      }
      case 'cinematic-opening-rise': {
        const rise = Math.pow(progress, 1.8) * Math.sin(Math.PI * Math.min(1, progress * 1.04));
        const base = (110 + progress * 120 * cfg.intensity) * pitchMul * vShift;
        const chord = Math.sin(twoPi * base * t) * 0.32 + Math.sin(twoPi * base * 1.5 * t) * 0.22 + Math.sin(twoPi * base * 2 * t) * 0.16;
        const n = deterministicNoise(i, seedOff);
        lpStateL += (0.015 + progress * 0.14) * (n - lpStateL);
        l = (chord + lpStateL * 0.35) * rise * 0.8;
        r = (chord * 0.96 - lpStateL * 0.28) * rise * 0.8;
        break;
      }
      case 'warm-memory-reveal': {
        [l, r] = addNotes([392.0, 493.88, 587.33, 783.99 * vShift, 987.77], Math.min(0.14, dur / 7), 2.1, t, 0.28, 0.24, 0.015);
        break;
      }
      case 'gentle-page-turn': {
        const n = deterministicNoise(i, seedOff);
        hpState = 0.78 * (hpState + n - prevNoise);
        prevNoise = n;
        const env = Math.pow(Math.sin(Math.PI * progress), 1.3) * (0.65 + 0.35 * Math.sin(progress * Math.PI * 3));
        l = hpState * env * 0.28 * (1 - progress * 0.35);
        r = hpState * env * 0.28 * (0.65 + progress * 0.35);
        break;
      }
      case 'film-camera-shutter': {
        const n = deterministicNoise(i, seedOff);
        const click1 = t < 0.045 ? n * Math.exp(-t * 95) * 0.78 : 0;
        const click2 = t > 0.095 && t < 0.165 ? deterministicNoise(i + 17, seedOff) * Math.exp(-(t - 0.095) * 85) * 0.56 : 0;
        const mech = Math.sin(twoPi * 1240 * pitchMul * t) * Math.exp(-t * 68) * 0.24;
        const v = click1 + click2 + mech;
        l = v;
        r = v * 0.92;
        break;
      }
      case 'photo-transition': {
        const bell = Math.pow(Math.sin(Math.PI * progress), 1.45);
        const n = deterministicNoise(i, seedOff);
        lpStateL += 0.07 * (n - lpStateL);
        const hum = Math.sin(twoPi * (330 + progress * 110) * pitchMul * t) * 0.22;
        l = (lpStateL * 0.38 + hum) * bell;
        r = (lpStateL * 0.32 + hum * 0.98) * bell;
        break;
      }
      case 'smooth-whoosh': {
        const bell = Math.pow(Math.sin(Math.PI * progress), 1.35) * (0.45 + cfg.intensity * 0.55);
        const cutoff = 0.02 + Math.sin(Math.PI * progress) * (0.14 + cfg.intensity * 0.18);
        lpStateL += cutoff * (deterministicNoise(i * 2, seedOff) - lpStateL);
        lpStateR += cutoff * (deterministicNoise(i * 2 + 1, seedOff) - lpStateR);
        const pan = 0.5 + 0.35 * Math.cos(Math.PI * progress);
        l = lpStateL * bell * (1.2 - pan * 0.4);
        r = lpStateR * bell * (0.8 + pan * 0.4);
        break;
      }
      case 'celebration-sparkle': {
        [l, r] = addNotes([523.25, 659.25, 783.99, 1046.5, 1318.5 * vShift], Math.min(0.11, dur / 7), 2.8, t, 0.26, 0.3, 0.01);
        break;
      }
      case 'joyful-accent': {
        const half = dur * 0.35;
        const e1 = Math.min(1, t / 0.008) * Math.exp(-t * 6.5);
        const t2 = Math.max(0, t - half);
        const e2 = t >= half ? Math.min(1, t2 / 0.008) * Math.exp(-t2 * 5.0) : 0;
        const sig = Math.sin(twoPi * 587.33 * pitchMul * t) * e1 * 0.45 + Math.sin(twoPi * 880 * vShift * pitchMul * t2) * e2 * 0.52;
        l = sig;
        r = sig * 0.96;
        break;
      }
      case 'emotional-piano-tone': {
        const notes = [261.63, 329.63, 392.0, 493.88, 587.33 * vShift];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < notes.length; k++) {
          const kt = t - k * 0.025;
          if (kt < 0) continue;
          const f = notes[k] * pitchMul;
          const env = Math.min(1, kt / 0.018) * Math.exp(-kt * (1.2 + k * 0.14));
          const hammer = Math.sin(twoPi * f * kt) + 0.35 * Math.sin(twoPi * f * 2 * kt) * Math.exp(-kt * 2.5) + 0.1 * Math.sin(twoPi * f * 3 * kt);
          sL += hammer * env * (0.22 - k * 0.015);
          sR += hammer * env * (0.17 + k * 0.015);
        }
        l = sL;
        r = sR;
        break;
      }
      case 'warm-ambient-pad': {
        const freqs = [196.0, 246.94, 293.66, 392.0 * vShift];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < freqs.length; k++) {
          const f = freqs[k] * pitchMul;
          const det = 1 + (k - 1.5) * 0.0028 * cfg.intensity;
          const lfo = 0.85 + 0.15 * Math.sin(twoPi * (0.22 + k * 0.07) * t);
          sL += Math.sin(twoPi * f * det * t) * lfo * 0.22;
          sR += Math.sin(twoPi * f * (2 - det) * t + 0.3) * lfo * 0.22;
        }
        l = sL;
        r = sR;
        break;
      }
      case 'gentle-orchestral-swell': {
        const bell = Math.pow(Math.sin(Math.PI * progress), 1.45);
        const freqs = [220, 261.63, 329.63, 392.0, 493.88 * vShift];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < freqs.length; k++) {
          const f = freqs[k] * pitchMul;
          const vib = 1 + 0.003 * Math.sin(twoPi * (4.6 + k * 0.2) * t);
          const v = Math.sin(twoPi * f * vib * t) * 0.7 + Math.sin(twoPi * f * 2 * vib * t) * 0.22;
          sL += v * (0.22 - k * 0.02);
          sR += v * (0.14 + k * 0.02);
        }
        l = sL * bell;
        r = sR * bell;
        break;
      }
      case 'deep-cinematic-impact': {
        const attack = Math.min(1, t / 0.012);
        const subDecay = Math.exp(-t * (1.8 / Math.max(0.5, dur * 0.45)));
        const pitchDrop = (98 * Math.exp(-t * 4.5) + 42) * pitchMul;
        const sub = Math.sin(twoPi * pitchDrop * t) * attack * subDecay * (0.65 + cfg.intensity * 0.35);
        const tail = Math.sin(twoPi * 220 * pitchMul * t) * Math.exp(-t * 1.4) * 0.22 * cfg.intensity;
        const burst = deterministicNoise(i, seedOff) * Math.exp(-t * 14) * 0.35 * cfg.intensity;
        lpStateL += 0.18 * (burst - lpStateL);
        l = Math.tanh((sub + tail + lpStateL) * 1.15) * 0.8;
        r = Math.tanh((sub + tail * 0.92 + lpStateL * 0.85) * 1.15) * 0.8;
        break;
      }
      case 'soft-heartbeat-ambience': {
        const period = 0.95;
        const ph = (t % period) / period;
        const beat1 = ph < 0.16 ? Math.sin((ph / 0.16) * Math.PI) : 0;
        const beat2 = ph > 0.22 && ph < 0.35 ? Math.sin(((ph - 0.22) / 0.13) * Math.PI) * 0.7 : 0;
        const pulse = (beat1 + beat2) * Math.sin(twoPi * 62 * pitchMul * t) * (0.45 + cfg.intensity * 0.35);
        const pad = Math.sin(twoPi * 124 * pitchMul * t) * 0.08;
        l = pulse + pad;
        r = pulse + pad;
        break;
      }
      case 'nostalgic-tape-start': {
        const speedUp = 1 - Math.exp(-t * 3.8);
        const motor = Math.sin(twoPi * (135 * speedUp + 55) * pitchMul * t) * 0.18 * Math.exp(-t * 0.9);
        const hiss = deterministicNoise(i, seedOff) * (0.08 + 0.06 * cfg.intensity);
        lpStateL += 0.22 * (hiss - lpStateL);
        const clunk = t < 0.07 ? deterministicNoise(i + 5, seedOff) * Math.exp(-t * 50) * 0.45 : 0;
        l = motor + lpStateL + clunk;
        r = motor * 0.95 + lpStateL * 0.9 + clunk * 0.85;
        break;
      }
      case 'film-projector-ambience': {
        const tickFreq = 18;
        const tickPos = (t * tickFreq) % 1;
        const tick = tickPos < 0.09 ? deterministicNoise(i, seedOff) * Math.exp(-tickPos * 45) * 0.26 * cfg.intensity : 0;
        const room = Math.sin(twoPi * 96 * pitchMul * t) * 0.06;
        lpStateL += 0.05 * (deterministicNoise(i + 9, seedOff) * 0.08 - lpStateL);
        l = tick + room + lpStateL;
        r = tick * 0.85 + room + lpStateL;
        break;
      }
      case 'celebration-burst': {
        const [cL, cR] = addNotes([523.25, 659.25, 783.99, 987.77, 1318.5 * vShift], 0.045, 2.2, t, 0.26, 0.36, 0.008);
        const pop = t < 0.22 ? deterministicNoise(i, seedOff) * Math.exp(-t * 18) * 0.34 * cfg.intensity : 0;
        l = cL + pop;
        r = cR + pop * 0.92;
        break;
      }
      case 'chapter-transition': {
        const bell = Math.pow(Math.sin(Math.PI * progress), 1.55);
        const f = (220 + progress * 140 * cfg.intensity) * pitchMul * vShift;
        const pad = Math.sin(twoPi * f * t) * 0.38 + Math.sin(twoPi * f * 1.5 * t) * 0.22;
        lpStateL += 0.06 * (deterministicNoise(i, seedOff) * 0.09 - lpStateL);
        l = (pad + lpStateL) * bell * 0.65;
        r = (pad * 0.96 - lpStateL) * bell * 0.65;
        break;
      }
      case 'gratitude-reveal': {
        [l, r] = addNotes([293.66, 369.99, 440.0, 554.37, 659.25 * vShift], 0.11, 1.55, t, 0.25, 0.22, 0.025);
        break;
      }
      case 'closing-warmth': {
        [l, r] = addNotes([392.0, 329.63, 293.66, 261.63 * vShift], 0.16, 1.35, t, 0.28, 0.2, 0.03);
        break;
      }
      case 'future-chapter-rise': {
        [l, r] = addNotes([261.63, 392.0, 523.25, 587.33, 783.99 * vShift], 0.14, 1.5, t, 0.25, 0.26, 0.025);
        break;
      }
      case 'subtle-sparkle-trail': {
        [l, r] = addNotes([880, 1046.5, 1174.66, 1318.5, 1567.98 * vShift, 1760], Math.min(0.18, dur / 8), 3.4, t, 0.16, 0.25, 0.01);
        break;
      }
      case 'gentle-atmosphere': {
        const freqs = [146.83, 220.0, 293.66 * vShift];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < freqs.length; k++) {
          const f = freqs[k] * pitchMul;
          const mod = 0.8 + 0.2 * Math.sin(twoPi * (0.14 + k * 0.06) * t);
          sL += Math.sin(twoPi * f * t) * mod * 0.24;
          sR += Math.sin(twoPi * f * 1.003 * t + 0.5) * mod * 0.24;
        }
        lpStateL += 0.03 * (deterministicNoise(i, seedOff) * 0.06 - lpStateL);
        l = sL + lpStateL;
        r = sR + lpStateL * 0.8;
        break;
      }
      case 'cinematic-closing': {
        const decay = Math.exp(-t * 0.95);
        const freqs = [130.81, 196.0, 261.63, 329.63, 392.0 * vShift];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < freqs.length; k++) {
          const f = freqs[k] * pitchMul;
          const v = Math.sin(twoPi * f * t) + 0.25 * Math.sin(twoPi * f * 2 * t) * cfg.intensity;
          sL += v * decay * 0.19;
          sR += v * decay * 0.18;
        }
        l = Math.tanh(sL * 1.1) * 0.85;
        r = Math.tanh(sR * 1.1) * 0.85;
        break;
      }
    }

    // Smooth configurable fade-in / fade-out envelope
    let env = 1;
    if (cfg.fadeInSec > 0 && t < cfg.fadeInSec) {
      env *= Math.max(0, t / cfg.fadeInSec);
    }
    if (cfg.fadeOutSec > 0 && dur - t < cfg.fadeOutSec) {
      env *= Math.max(0, (dur - t) / cfg.fadeOutSec);
    }
    const safetyTail = i > numSamples - 220 ? (numSamples - i) / 220 : 1;
    left[i] = Math.max(-1, Math.min(1, l * cfg.volume * env * safetyTail));
    right[i] = Math.max(-1, Math.min(1, r * cfg.volume * env * safetyTail));
  }

  return {
    wavBytes: encodeStereoWavBytes(left, right, sampleRate),
    durationSec: Math.round(cfg.durationSec * 10) / 10,
    sampleRate,
    channels: 2,
  };
}

/**
 * Generates a longer (30–120s) seamless looping ambient soundscape using a true
 * equal-power circular crossfade so the loop boundary clicks zero times.
 */
export function synthesizeAmbientSoundscapeWav(rawConfig: AmbientSoundscapeConfig): {
  wavBytes: Uint8Array;
  durationSec: number;
  sampleRate: number;
  channels: 2;
  boundaryDelta: number;
} {
  const durationSec = Math.max(30, Math.min(120, Number(rawConfig.durationSec) || 45));
  const intensity = Math.max(0.1, Math.min(1.0, Number(rawConfig.intensity) || 0.5));
  const volume = Math.max(0.1, Math.min(1.0, Number(rawConfig.volume) || 0.7));
  const crossfadeSec = Math.max(1.5, Math.min(4.0, Number(rawConfig.crossfadeSec) || 2.5));

  // Use 22050 Hz stereo for long ambient soundscapes to keep local IndexedDB blobs crisp & compact (~5–15 MB).
  const sampleRate = 22050;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const fadeSamples = Math.min(Math.floor(totalSamples / 4), Math.floor(crossfadeSec * sampleRate));
  const renderSamples = totalSamples + fadeSamples;

  const rawL = new Float32Array(renderSamples);
  const rawR = new Float32Array(renderSamples);
  const twoPi = Math.PI * 2;
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < renderSamples; i++) {
    const t = i / sampleRate;
    const nL = deterministicNoise(i * 2, 77);
    const nR = deterministicNoise(i * 2 + 1, 77);

    switch (rawConfig.kind) {
      case 'warm-evening-pad': {
        const chord = [130.81, 196.0, 246.94, 293.66];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < chord.length; k++) {
          const swell = 0.72 + 0.28 * Math.sin(twoPi * (0.045 + k * 0.017) * t);
          sL += Math.sin(twoPi * chord[k] * (1 + k * 0.001) * t) * swell * 0.2;
          sR += Math.sin(twoPi * chord[k] * (1 - k * 0.001) * t + 0.4) * swell * 0.2;
        }
        rawL[i] = sL * (0.65 + intensity * 0.35);
        rawR[i] = sR * (0.65 + intensity * 0.35);
        break;
      }
      case 'gentle-rain-window': {
        lpL += (0.09 + intensity * 0.06) * (nL - lpL);
        lpR += (0.09 + intensity * 0.06) * (nR - lpR);
        const swell = 0.8 + 0.2 * Math.sin(twoPi * 0.06 * t);
        rawL[i] = lpL * 0.32 * swell;
        rawR[i] = lpR * 0.32 * swell;
        break;
      }
      case 'soft-tape-hearth': {
        lpL += 0.03 * (nL - lpL);
        lpR += 0.03 * (nR - lpR);
        const drone = Math.sin(twoPi * 110 * t) * 0.09 + Math.sin(twoPi * 165 * t) * 0.05;
        const crackle = (i % 4127 === 0 || i % 7019 === 0) ? deterministicNoise(i, 99) * 0.14 * intensity : 0;
        rawL[i] = lpL * 0.26 + drone + crackle;
        rawR[i] = lpR * 0.26 + drone - crackle * 0.6;
        break;
      }
      case 'ocean-horizon': {
        const wave = Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.09 * t), 1.6);
        lpL += (0.03 + wave * 0.09) * (nL - lpL);
        lpR += (0.03 + wave * 0.09) * (nR - lpR);
        rawL[i] = lpL * (0.28 + wave * 0.25) * (0.6 + intensity * 0.4);
        rawR[i] = lpR * (0.28 + wave * 0.25) * (0.6 + intensity * 0.4);
        break;
      }
      case 'forest-dusk': {
        lpL += 0.045 * (nL - lpL);
        lpR += 0.045 * (nR - lpR);
        const breeze = 0.65 + 0.35 * Math.sin(twoPi * 0.055 * t);
        const airTone = Math.sin(twoPi * 174.61 * t) * 0.04 + Math.sin(twoPi * 261.63 * t) * 0.03;
        rawL[i] = (lpL * 0.24 * breeze + airTone) * (0.65 + intensity * 0.35);
        rawR[i] = (lpR * 0.24 * breeze + airTone * 0.94) * (0.65 + intensity * 0.35);
        break;
      }
      case 'starlight-drone': {
        const notes = [196.0, 293.66, 392.0, 493.88];
        let sL = 0;
        let sR = 0;
        for (let k = 0; k < notes.length; k++) {
          const lfo = 0.78 + 0.22 * Math.sin(twoPi * (0.07 + k * 0.025) * t);
          sL += Math.sin(twoPi * notes[k] * t) * lfo * 0.16;
          sR += Math.sin(twoPi * notes[k] * 1.0018 * t + 0.6) * lfo * 0.16;
        }
        rawL[i] = sL * (0.6 + intensity * 0.4);
        rawR[i] = sR * (0.6 + intensity * 0.4);
        break;
      }
    }
  }

  // Equal-power circular crossfade tail onto head so end wraps seamlessly into start.
  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    outL[i] = rawL[i] * volume;
    outR[i] = rawR[i] * volume;
  }
  for (let j = 0; j < fadeSamples; j++) {
    const p = j / fadeSamples; // 0 .. 1
    const tailWeight = Math.cos(p * Math.PI * 0.5);
    const headWeight = Math.sin(p * Math.PI * 0.5);
    outL[j] = (rawL[totalSamples + j] * tailWeight + rawL[j] * headWeight) * volume;
    outR[j] = (rawR[totalSamples + j] * tailWeight + rawR[j] * headWeight) * volume;
  }

  const boundaryDelta = Math.max(
    Math.abs(outL[0] - outL[totalSamples - 1]),
    Math.abs(outR[0] - outR[totalSamples - 1])
  );

  return {
    wavBytes: encodeStereoWavBytes(outL, outR, sampleRate),
    durationSec,
    sampleRate,
    channels: 2,
    boundaryDelta,
  };
}

export function buildProceduralSfxBlob(config: ProceduralSfxConfig): {
  blob: Blob;
  durationSec: number;
  sampleRate: number;
  channels: 2;
} {
  const { wavBytes, durationSec, sampleRate, channels } = synthesizeProceduralSfxWav(config);
  return {
    blob: new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' }),
    durationSec,
    sampleRate,
    channels,
  };
}

export function buildAmbientSoundscapeBlob(config: AmbientSoundscapeConfig): {
  blob: Blob;
  durationSec: number;
  sampleRate: number;
  channels: 2;
  boundaryDelta: number;
} {
  const { wavBytes, durationSec, sampleRate, channels, boundaryDelta } = synthesizeAmbientSoundscapeWav(config);
  return {
    blob: new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' }),
    durationSec,
    sampleRate,
    channels,
    boundaryDelta,
  };
}

export function createProceduralSfxAudioAsset(params: {
  id: string;
  mediaBlobId: string;
  config: ProceduralSfxConfig;
  sizeBytes: number;
}): AudioAsset {
  const cfg = clampProceduralSfxConfig(params.config);
  const now = new Date().toISOString();
  const safeSlug = cfg.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || cfg.kind;
  const licence: AudioLicence = {
    licenceId: `proc-sfx-${params.id}`,
    licenceName: 'A Year of Us First-Party Procedural Audio',
    provider: 'A Year of Us · Web Audio Procedural Generator',
    assetType: 'sound-effect',
    reference: `AYOU-PROC-${params.id.slice(-8).toUpperCase()}`,
    permittedTerritories: ['GLOBAL'],
    validFrom: now.slice(0, 10),
    summary: 'Original procedural sound effect synthesized locally in your browser using deterministic Web Audio DSP. Approved for in-app playback, story sync, personal sharing, and video export.',
    rights: {
      websitePlayback: true,
      audiovisualSync: true,
      download: true,
      socialSharing: true,
      userGeneratedExport: true,
      commercialUse: true,
      modificationPermitted: true,
      inAppDistribution: true,
      offlineUse: true,
      attributionRequired: false,
      attributionText: 'Original procedural sound effect created in A Year of Us Sound Studio',
      commercialRestrictions: 'First-party procedurally generated audio owned locally in this workspace.',
      explicitContent: false,
      verificationStatus: 'verified',
      lifecycleState: 'approved',
    },
  };

  return {
    id: params.id,
    mediaBlobId: params.mediaBlobId,
    title: cfg.title,
    artist: 'A Year of Us Procedural Synth',
    fileName: `${safeSlug}.wav`,
    mimeType: 'audio/wav',
    sizeBytes: params.sizeBytes,
    durationSec: cfg.durationSec,
    sampleRate: 44100,
    channels: 2,
    createdAt: now,
    source: 'original-sound',
    originLabel: 'Procedural Web Audio Effect',
    privateLocalOnly: true,
    userRightsConfirmed: true,
    userRightsConfirmedAt: now,
    licence,
    notes: `Kind: ${cfg.kind} · Duration: ${cfg.durationSec.toFixed(1)}s · Intensity: ${Math.round(cfg.intensity * 100)}% · Pitch: ${cfg.pitchSemitones >= 0 ? '+' : ''}${cfg.pitchSemitones}st`,
  };
}
