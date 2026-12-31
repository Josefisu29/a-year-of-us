import {
  applyServerClockSample,
  getAuthoritativeNowMs,
  getBackendMountedHint,
  getServerClockOffsetMs,
  notifyClockListeners,
  resetClockCachesForTest,
  setBackendMountedHint,
  subscribeAuthoritativeTick,
  syncServerClock,
} from './countdownClock';

export {
  applyServerClockSample,
  getAuthoritativeNowMs,
  getBackendMountedHint,
  getServerClockOffsetMs,
  notifyClockListeners,
  resetClockCachesForTest,
  setBackendMountedHint,
  subscribeAuthoritativeTick,
  syncServerClock,
};

export interface ClockSyncStatus {
  serverOffsetMs: number;
  synced: boolean;
  authoritativeNowMs: number;
  isDriftSignificant: boolean;
}

/**
 * High-level clock synchronization query returning current offset and drift status.
 * Clock drift >= 2000ms is flagged as significant for warnings or automatic sync trigger.
 */
export function getClockSyncStatus(): ClockSyncStatus {
  const offset = getServerClockOffsetMs();
  const authoritativeNow = getAuthoritativeNowMs();
  return {
    serverOffsetMs: offset,
    synced: getBackendMountedHint()?.available ?? false,
    authoritativeNowMs: authoritativeNow,
    isDriftSignificant: Math.abs(offset) >= 2000,
  };
}
