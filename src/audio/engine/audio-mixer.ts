export interface FadeEnvelopeParams {
  currentTimeSec: number;
  clipStartSec: number;
  clipEndSec: number;
  baseVolume: number;
  fadeInSec: number;
  fadeOutSec: number;
}

/**
 * Pure gain calculation for clip fade-in, fade-out, and music ducking.
 */
export function computeTrackGainAtTime(params: FadeEnvelopeParams): number {
  const { currentTimeSec, clipStartSec, clipEndSec, baseVolume, fadeInSec, fadeOutSec } = params;
  const clampedBase = Math.max(0, Math.min(1, baseVolume));
  if (currentTimeSec < clipStartSec || (clipEndSec > clipStartSec && currentTimeSec > clipEndSec)) {
    return 0;
  }
  let gain = clampedBase;
  const elapsed = currentTimeSec - clipStartSec;
  if (fadeInSec > 0 && elapsed < fadeInSec) {
    gain *= Math.max(0, Math.min(1, elapsed / fadeInSec));
  }
  if (fadeOutSec > 0 && clipEndSec > clipStartSec) {
    const remaining = clipEndSec - currentTimeSec;
    if (remaining < fadeOutSec) {
      gain *= Math.max(0, Math.min(1, remaining / fadeOutSec));
    }
  }
  return Math.max(0, Math.min(1, Math.round(gain * 1000) / 1000));
}

export function applyNarrationDucking(musicGain: number, narrationActive: boolean, duckingFactor = 0.35): number {
  if (!narrationActive) return Math.max(0, Math.min(1, musicGain));
  return Math.max(0, Math.min(1, musicGain * Math.max(0.1, Math.min(1, duckingFactor))));
}
