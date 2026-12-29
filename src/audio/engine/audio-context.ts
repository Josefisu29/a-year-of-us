let sharedAudioContext: AudioContext | null = null;

/**
 * Provides a single shared Web Audio context across the Sound Studio and
 * Wrapped Studio, resuming safely after a user gesture on mobile browsers.
 */
export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

export async function ensureAudioContextResumed(): Promise<AudioContext | null> {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }
  return ctx;
}

export async function closeSharedAudioContext(): Promise<void> {
  if (!sharedAudioContext) return;
  const ctx = sharedAudioContext;
  sharedAudioContext = null;
  if (ctx.state !== 'closed') {
    await ctx.close().catch(() => {});
  }
}
