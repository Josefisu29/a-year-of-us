import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ALL_DAILY_KEYS,
  ALL_USAGE_KEYS,
  EMPTY_USAGE_TOTALS,
  computeDailySeries,
  createEmptyDaily,
  getRecentUtcDayKeys,
  getUtcDayKey,
  mapUsageEventToDailyKey,
  sanitizeDaily,
  sanitizeTotals,
  type DailyMetricKey,
  type PublicUsageDaily,
  type PublicUsageTotals,
  type TimeframeDays,
  type UsageMetricKey,
} from './usageAnalytics';

const GLOBAL_COLLECTION = 'publicMetrics';
const GLOBAL_DOC_ID = 'global';
const DAILY_COLLECTION = 'publicMetricsDaily';

const VISITOR_FLAG_KEY = 'ayou_usage_visitor_v1';
const SESSION_FLAG_KEY = 'ayou_usage_session_v1';
const REGISTERED_FLAG_PREFIX = 'ayou_usage_reg_v1_';
const LOCAL_CONTRIB_KEY = 'ayou_usage_local_v1';
const SOUND_PLAY_DEDUPE_KEY = 'ayou_usage_sound_played_v1';

export interface PublicUsageSnapshot {
  totals: PublicUsageTotals;
  daily: PublicUsageDaily[];
  windowDays: TimeframeDays;
  fetchedAt: string;
  localContribution: PublicUsageTotals;
  source: 'firestore' | 'empty';
}

function safeStorageGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function getLocalStorage(): Storage | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

function getSessionStorage(): Storage | undefined {
  return typeof window !== 'undefined' ? window.sessionStorage : undefined;
}

export function loadLocalContribution(): PublicUsageTotals {
  const raw = safeStorageGet(getLocalStorage(), LOCAL_CONTRIB_KEY);
  if (!raw) return { ...EMPTY_USAGE_TOTALS };
  try {
    return sanitizeTotals(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...EMPTY_USAGE_TOTALS };
  }
}

function incrementLocalContribution(keys: readonly UsageMetricKey[]): void {
  const current = loadLocalContribution();
  for (const key of keys) {
    current[key] = Math.min(1_000_000_000, (current[key] || 0) + 1);
  }
  current.updatedAt = new Date().toISOString();
  safeStorageSet(getLocalStorage(), LOCAL_CONTRIB_KEY, JSON.stringify(current));
}

function buildInitialTotalsDoc(activeKeys: Set<UsageMetricKey>): DocumentData {
  const payload: DocumentData = {};
  for (const key of ALL_USAGE_KEYS) {
    payload[key] = activeKeys.has(key) ? 1 : 0;
  }
  payload.createdAt = serverTimestamp();
  payload.updatedAt = serverTimestamp();
  return payload;
}

function buildInitialDailyDoc(dayKey: string, activeKeys: Set<DailyMetricKey>): DocumentData {
  const payload: DocumentData = { dayKey };
  for (const key of ALL_DAILY_KEYS) {
    payload[key] = activeKeys.has(key) ? 1 : 0;
  }
  payload.createdAt = serverTimestamp();
  payload.updatedAt = serverTimestamp();
  return payload;
}

// Single-flight queue ensuring each Firestore update increments any given key by at most +1
let pendingQueue: UsageMetricKey[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
const listeners = new Set<(event: UsageMetricKey) => void>();

export function subscribeLocalUsageEvents(listener: (event: UsageMetricKey) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isOnlineBrowser(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

async function flushQueue(): Promise<void> {
  if (flushing || pendingQueue.length === 0) return;
  if (!isOnlineBrowser()) {
    // Keep local contribution updated; clear remote queue so offline users don't pile up writes
    pendingQueue = [];
    return;
  }

  flushing = true;

  // Take at most one occurrence of each distinct metric key per transaction so rules (+1 max) always pass
  const batchKeys = new Set<UsageMetricKey>();
  const deferred: UsageMetricKey[] = [];
  const currentUserVerified = Boolean(auth.currentUser?.emailVerified);

  for (const key of pendingQueue) {
    if (key === 'totalRegisteredUsers' && !currentUserVerified) {
      // Rules enforce verified signed-in user for totalRegisteredUsers
      continue;
    }
    if (!batchKeys.has(key)) {
      batchKeys.add(key);
    } else {
      deferred.push(key);
    }
  }
  pendingQueue = deferred;

  if (batchKeys.size === 0) {
    flushing = false;
    return;
  }

  const dailyKeys = new Set<DailyMetricKey>();
  for (const key of batchKeys) {
    const dk = mapUsageEventToDailyKey(key);
    if (dk) dailyKeys.add(dk);
  }

  const dayKey = getUtcDayKey();
  const globalRef = doc(db, GLOBAL_COLLECTION, GLOBAL_DOC_ID);
  const dailyRef = doc(db, DAILY_COLLECTION, dayKey);

  try {
    await runTransaction(db, async transaction => {
      const globalSnap = await transaction.get(globalRef);
      const dailySnap = dailyKeys.size > 0 ? await transaction.get(dailyRef) : null;

      if (!globalSnap.exists()) {
        transaction.set(globalRef, buildInitialTotalsDoc(batchKeys));
      } else {
        const data = globalSnap.data() || {};
        const patch: DocumentData = { updatedAt: serverTimestamp() };
        for (const key of batchKeys) {
          const prev = typeof data[key] === 'number' && Number.isFinite(data[key]) ? Math.floor(data[key]) : 0;
          patch[key] = Math.min(1_000_000_000, prev + 1);
        }
        transaction.update(globalRef, patch);
      }

      if (dailyKeys.size > 0 && dailySnap) {
        if (!dailySnap.exists()) {
          transaction.set(dailyRef, buildInitialDailyDoc(dayKey, dailyKeys));
        } else {
          const data = dailySnap.data() || {};
          const patch: DocumentData = { updatedAt: serverTimestamp() };
          for (const key of dailyKeys) {
            const prev = typeof data[key] === 'number' && Number.isFinite(data[key]) ? Math.floor(data[key]) : 0;
            patch[key] = Math.min(1_000_000_000, prev + 1);
          }
          transaction.update(dailyRef, patch);
        }
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('permission') || message.includes('insufficient')) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `${GLOBAL_COLLECTION}/${GLOBAL_DOC_ID}`);
      } catch {
        // Logged structured diagnostic without disrupting user storytelling actions
      }
    }
  } finally {
    flushing = false;
    if (pendingQueue.length > 0) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        void flushQueue();
      }, 400);
    }
  }
}

function enqueueMetrics(keys: readonly UsageMetricKey[]): void {
  if (typeof window === 'undefined' || keys.length === 0) return;
  incrementLocalContribution(keys);
  for (const key of keys) {
    pendingQueue.push(key);
    for (const listener of listeners) {
      listener(key);
    }
  }
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushQueue();
    }, 350);
  }
}

/** Records a single anonymous aggregate usage event. Never sends PII. */
export function trackUsageEvent(event: UsageMetricKey): void {
  enqueueMetrics([event]);
}

/** Records first-time browser visitor, session, and initial page view in one batched write. */
export function trackAppVisit(): void {
  if (typeof window === 'undefined') return;
  const events: UsageMetricKey[] = [];
  const local = getLocalStorage();
  const session = getSessionStorage();

  if (!safeStorageGet(local, VISITOR_FLAG_KEY)) {
    safeStorageSet(local, VISITOR_FLAG_KEY, '1');
    events.push('totalVisitors');
  }
  if (!safeStorageGet(session, SESSION_FLAG_KEY)) {
    safeStorageSet(session, SESSION_FLAG_KEY, '1');
    events.push('totalSessions');
    events.push('totalPageViews');
  }
  if (events.length > 0) {
    enqueueMetrics(events);
  }
}

/** Counts each verified signed-in user account once per browser without storing or transmitting UID/email. */
export function trackVerifiedUserSignIn(uid: string, emailVerified: boolean): void {
  if (typeof window === 'undefined' || !uid || !emailVerified) return;
  const flagKey = `${REGISTERED_FLAG_PREFIX}${uid}`;
  const local = getLocalStorage();
  if (safeStorageGet(local, flagKey)) return;
  safeStorageSet(local, flagKey, '1');
  enqueueMetrics(['totalRegisteredUsers']);
}

let lastTrackedPage = '';
export function trackPageView(pageId: string): void {
  if (typeof window === 'undefined' || !pageId) return;
  if (lastTrackedPage === pageId) return;
  const isFirst = lastTrackedPage === '';
  lastTrackedPage = pageId;
  // First page view on load is bundled inside trackAppVisit()
  if (isFirst) return;
  enqueueMetrics(['totalPageViews']);
}

/** Deduplicates track playback counts per distinct track per browser session to avoid repeat spam. */
export function trackSoundPlayback(trackKey: string): void {
  if (typeof window === 'undefined' || !trackKey) return;
  const session = getSessionStorage();
  let seen: string[] = [];
  try {
    const raw = safeStorageGet(session, SOUND_PLAY_DEDUPE_KEY);
    seen = raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    seen = [];
  }
  if (seen.includes(trackKey)) return;
  const next = [...seen.slice(-99), trackKey];
  safeStorageSet(session, SOUND_PLAY_DEDUPE_KEY, JSON.stringify(next));
  enqueueMetrics(['soundTracksPlayed']);
}

/** One-time quota-efficient fetch of global totals and strictly date-keyed daily buckets (<= 30 reads). */
export async function fetchPublicUsageSnapshot(windowDays: TimeframeDays = 14): Promise<PublicUsageSnapshot> {
  const dayKeys = getRecentUtcDayKeys(windowDays);
  const localContribution = loadLocalContribution();
  const globalPath = `${GLOBAL_COLLECTION}/${GLOBAL_DOC_ID}`;

  let totals: PublicUsageTotals = { ...EMPTY_USAGE_TOTALS };
  let source: 'firestore' | 'empty' = 'empty';
  const byDay: Record<string, PublicUsageDaily> = {};

  try {
    const globalSnap = await getDoc(doc(db, GLOBAL_COLLECTION, GLOBAL_DOC_ID));
    if (globalSnap.exists()) {
      totals = sanitizeTotals(globalSnap.data() as Record<string, unknown>);
      source = 'firestore';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, globalPath);
  }

  try {
    const dailySnaps = await Promise.all(
      dayKeys.map(async key => {
        const snap = await getDoc(doc(db, DAILY_COLLECTION, key));
        return { key, snap };
      })
    );
    for (const { key, snap } of dailySnaps) {
      if (snap.exists()) {
        byDay[key] = sanitizeDaily(key, snap.data() as Record<string, unknown>);
        source = 'firestore';
      } else {
        byDay[key] = createEmptyDaily(key);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${DAILY_COLLECTION}/{dayId}`);
  }

  return {
    totals,
    daily: computeDailySeries(dayKeys, byDay),
    windowDays,
    fetchedAt: new Date().toISOString(),
    localContribution,
    source,
  };
}
