/**
 * Optional, autoplay-safe Web Audio API ambient synthesizer for Living Countdowns.
 * Works alongside licensed Sound Studio tracks so every celebration has a gentle,
 * zero-dependency atmospheric soundscape when explicitly enabled by the user.
 */

export type SynthAtmosphereMood =
  | 'cinematic'
  | 'warm'
  | 'romantic'
  | 'serene'
  | 'celebratory';

const MOOD_CHORDS: Record<SynthAtmosphereMood, number[]> = {
  cinematic: [130.81, 196.0, 246.94, 293.66], // Cmaj9
  warm: [146.83, 220.0, 277.18, 329.63], // Dmaj7
  romantic: [174.61, 220.0, 261.63, 329.63], // Fmaj7
  serene: [164.81, 246.94, 293.66, 392.0], // Em9
  celebratory: [196.0, 246.94, 293.66, 392.0], // Gadd9
};

export function resolveMoodForTheme(themeId?: string): SynthAtmosphereMood {
  if (!themeId) return 'cinematic';
  if (themeId === 'valentines' || themeId === 'personal-rose' || themeId === 'dawn-lilac') {
    return 'romantic';
  }
  if (themeId === 'christmas' || themeId === 'personal-gold' || themeId === 'seasonal') {
    return 'warm';
  }
  if (themeId === 'cultural' || themeId === 'personal-evergreen') {
    return 'serene';
  }
  if (themeId === 'independence') {
    return 'celebratory';
  }
  return 'cinematic';
}

export class AtmosphereSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscillators: OscillatorNode[] = [];
  private lfo: OscillatorNode | null = null;
  private isPlaying = false;
  private volume = 0.25;
  private mood: SynthAtmosphereMood = 'cinematic';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public start(mood: SynthAtmosphereMood = this.mood, volume = this.volume): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    this.stopNodesOnly();
    this.mood = mood;
    this.volume = Math.max(0, Math.min(1, volume));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
    filter.Q.value = 0.7;
    filter.connect(this.masterGain);

    // Subtle slow breathing LFO on the lowpass cutoff
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    this.lfo = lfo;

    const freqs = MOOD_CHORDS[mood] || MOOD_CHORDS.cinematic;
    this.padOscillators = freqs.map((freq, idx) => {
      const osc = ctx.createOscillator();
      const voiceGain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = idx % 2 === 0 ? -4 : 4;
      voiceGain.gain.value = 0.16 / freqs.length;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start();
      return osc;
    });

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(this.volume * 0.45, now + 1.4);
    this.isPlaying = true;
    return true;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.ctx || !this.masterGain || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.volume * 0.45, now, 0.12);
  }

  public playTick(accent = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.volume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 880 : 587.33, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.min(0.22, this.volume * 0.25), now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playRevealChord(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      env.gain.setValueAtTime(0.0001, now + i * 0.045);
      env.gain.linearRampToValueAtTime(Math.min(0.14, this.volume * 0.18), now + i * 0.045 + 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 2.2);
      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 2.3);
    });
  }

  public stop(): void {
    if (this.ctx && this.masterGain && this.isPlaying) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    this.stopNodesOnly();
    this.isPlaying = false;
  }

  private stopNodesOnly(): void {
    for (const osc of this.padOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.padOscillators = [];
    if (this.lfo) {
      try {
        this.lfo.stop();
        this.lfo.disconnect();
      } catch {
        // Ignore
      }
      this.lfo = null;
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
