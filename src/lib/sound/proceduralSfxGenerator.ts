import type { AudioAsset, AudioLicence } from '../../types/soundStudio';

export type ProceduralSfxKind =
  | 'soft-chime'
  | 'notification-tone'
  | 'short-whoosh'
  | 'gentle-transition'
  | 'celebration-tone'
  | 'ambient-pad'
  | 'memory-reveal'
  | 'cinematic-impact';

export interface ProceduralSfxTemplate {
  id: ProceduralSfxKind;
  label: string;
  description: string;
  defaultDurationSec: number;
  defaultIntensity: number;
  defaultVolume: number;
}

export interface ProceduralSfxConfig {
  kind: ProceduralSfxKind;
  title?: string;
  durationSec: number; // 0.3 .. 6.0
  intensity: number;   // 0.1 .. 1.0
  volume: number;      // 0.1 .. 1.0
}

export const PROCEDURAL_SFX_TEMPLATES: ProceduralSfxTemplate[] = [
  {
    id: 'soft-chime',
    label: 'Soft Chime',
    description: 'Delicate crystalline harmonic chime for chapter opens and warm highlights.',
    defaultDurationSec: 1.8,
    defaultIntensity: 0.55,
    defaultVolume: 0.78,
  },
  {
    id: 'notification-tone',
    label: 'Simple Notification Tone',
    description: 'Clean two-note wooden bell ping for keepsake milestones and letters.',
    defaultDurationSec: 0.8,
    defaultIntensity: 0.6,
    defaultVolume: 0.75,
  },
  {
    id: 'short-whoosh',
    label: 'Short Whoosh',
    description: 'Smooth air-filtered swoosh for scene wipes and photo transitions.',
    defaultDurationSec: 1.1,
    defaultIntensity: 0.65,
    defaultVolume: 0.72,
  },
  {
    id: 'gentle-transition',
    label: 'Gentle Transition',
    description: 'Warm filtered swell bridging reflective scenes without jarring cuts.',
    defaultDurationSec: 1.6,
    defaultIntensity: 0.5,
    defaultVolume: 0.74,
  },
  {
    id: 'celebration-tone',
    label: 'Celebration Tone',
    description: 'Bright ascending major triad sparkle for birthdays and happy achievements.',
    defaultDurationSec: 2.0,
    defaultIntensity: 0.75,
    defaultVolume: 0.8,
  },
  {
    id: 'ambient-pad',
    label: 'Ambient Pad',
    description: 'Lush warm chord bed for quiet memories, journals, and closing dedications.',
    defaultDurationSec: 4.5,
    defaultIntensity: 0.45,
    defaultVolume: 0.68,
  },
  {
    id: 'memory-reveal',
    label: 'Memory Reveal',
    description: 'Rising shimmer arpeggio that lands softly as a special photograph appears.',
    defaultDurationSec: 2.2,
    defaultIntensity: 0.65,
    defaultVolume: 0.78,
  },
  {
    id: 'cinematic-impact',
    label: 'Simple Cinematic Impact',
    description: 'Deep warm sub-boom with golden shimmer tail for year-in-review title reveals.',
    defaultDurationSec: 2.4,
    defaultIntensity: 0.8,
    defaultVolume: 0.82,
  },
];

function deterministicNoise(index: number): number {
  const x = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function clampProceduralSfxConfig(config: ProceduralSfxConfig): Required<ProceduralSfxConfig> {
  const template = PROCEDURAL_SFX_TEMPLATES.find(t => t.id === config.kind) || PROCEDURAL_SFX_TEMPLATES[0];
  return {
    kind: template.id,
    title: (config.title || `${template.label} (Generated)`).trim().slice(0, 100),
    durationSec: Math.max(0.3, Math.min(6.0, Number(config.durationSec) || template.defaultDurationSec)),
    intensity: Math.max(0.1, Math.min(1.0, Number(config.intensity) || template.defaultIntensity)),
    volume: Math.max(0.1, Math.min(1.0, Number(config.volume) || template.defaultVolume)),
  };
}

/**
 * Generates genuine stereo 44.1 kHz 16-bit PCM WAV audio directly from procedural DSP synthesis.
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

  let lpStateL = 0;
  let lpStateR = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = t / dur;
    let l = 0;
    let r = 0;

    switch (cfg.kind) {
      case 'soft-chime': {
        const attack = Math.min(1, t / 0.015);
        const decay = Math.exp(-t * (2.4 / Math.max(0.5, dur * 0.6)));
        const base = 523.25 * (0.94 + cfg.intensity * 0.14);
        const s1 = Math.sin(twoPi * base * t);
        const s2 = Math.sin(twoPi * base * 1.5 * t) * (0.45 * cfg.intensity);
        const s3 = Math.sin(twoPi * base * 2.0 * t + 0.4) * (0.28 * cfg.intensity);
        const env = attack * decay;
        l = (s1 + s2 * 0.8 + s3) * env * 0.45;
        r = (s1 + s2 + s3 * 0.75) * env * 0.45;
        break;
      }
      case 'notification-tone': {
        const half = dur * 0.38;
        const f1 = 587.33;
        const f2 = 880.0 * (0.95 + cfg.intensity * 0.1);
        const e1 = t < half ? Math.min(1, t / 0.008) * Math.exp(-t * 6.5) : Math.exp(-t * 6.5);
        const t2 = Math.max(0, t - half);
        const e2 = t >= half ? Math.min(1, t2 / 0.008) * Math.exp(-t2 * 5.2) : 0;
        const sig = Math.sin(twoPi * f1 * t) * e1 * 0.55 + Math.sin(twoPi * f2 * t2) * e2 * 0.6;
        l = sig * 0.75;
        r = sig * 0.75;
        break;
      }
      case 'short-whoosh': {
        const bell = Math.sin(Math.PI * progress);
        const env = Math.pow(bell, 1.35) * (0.45 + cfg.intensity * 0.55);
        const cutoff = 0.02 + Math.sin(Math.PI * progress) * (0.14 + cfg.intensity * 0.18);
        const nL = deterministicNoise(i * 2);
        const nR = deterministicNoise(i * 2 + 1);
        lpStateL += cutoff * (nL - lpStateL);
        lpStateR += cutoff * (nR - lpStateR);
        const pan = 0.5 + 0.35 * Math.cos(Math.PI * progress);
        l = lpStateL * env * (1.2 - pan * 0.4);
        r = lpStateR * env * (0.8 + pan * 0.4);
        break;
      }
      case 'gentle-transition': {
        const bell = Math.sin(Math.PI * progress);
        const env = Math.pow(bell, 1.6);
        const sweepFreq = 220 + progress * (180 + cfg.intensity * 180);
        const pad =
          Math.sin(twoPi * sweepFreq * t) * 0.4 +
          Math.sin(twoPi * (sweepFreq * 1.25) * t) * 0.28 +
          Math.sin(twoPi * (sweepFreq * 1.5) * t) * 0.18;
        const air = deterministicNoise(i) * 0.08 * cfg.intensity;
        lpStateL += 0.06 * (air - lpStateL);
        l = (pad + lpStateL) * env * 0.55;
        r = (pad * 0.96 - lpStateL) * env * 0.55;
        break;
      }
      case 'celebration-tone': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        const step = Math.min(0.18, dur / 6);
        let sumL = 0;
        let sumR = 0;
        for (let n = 0; n < notes.length; n++) {
          const nt = t - n * step;
          if (nt >= 0) {
            const env = Math.min(1, nt / 0.01) * Math.exp(-nt * (2.8 / Math.max(0.5, dur * 0.5)));
            const tone = Math.sin(twoPi * notes[n] * nt) + Math.sin(twoPi * notes[n] * 2 * nt) * 0.25 * cfg.intensity;
            sumL += tone * env * (n % 2 === 0 ? 0.32 : 0.24);
            sumR += tone * env * (n % 2 === 0 ? 0.24 : 0.32);
          }
        }
        l = sumL;
        r = sumR;
        break;
      }
      case 'ambient-pad': {
        const fadeIn = Math.min(1, t / Math.min(1.0, dur * 0.3));
        const fadeOut = Math.min(1, (dur - t) / Math.min(1.2, dur * 0.35));
        const env = fadeIn * fadeOut;
        const freqs = [196.0, 246.94, 293.66, 392.0];
        let sumL = 0;
        let sumR = 0;
        for (let k = 0; k < freqs.length; k++) {
          const detune = 1 + (k - 1.5) * 0.0025 * cfg.intensity;
          const lfo = 0.85 + 0.15 * Math.sin(twoPi * (0.25 + k * 0.09) * t);
          sumL += Math.sin(twoPi * freqs[k] * detune * t) * lfo * 0.22;
          sumR += Math.sin(twoPi * freqs[k] * (2 - detune) * t + 0.3) * lfo * 0.22;
        }
        l = sumL * env;
        r = sumR * env;
        break;
      }
      case 'memory-reveal': {
        const notes = [392.0, 493.88, 587.33, 783.99, 987.77];
        const step = Math.min(0.14, dur / 7);
        let sumL = 0;
        let sumR = 0;
        for (let n = 0; n < notes.length; n++) {
          const nt = t - n * step;
          if (nt >= 0) {
            const env = Math.min(1, nt / 0.015) * Math.exp(-nt * 2.4);
            const shimmer = Math.sin(twoPi * notes[n] * nt) + Math.sin(twoPi * notes[n] * 2.003 * nt) * 0.2 * cfg.intensity;
            const stereo = n / (notes.length - 1);
            sumL += shimmer * env * (0.34 - stereo * 0.14);
            sumR += shimmer * env * (0.2 + stereo * 0.14);
          }
        }
        l = sumL;
        r = sumR;
        break;
      }
      case 'cinematic-impact': {
        const attack = Math.min(1, t / 0.012);
        const subDecay = Math.exp(-t * (1.8 / Math.max(0.5, dur * 0.45)));
        const pitchDrop = 98 * Math.exp(-t * 4.5) + 42;
        const sub = Math.sin(twoPi * pitchDrop * t) * attack * subDecay * (0.65 + cfg.intensity * 0.35);
        const tail = Math.sin(twoPi * 220 * t) * Math.exp(-t * 1.4) * 0.22 * cfg.intensity;
        const burst = deterministicNoise(i) * Math.exp(-t * 14) * 0.35 * cfg.intensity;
        lpStateL += 0.18 * (burst - lpStateL);
        l = Math.tanh((sub + tail + lpStateL) * 1.15) * 0.78;
        r = Math.tanh((sub + tail * 0.92 + lpStateL * 0.85) * 1.15) * 0.78;
        break;
      }
    }

    const tailFade = i > numSamples - 441 ? (numSamples - i) / 441 : 1;
    left[i] = Math.max(-1, Math.min(1, l * cfg.volume * tailFade));
    right[i] = Math.max(-1, Math.min(1, r * cfg.volume * tailFade));
  }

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
    const ls = left[i] < 0 ? left[i] * 0x8000 : left[i] * 0x7fff;
    const rs = right[i] < 0 ? right[i] * 0x8000 : right[i] * 0x7fff;
    view.setInt16(offset, ls, true);
    view.setInt16(offset + 2, rs, true);
    offset += 4;
  }

  return {
    wavBytes: wav,
    durationSec: Math.round(cfg.durationSec * 10) / 10,
    sampleRate,
    channels: 2,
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
    summary: 'Original procedural sound effect synthesized locally in your browser using the Web Audio API. Approved for in-app playback, story sync, personal sharing, and video export.',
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
    notes: `Kind: ${cfg.kind} · Duration: ${cfg.durationSec.toFixed(1)}s · Intensity: ${Math.round(cfg.intensity * 100)}%`,
  };
}
