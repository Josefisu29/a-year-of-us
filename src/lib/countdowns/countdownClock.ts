// Shared drift-free authoritative UTC clock and phase-aligned tick scheduler

let cachedServerOffsetMs = 0;
let lastTimeSyncAt = 0;
let backendMountedHint: { checkedAtMs: number; available: boolean } | null = null;

const tickListeners = new Set<(nowMs: number) => void>();
let tickTimer: ReturnType<typeof setTimeout> | null = null;
let driftGuardTimer: ReturnType<typeof setInterval> | null = null;
let lifecycleListenersAttached = false;

export function setBackendMountedHint(available: boolean, checkedAtMs = Date.now()): void {
  backendMountedHint = { checkedAtMs, available };
}

export function getBackendMountedHint(): { checkedAtMs: number; available: boolean } | null {
  return backendMountedHint;
}

export function resetClockCachesForTest(): void {
  cachedServerOffsetMs = 0;
  lastTimeSyncAt = 0;
  backendMountedHint = null;
}

export function notifyClockListeners(): void {
  if (tickListeners.size === 0) return;
  const currentNow = getAuthoritativeNowMs();
  for (const listener of Array.from(tickListeners)) {
    try {
      listener(currentNow);
    } catch {
      // Isolate subscriber errors
    }
  }
  if (tickTimer !== null) {
    clearTimeout(tickTimer);
    tickTimer = null;
  }
  scheduleNextAuthoritativeTick();
}

export function applyServerClockSample(clientSentMs: number, serverNowMs: number, clientRecvMs = Date.now()): number {
  if (!Number.isFinite(serverNowMs)) return cachedServerOffsetMs;
  const rttHalf = Math.max(0, Math.round((clientRecvMs - clientSentMs) / 2));
  const nextOffset = serverNowMs + rttHalf - clientRecvMs;
  const offsetDelta = Math.abs(nextOffset - cachedServerOffsetMs);
  cachedServerOffsetMs = nextOffset;
  lastTimeSyncAt = clientRecvMs;
  backendMountedHint = { checkedAtMs: clientRecvMs, available: true };
  if (offsetDelta >= 50) {
    notifyClockListeners();
  }
  return cachedServerOffsetMs;
}

export function getServerClockOffsetMs(): number {
  return cachedServerOffsetMs;
}

export function getAuthoritativeNowMs(): number {
  return Date.now() + cachedServerOffsetMs;
}

export async function syncServerClock(force = false): Promise<{ serverOffsetMs: number; synced: boolean }> {
  if (!force && lastTimeSyncAt && Date.now() - lastTimeSyncAt < 60_000) {
    return { serverOffsetMs: cachedServerOffsetMs, synced: true };
  }
  if (backendMountedHint && !backendMountedHint.available && !force) {
    return { serverOffsetMs: cachedServerOffsetMs, synced: false };
  }
  if (typeof fetch !== 'function') {
    return { serverOffsetMs: cachedServerOffsetMs, synced: false };
  }
  try {
    const t0 = Date.now();
    const res = await fetch('/api/countdowns/time', { cache: 'no-store' });
    const t1 = Date.now();
    const contentType = res.headers?.get?.('content-type') || '';
    if (!res.ok || contentType.toLowerCase().includes('text/html')) {
      return { serverOffsetMs: cachedServerOffsetMs, synced: false };
    }
    const data = (await res.json()) as { serverNowMs?: number };
    if (typeof data.serverNowMs === 'number' && Number.isFinite(data.serverNowMs)) {
      const offset = applyServerClockSample(t0, data.serverNowMs, t1);
      return { serverOffsetMs: offset, synced: true };
    }
    return { serverOffsetMs: cachedServerOffsetMs, synced: false };
  } catch {
    return { serverOffsetMs: cachedServerOffsetMs, synced: false };
  }
}

function handleClockLifecycleWake(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return;
  }
  notifyClockListeners();
  void syncServerClock(true).then(res => {
    if (res.synced) {
      notifyClockListeners();
    }
  });
}

function attachClockLifecycleListeners(): void {
  if (lifecycleListenersAttached || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  lifecycleListenersAttached = true;
  document.addEventListener('visibilitychange', handleClockLifecycleWake);
  window.addEventListener('focus', handleClockLifecycleWake);
  window.addEventListener('online', handleClockLifecycleWake);
}

function detachClockLifecycleListeners(): void {
  if (!lifecycleListenersAttached || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  lifecycleListenersAttached = false;
  document.removeEventListener('visibilitychange', handleClockLifecycleWake);
  window.removeEventListener('focus', handleClockLifecycleWake);
  window.removeEventListener('online', handleClockLifecycleWake);
}

function scheduleNextAuthoritativeTick(): void {
  if (tickTimer !== null || tickListeners.size === 0) return;
  const nowMs = getAuthoritativeNowMs();
  const msIntoSecond = ((nowMs % 1000) + 1000) % 1000;
  // Align right after the whole-second boundary (+8ms) so all mounted timers flip together cleanly
  const delay = Math.max(20, 1008 - msIntoSecond);
  tickTimer = setTimeout(() => {
    tickTimer = null;
    if (tickListeners.size === 0) return;
    const currentNow = getAuthoritativeNowMs();
    for (const listener of Array.from(tickListeners)) {
      try {
        listener(currentNow);
      } catch {
        // Isolate subscriber errors
      }
    }
    scheduleNextAuthoritativeTick();
  }, delay);
}

/**
 * Subscribe to a single shared second-aligned authoritative UTC ticker.
 * All countdown cards, hero counters, and stages share the exact same phase-locked tick.
 */
export function subscribeAuthoritativeTick(listener: (nowMs: number) => void): () => void {
  tickListeners.add(listener);
  attachClockLifecycleListeners();
  if (tickTimer === null) {
    scheduleNextAuthoritativeTick();
  }
  if (driftGuardTimer === null && typeof setInterval === 'function') {
    driftGuardTimer = setInterval(() => {
      if (tickListeners.size === 0) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!lastTimeSyncAt || Date.now() - lastTimeSyncAt >= 90_000) {
        void syncServerClock(true);
      }
    }, 90_000);
    if (typeof (driftGuardTimer as { unref?: () => void }).unref === 'function') {
      (driftGuardTimer as { unref: () => void }).unref();
    }
  }
  return () => {
    tickListeners.delete(listener);
    if (tickListeners.size === 0) {
      if (tickTimer !== null) {
        clearTimeout(tickTimer);
        tickTimer = null;
      }
      if (driftGuardTimer !== null) {
        clearInterval(driftGuardTimer);
        driftGuardTimer = null;
      }
      detachClockLifecycleListeners();
    }
  };
}

