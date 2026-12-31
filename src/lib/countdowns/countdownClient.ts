import type {
  CelebrationDelivery,
  CountdownAuditLogEntry,
  CountdownEvent,
  CountdownGroup,
  CountdownInvitation,
  CountdownListQuery,
  CountdownMemberRecord,
  CountdownNotificationPrefs,
  CountdownNotificationRecord,
  CountdownParticipantPreferences,
  CountdownStoryProfile,
  CountdownWish,
  CountdownWishReport,
  GoodwillMessageConfig,
  OperationalErrorRecord,
  PreparedPersonalGoodwill,
  ScheduledNotificationRecord,
} from '../../types/countdown';
import {
  getAuthoritativeNowMs,
  getBackendMountedHint,
  resetClockCachesForTest,
  setBackendMountedHint,
  subscribeAuthoritativeTick,
  syncServerClock,
} from './countdownClock';
import { emitLocalSyncSignal, updateRealtimeCredentials } from './countdownRealtime';
import { createDefaultNotificationPrefs } from './notificationEngine';
import { normalizeCountdownEvent } from './officialCatalog';
import {
  createServerlessPersonalCountdown,
  deleteServerlessCountdown,
  deleteServerlessWish,
  getServerlessCountdownDetail,
  joinServerlessCountdown,
  leaveServerlessCountdown,
  listServerlessCountdowns,
  listServerlessPersonalAndJoined,
  listServerlessWishes,
  listServerlessWishesInMotion,
  postServerlessWish,
  reactToServerlessWish,
  reportServerlessWish,
  sendServerlessStageReaction,
  toggleServerlessWishKeepsake,
  updateServerlessCountdown,
} from './serverlessCountdownSource';
import type {
  MotionWishSlide,
  WishRelationship,
  WishTemplateStyle,
  WishVisibility,
} from '../../types/wishesInMotion';

export { getAuthoritativeNowMs, subscribeAuthoritativeTick, syncServerClock };

const PARTICIPANT_KEY = 'ayou_countdown_participant_id_v1';
const OWNER_SECRETS_KEY = 'ayou_countdown_owner_secrets_v1';
const SAVED_EVENTS_KEY = 'ayou_countdown_saved_ids_v1';
const NOTIF_PREFS_KEY = 'ayou_countdown_notif_prefs_v1';
const NOTIF_LOG_KEY = 'ayou_countdown_notif_log_v1';

// Admin & passcode unlock tokens live strictly in JS memory (never localStorage/sessionStorage)
let inMemoryAdminToken = '';
const inMemoryPasscodeTokens = new Map<string, string>();

export function resetCountdownClientCachesForTest(): void {
  resetClockCachesForTest();
}

export function setAdminSessionToken(token: string): void {
  inMemoryAdminToken = token;
  updateRealtimeCredentials({ adminToken: token });
}

export function getAdminSessionToken(): string {
  return inMemoryAdminToken;
}

export function setEventPasscodeToken(eventIdOrSlug: string, token: string): void {
  inMemoryPasscodeTokens.set(eventIdOrSlug, token);
  updateRealtimeCredentials({ passcodeTokens: { [eventIdOrSlug]: token } });
}

export function getEventPasscodeToken(eventIdOrSlug?: string): string {
  if (!eventIdOrSlug) return '';
  return inMemoryPasscodeTokens.get(eventIdOrSlug) || '';
}

export function getOrCreateParticipantId(firebaseUid?: string | null): string {
  let resolved = '';
  if (firebaseUid && /^[a-zA-Z0-9_-]{4,128}$/.test(firebaseUid)) {
    resolved = `uid_${firebaseUid}`;
  } else {
    try {
      const existing = window.localStorage.getItem(PARTICIPANT_KEY);
      if (existing && /^[a-zA-Z0-9_-]{6,96}$/.test(existing)) {
        resolved = existing;
      } else {
        const fresh = `guest_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
        window.localStorage.setItem(PARTICIPANT_KEY, fresh);
        resolved = fresh;
      }
    } catch {
      resolved = `guest_ephemeral_${Date.now().toString(36)}`;
    }
  }
  updateRealtimeCredentials({ participantId: resolved, ownerMap: loadOwnerSecrets() });
  return resolved;
}

export function loadOwnerSecrets(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(OWNER_SECRETS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveOwnerSecret(eventId: string, secret: string): void {
  try {
    const map = loadOwnerSecrets();
    map[eventId] = secret;
    window.localStorage.setItem(OWNER_SECRETS_KEY, JSON.stringify(map));
    updateRealtimeCredentials({ ownerMap: map });
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedEventIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_EVENTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleSavedEventId(eventId: string): string[] {
  const current = new Set(loadSavedEventIds());
  if (current.has(eventId)) current.delete(eventId);
  else current.add(eventId);
  const next = Array.from(current);
  try {
    window.localStorage.setItem(SAVED_EVENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  emitLocalSyncSignal({ kind: 'saved-ids', savedIds: next });
  return next;
}

export function loadNotificationPrefs(): CountdownNotificationPrefs {
  try {
    const raw = window.localStorage.getItem(NOTIF_PREFS_KEY);
    if (!raw) return createDefaultNotificationPrefs();
    return { ...createDefaultNotificationPrefs(), ...(JSON.parse(raw) as Partial<CountdownNotificationPrefs>) };
  } catch {
    return createDefaultNotificationPrefs();
  }
}

export function saveNotificationPrefs(prefs: CountdownNotificationPrefs): void {
  try {
    window.localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  emitLocalSyncSignal({ kind: 'notif-prefs', prefs });
}

export function loadNotificationLog(): CountdownNotificationRecord[] {
  try {
    const raw = window.localStorage.getItem(NOTIF_LOG_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as CountdownNotificationRecord[]).slice(0, 120) : [];
  } catch {
    return [];
  }
}

export function saveNotificationLog(records: CountdownNotificationRecord[]): void {
  const trimmed = records.slice(0, 120);
  try {
    window.localStorage.setItem(NOTIF_LOG_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
  emitLocalSyncSignal({ kind: 'notif-log', records: trimmed });
}

function buildHeaders(options?: {
  firebaseUid?: string | null;
  eventIdForOwner?: string;
  includeOwnerMap?: boolean;
  includeAdmin?: boolean;
  passcodeToken?: string;
}): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Participant-Id': getOrCreateParticipantId(options?.firebaseUid),
  };
  const ownerMap = loadOwnerSecrets();
  if (options?.eventIdForOwner && ownerMap[options.eventIdForOwner]) {
    headers['X-Countdown-Owner-Secret'] = ownerMap[options.eventIdForOwner];
  }
  const passcodeToken = options?.passcodeToken || getEventPasscodeToken(options?.eventIdForOwner);
  if (passcodeToken) {
    headers['X-Countdown-Passcode-Token'] = passcodeToken;
  }
  if (options?.includeOwnerMap && Object.keys(ownerMap).length > 0) {
    headers['X-Countdown-Owner-Map'] = JSON.stringify(ownerMap);
  }
  if (options?.includeAdmin && inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }
  return headers;
}

export interface CountdownApiErrorMeta {
  passcodeProtected?: boolean;
  eventId?: string;
  isStructuredJsonError?: boolean;
  isNonApiHtml?: boolean;
  isMalformedJson?: boolean;
  isMalformedShape?: boolean;
}

export class CountdownApiError extends Error {
  status: number;
  passcodeProtected?: boolean;
  eventId?: string;
  isStructuredJsonError?: boolean;
  isNonApiHtml?: boolean;
  isMalformedJson?: boolean;
  isMalformedShape?: boolean;

  constructor(message: string, status: number, meta?: CountdownApiErrorMeta) {
    super(message);
    this.status = status;
    this.passcodeProtected = meta?.passcodeProtected;
    this.eventId = meta?.eventId;
    this.isStructuredJsonError = meta?.isStructuredJsonError;
    this.isNonApiHtml = meta?.isNonApiHtml;
    this.isMalformedJson = meta?.isMalformedJson;
    this.isMalformedShape = meta?.isMalformedShape;
  }
}

function looksLikeHtmlDocument(text: string, contentType: string): boolean {
  if (contentType.toLowerCase().includes('text/html')) return true;
  const trimmed = text.trimStart().slice(0, 40).toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
}

export async function parseJsonOrThrow<T>(
  res: Response,
  validate?: (data: unknown) => T
): Promise<T> {
  const contentType = res.headers?.get?.('content-type') || '';
  const rawText = await res.text().catch(() => '');
  const isHtml = looksLikeHtmlDocument(rawText, contentType);
  const isJsonContentType = contentType.toLowerCase().includes('application/json');

  if (!res.ok) {
    let parsed: Record<string, unknown> | null = null;
    if (rawText.trim() && !isHtml) {
      try {
        const candidate = JSON.parse(rawText) as unknown;
        if (candidate && typeof candidate === 'object') {
          parsed = candidate as Record<string, unknown>;
        }
      } catch {
        parsed = null;
      }
    }
    const errMsg =
      parsed && typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Request failed (${res.status}).`;

    throw new CountdownApiError(errMsg, res.status, {
      passcodeProtected: Boolean(parsed?.passcodeProtected),
      eventId: typeof parsed?.eventId === 'string' ? parsed.eventId : undefined,
      isStructuredJsonError: Boolean((parsed && typeof parsed.error === 'string') || isJsonContentType),
      isNonApiHtml: isHtml,
    });
  }

  if (isHtml) {
    throw new CountdownApiError('Celebrations API returned HTML instead of JSON.', res.status, {
      isNonApiHtml: true,
    });
  }

  let data: unknown;
  try {
    data = rawText.trim() ? JSON.parse(rawText) : {};
  } catch {
    throw new CountdownApiError('Received malformed JSON from celebrations service.', res.status, {
      isMalformedJson: true,
    });
  }

  if (validate) {
    return validate(data);
  }
  return data as T;
}

export function validateCountdownListPayload(raw: unknown): {
  events: CountdownEvent[];
  total: number;
  page: number;
  pageSize: number;
  joinedIds: string[];
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CountdownApiError('Unexpected response format from celebrations service.', 200, {
      isMalformedShape: true,
    });
  }
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.events)) {
    throw new CountdownApiError('Celebrations payload is missing a valid events array.', 200, {
      isMalformedShape: true,
    });
  }

  const normalizedEvents: CountdownEvent[] = [];
  for (const item of r.events) {
    const normalized = normalizeCountdownEvent(item);
    if (normalized) {
      normalizedEvents.push(normalized);
    }
  }

  if (r.events.length > 0 && normalizedEvents.length === 0) {
    throw new CountdownApiError('Celebration entries returned by server were malformed.', 200, {
      isMalformedShape: true,
    });
  }

  const total =
    typeof r.total === 'number' && Number.isFinite(r.total) && r.total >= 0
      ? r.total
      : normalizedEvents.length;
  const page =
    typeof r.page === 'number' && Number.isFinite(r.page) && r.page >= 1 ? Math.floor(r.page) : 1;
  const pageSize =
    typeof r.pageSize === 'number' && Number.isFinite(r.pageSize) && r.pageSize >= 1
      ? Math.floor(r.pageSize)
      : 24;
  const joinedIds = Array.isArray(r.joinedIds)
    ? r.joinedIds.filter((id): id is string => typeof id === 'string')
    : [];

  return {
    events: normalizedEvents,
    total,
    page,
    pageSize,
    joinedIds,
  };
}

/**
 * Checks whether an Express backend is actually mounted at the same origin.
 * Only static/serverless builds lacking /api/health return false; real backend outages/5xx return true.
 */
async function checkBackendApiMounted(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const hint = getBackendMountedHint();
  if (hint && Date.now() - hint.checkedAtMs < 30_000) {
    return hint.available;
  }
  try {
    const res = await fetchImpl('/api/health', { cache: 'no-store' });
    const contentType = res.headers?.get?.('content-type') || '';
    const text = await res.text().catch(() => '');
    const isHtml = looksLikeHtmlDocument(text, contentType);
    let available = false;
    if (res.ok && !isHtml) {
      try {
        const json = JSON.parse(text) as { ok?: boolean };
        available = Boolean(json && json.ok === true);
      } catch {
        available = false;
      }
    } else if (res.status >= 500) {
      // Backend exists but is unhealthy — surface real errors instead of masking with static fallback
      available = true;
    }
    setBackendMountedHint(available, Date.now());
    return available;
  } catch {
    return true;
  }
}

async function shouldUseServerlessFallback(
  err: unknown,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!(err instanceof CountdownApiError)) return false;
  if (err.isStructuredJsonError || err.isMalformedJson || err.isMalformedShape) {
    return false;
  }
  const missingRouteStatus = err.status === 404 || err.status === 405 || err.status === 501;
  if (!err.isNonApiHtml && !missingRouteStatus) {
    return false;
  }
  const backendMounted = await checkBackendApiMounted(fetchImpl);
  return !backendMounted;
}

export async function fetchCountdownsFromApi(
  query: CountdownListQuery = {},
  firebaseUid?: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<{ events: CountdownEvent[]; total: number; page: number; pageSize: number; joinedIds: string[] }> {
  const params = new URLSearchParams();
  if (query.search) params.set('q', query.search);
  if (query.category && query.category !== 'all') params.set('category', query.category);
  if (query.region && query.region !== 'ALL') params.set('region', query.region);
  if (query.timeZone) params.set('tz', query.timeZone);
  if (query.dateFilter && query.dateFilter !== 'all') params.set('date', query.dateFilter);
  if (query.sort) params.set('sort', query.sort);
  if (query.kind && query.kind !== 'all') params.set('kind', query.kind);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));

  const qs = params.toString();
  const url = qs ? `/api/countdowns?${qs}` : '/api/countdowns';
  const res = await fetchImpl(url, {
    headers: buildHeaders({ firebaseUid, includeOwnerMap: true, includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res, validateCountdownListPayload);
}

export async function fetchCountdowns(
  query: CountdownListQuery = {},
  firebaseUid?: string | null,
  options?: { strictApi?: boolean; fetchImpl?: typeof fetch }
): Promise<{ events: CountdownEvent[]; total: number; page: number; pageSize: number; joinedIds: string[] }> {
  const fetchImpl = options?.fetchImpl || fetch;
  try {
    return await fetchCountdownsFromApi(query, firebaseUid, fetchImpl);
  } catch (err) {
    if (!options?.strictApi && (await shouldUseServerlessFallback(err, fetchImpl))) {
      return listServerlessCountdowns(query, getOrCreateParticipantId(firebaseUid));
    }
    throw err;
  }
}

export async function fetchMyCountdowns(
  firebaseUid?: string | null
): Promise<{ created: CountdownEvent[]; joined: CountdownEvent[] }> {
  try {
    const res = await fetch('/api/countdowns/mine', {
      headers: buildHeaders({ firebaseUid, includeOwnerMap: true }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return listServerlessPersonalAndJoined(getOrCreateParticipantId(firebaseUid));
    }
    throw err;
  }
}

export async function fetchCountdownDetail(
  eventId: string,
  options?: { inviteToken?: string; firebaseUid?: string | null; passcodeToken?: string }
): Promise<{
  event: CountdownEvent;
  joined: boolean;
  myMembership: CountdownMemberRecord | null;
  isOwner: boolean;
  countryBreakdown: { countryCode: string; count: number }[];
  recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[];
  stageReactions?: Record<string, number>;
}> {
  const qs = options?.inviteToken ? `?invite=${encodeURIComponent(options.inviteToken)}` : '';
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}${qs}`, {
      headers: buildHeaders({
        firebaseUid: options?.firebaseUid,
        eventIdForOwner: eventId,
        includeAdmin: true,
        passcodeToken: options?.passcodeToken,
      }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      const detail = await getServerlessCountdownDetail(
        eventId,
        getOrCreateParticipantId(options?.firebaseUid)
      );
      if (detail) return detail;
    }
    throw err;
  }
}

export async function unlockCountdownPasscode(
  eventIdOrSlug: string,
  passcode: string,
  firebaseUid?: string | null
): Promise<{ unlocked: true; passcodeToken: string; eventId: string; expiresInSec: number }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventIdOrSlug)}/unlock`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({ passcode }),
  });
  const data = await parseJsonOrThrow<{
    unlocked: true;
    passcodeToken: string;
    eventId: string;
    expiresInSec: number;
  }>(res);
  setEventPasscodeToken(eventIdOrSlug, data.passcodeToken);
  setEventPasscodeToken(data.eventId, data.passcodeToken);
  return data;
}

export async function createCountdown(
  payload: Record<string, unknown>,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ event: CountdownEvent; ownerSecret: string }> {
  try {
    const res = await fetch('/api/countdowns', {
      method: 'POST',
      headers: buildHeaders({ firebaseUid: options?.firebaseUid, includeAdmin: options?.asAdmin }),
      body: JSON.stringify(payload),
    });
    const created = await parseJsonOrThrow<{ event: CountdownEvent; ownerSecret: string }>(res);
    if (created.ownerSecret) {
      saveOwnerSecret(created.event.id, created.ownerSecret);
    }
    if (created.event.privacy === 'public' && created.event.lifecycleStatus === 'published') {
      emitLocalSyncSignal({ kind: 'catalog-upsert', event: created.event }, { broadcast: false });
    }
    emitLocalSyncSignal({ kind: 'mine-dirty' }, { broadcast: false });
    return created;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      const created = createServerlessPersonalCountdown(
        payload,
        getOrCreateParticipantId(options?.firebaseUid)
      );
      saveOwnerSecret(created.event.id, created.ownerSecret);
      return created;
    }
    throw err;
  }
}

export async function updateCountdown(
  eventId: string,
  patch: Record<string, unknown>,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ event: CountdownEvent }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}`, {
      method: 'PATCH',
      headers: buildHeaders({
        firebaseUid: options?.firebaseUid,
        eventIdForOwner: eventId,
        includeAdmin: options?.asAdmin,
      }),
      body: JSON.stringify(patch),
    });
    const data = await parseJsonOrThrow<{ event: CountdownEvent }>(res);
    emitLocalSyncSignal({ kind: 'event-updated', event: data.event }, { broadcast: false });
    return data;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return updateServerlessCountdown(eventId, patch, getOrCreateParticipantId(options?.firebaseUid));
    }
    throw err;
  }
}

export async function deleteCountdown(
  eventId: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<void> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
      headers: buildHeaders({
        firebaseUid: options?.firebaseUid,
        eventIdForOwner: eventId,
        includeAdmin: options?.asAdmin,
      }),
    });
    await parseJsonOrThrow(res);
    emitLocalSyncSignal({ kind: 'event-deleted', eventId }, { broadcast: false });
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      deleteServerlessCountdown(eventId, getOrCreateParticipantId(options?.firebaseUid));
      return;
    }
    throw err;
  }
}

export async function joinCountdown(
  eventId: string,
  body: {
    displayName?: string;
    showDisplayName?: boolean;
    countryCode?: string;
    notificationsEnabled?: boolean;
    timeZone?: string;
    isAuthenticated?: boolean;
    authUid?: string;
    notificationPrefs?: Partial<CountdownParticipantPreferences>;
    inviteToken?: string;
  },
  firebaseUid?: string | null
): Promise<{
  event: CountdownEvent;
  membership: CountdownMemberRecord;
  alreadyJoined: boolean;
  confirmationNotification?: ScheduledNotificationRecord | null;
}> {
  const participantId = getOrCreateParticipantId(firebaseUid);
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/join`, {
      method: 'POST',
      headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
      body: JSON.stringify({
        ...body,
        authUid: body.authUid || firebaseUid || undefined,
        isAuthenticated: body.isAuthenticated ?? Boolean(firebaseUid),
      }),
    });
    const result = await parseJsonOrThrow<{
      event: CountdownEvent;
      membership: CountdownMemberRecord;
      alreadyJoined: boolean;
      confirmationNotification?: ScheduledNotificationRecord | null;
    }>(res);
    emitLocalSyncSignal(
      {
        kind: 'event-updated',
        event: result.event,
        membershipChangedFor: { participantId, action: 'joined' },
      },
      { broadcast: false }
    );
    return result;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return joinServerlessCountdown(eventId, participantId, body);
    }
    throw err;
  }
}

export async function leaveCountdown(
  eventId: string,
  firebaseUid?: string | null
): Promise<{ event: CountdownEvent; removed: boolean }> {
  const participantId = getOrCreateParticipantId(firebaseUid);
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/leave`, {
      method: 'POST',
      headers: buildHeaders({ firebaseUid }),
      body: JSON.stringify({}),
    });
    const result = await parseJsonOrThrow<{ event: CountdownEvent; removed: boolean }>(res);
    if (result.removed) {
      emitLocalSyncSignal(
        {
          kind: 'event-updated',
          event: result.event,
          membershipChangedFor: { participantId, action: 'left' },
        },
        { broadcast: false }
      );
    }
    return result;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return leaveServerlessCountdown(eventId, participantId);
    }
    throw err;
  }
}

export async function sendLiveHeartbeat(eventId: string, firebaseUid?: string | null): Promise<number> {
  const hint = getBackendMountedHint();
  if (hint && !hint.available) {
    return 0;
  }
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/heartbeat`, {
      method: 'POST',
      headers: buildHeaders({ firebaseUid }),
      body: JSON.stringify({}),
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as { liveViewers?: number };
    return Number(data.liveViewers || 0);
  } catch {
    return 0;
  }
}

export async function fetchWishes(
  eventId: string,
  options?: {
    page?: number;
    pageSize?: number;
    firebaseUid?: string | null;
    groupId?: string;
    inviteToken?: string;
  }
): Promise<{ wishes: CountdownWish[]; total: number; page: number; pageSize: number }> {
  const params = new URLSearchParams();
  if (options?.page) params.set('page', String(options.page));
  if (options?.pageSize) params.set('pageSize', String(options.pageSize));
  if (options?.groupId) params.set('groupId', options.groupId);
  if (options?.inviteToken) params.set('invite', options.inviteToken);
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/wishes?${params.toString()}`, {
      headers: buildHeaders({
        firebaseUid: options?.firebaseUid,
        eventIdForOwner: eventId,
        includeAdmin: true,
      }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return listServerlessWishes(eventId, getOrCreateParticipantId(options?.firebaseUid));
    }
    throw err;
  }
}

export async function fetchWishesInMotion(
  eventId: string,
  options?: {
    filter?: 'all' | 'personal' | 'community' | 'official';
    includeCommunity?: boolean;
    firebaseUid?: string | null;
  }
): Promise<{ slides: MotionWishSlide[]; total: number; eventTitle: string }> {
  const params = new URLSearchParams();
  if (options?.filter) params.set('filter', options.filter);
  if (options?.includeCommunity !== undefined) params.set('includeCommunity', String(options.includeCommunity));
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/wishes/in-motion?${params.toString()}`, {
      headers: buildHeaders({ firebaseUid: options?.firebaseUid }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return listServerlessWishesInMotion(eventId, getOrCreateParticipantId(options?.firebaseUid), options);
    }
    throw err;
  }
}

export async function postWish(
  eventId: string,
  body: {
    authorName: string;
    message: string;
    countryCode?: string;
    inviteToken?: string;
    groupId?: string;
    templateStyle?: WishTemplateStyle;
    isAnonymous?: boolean;
    visibility?: WishVisibility;
    relationship?: WishRelationship;
    recipientId?: string;
    recipientName?: string;
    photoUrl?: string;
    photoCaption?: string;
    voiceUrl?: string;
    voiceDurationSec?: number;
    soundThemeId?: string;
  },
  firebaseUid?: string | null
): Promise<{ wish: CountdownWish }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/wishes`, {
      method: 'POST',
      headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
      body: JSON.stringify(body),
    });
    const data = await parseJsonOrThrow<{ wish: CountdownWish }>(res);
    emitLocalSyncSignal({ kind: 'wish-added', eventId, wish: data.wish }, { broadcast: false });
    return data;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return postServerlessWish(eventId, getOrCreateParticipantId(firebaseUid), body);
    }
    throw err;
  }
}

export async function toggleWishKeepsake(
  eventId: string,
  wishId: string,
  saved: boolean,
  firebaseUid?: string | null
): Promise<{ ok: boolean; wishId: string; saved: boolean }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/wishes/${encodeURIComponent(wishId)}/keepsake`, {
      method: 'POST',
      headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
      body: JSON.stringify({ saved }),
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return toggleServerlessWishKeepsake(eventId, wishId, saved);
    }
    throw err;
  }
}

export async function deleteWish(
  eventId: string,
  wishId: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ deleted: true; wishId: string }> {
  try {
    const res = await fetch(
      `/api/countdowns/${encodeURIComponent(eventId)}/wishes/${encodeURIComponent(wishId)}`,
      {
        method: 'DELETE',
        headers: buildHeaders({
          firebaseUid: options?.firebaseUid,
          eventIdForOwner: eventId,
          includeAdmin: options?.asAdmin,
        }),
      }
    );
    const data = await parseJsonOrThrow<{ deleted: true; wishId: string }>(res);
    emitLocalSyncSignal({ kind: 'wish-deleted', eventId, wishId }, { broadcast: false });
    return data;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return deleteServerlessWish(eventId, wishId, getOrCreateParticipantId(options?.firebaseUid));
    }
    throw err;
  }
}

export async function fetchPrivateGroups(
  eventId: string,
  firebaseUid?: string | null
): Promise<{ groups: CountdownGroup[] }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/groups`, {
      headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId, includeAdmin: true }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return { groups: [] };
    }
    throw err;
  }
}

export async function createPrivateGroup(
  eventId: string,
  body: { name: string; description?: string; ownerDisplayName?: string; inviteToken?: string },
  firebaseUid?: string | null
): Promise<{ group: CountdownGroup }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/groups`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function joinPrivateGroup(
  eventId: string,
  joinCode: string,
  firebaseUid?: string | null
): Promise<{ group: CountdownGroup }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/groups/join`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
    body: JSON.stringify({ joinCode }),
  });
  return parseJsonOrThrow(res);
}

export async function sendStageReaction(
  eventId: string,
  emoji: string,
  options?: { inviteToken?: string; firebaseUid?: string | null }
): Promise<{ reactionCounts: Record<string, number>; totalReactions: number }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/reactions`, {
      method: 'POST',
      headers: buildHeaders({ firebaseUid: options?.firebaseUid, eventIdForOwner: eventId }),
      body: JSON.stringify({ emoji, inviteToken: options?.inviteToken }),
    });
    const data = await parseJsonOrThrow<{ reactionCounts: Record<string, number>; totalReactions: number }>(res);
    emitLocalSyncSignal(
      {
        kind: 'stage-reaction',
        eventId,
        emoji,
        reactionCounts: data.reactionCounts,
        totalReactions: data.totalReactions,
      },
      { broadcast: false }
    );
    return data;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return sendServerlessStageReaction(eventId, emoji);
    }
    throw err;
  }
}

export async function reactToWish(
  eventId: string,
  wishId: string,
  emoji: string,
  firebaseUid?: string | null
): Promise<{ wish: CountdownWish }> {
  try {
    const res = await fetch(
      `/api/countdowns/${encodeURIComponent(eventId)}/wishes/${encodeURIComponent(wishId)}/react`,
      {
        method: 'POST',
        headers: buildHeaders({ firebaseUid }),
        body: JSON.stringify({ emoji }),
      }
    );
    const data = await parseJsonOrThrow<{ wish: CountdownWish }>(res);
    emitLocalSyncSignal({ kind: 'wish-updated', eventId, wish: data.wish }, { broadcast: false });
    return data;
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return reactToServerlessWish(eventId, wishId, getOrCreateParticipantId(firebaseUid), emoji);
    }
    throw err;
  }
}

export async function reportWish(
  eventId: string,
  wishId: string,
  reason: string,
  firebaseUid?: string | null
): Promise<{ report: CountdownWishReport }> {
  try {
    const res = await fetch(
      `/api/countdowns/${encodeURIComponent(eventId)}/wishes/${encodeURIComponent(wishId)}/report`,
      {
        method: 'POST',
        headers: buildHeaders({ firebaseUid }),
        body: JSON.stringify({ reason }),
      }
    );
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return reportServerlessWish(eventId, wishId, getOrCreateParticipantId(firebaseUid), reason);
    }
    throw err;
  }
}

export async function listCountdownInvitations(
  eventId: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ invitations: CountdownInvitation[] }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/invitations`, {
      headers: buildHeaders({
        firebaseUid: options?.firebaseUid,
        eventIdForOwner: eventId,
        includeAdmin: options?.asAdmin,
      }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch (err) {
    if (await shouldUseServerlessFallback(err)) {
      return { invitations: [] };
    }
    throw err;
  }
}

export async function createCountdownInvitation(
  eventId: string,
  body: { label?: string; expiresInHours?: number; maxUses?: number },
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ invitation: CountdownInvitation }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/invitations`, {
    method: 'POST',
    headers: buildHeaders({
      firebaseUid: options?.firebaseUid,
      eventIdForOwner: eventId,
      includeAdmin: options?.asAdmin,
    }),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function revokeCountdownInvitation(
  eventId: string,
  token: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ invitation: CountdownInvitation }> {
  const res = await fetch(
    `/api/countdowns/${encodeURIComponent(eventId)}/invitations/${encodeURIComponent(token)}`,
    {
      method: 'DELETE',
      headers: buildHeaders({
        firebaseUid: options?.firebaseUid,
        eventIdForOwner: eventId,
        includeAdmin: options?.asAdmin,
      }),
    }
  );
  return parseJsonOrThrow(res);
}

export async function trackCountdownAnalytics(
  eventId: string,
  action: 'impression' | 'visit' | 'share' | 'stage_visit' | 'completion'
): Promise<void> {
  const hint = getBackendMountedHint();
  if (hint && !hint.available) {
    return;
  }
  try {
    await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/analytics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
  } catch {
    // Non-blocking analytics
  }
}

export async function fetchAdminStatus(): Promise<{
  isAdmin: boolean;
  actorLabel?: string;
  configuredViaEnv: boolean;
  claimed: boolean;
  needsFirstRunClaim: boolean;
}> {
  const res = await fetch('/api/countdowns/admin/status', {
    headers: buildHeaders({ includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function claimAdminPasscode(password: string, actorLabel?: string): Promise<{
  token: string;
  expiresInSec: number;
  actorLabel: string;
}> {
  const res = await fetch('/api/countdowns/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, actorLabel }),
  });
  const data = await parseJsonOrThrow<{ token: string; expiresInSec: number; actorLabel: string }>(res);
  setAdminSessionToken(data.token);
  return data;
}

export async function loginAdminPasscode(password: string, actorLabel?: string): Promise<{
  token: string;
  expiresInSec: number;
  actorLabel: string;
}> {
  const res = await fetch('/api/countdowns/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, actorLabel }),
  });
  const data = await parseJsonOrThrow<{ token: string; expiresInSec: number; actorLabel: string }>(res);
  setAdminSessionToken(data.token);
  return data;
}

export async function fetchAdminOverview(): Promise<{
  events: CountdownEvent[];
  totals: {
    totalEvents: number;
    generalEvents: number;
    personalEvents: number;
    verifiedParticipants: number;
    totalWishes: number;
    totalShares: number;
    totalStageVisits: number;
    openReports: number;
    pendingWishes: number;
  };
  pendingWishes: CountdownWish[];
  openReports: CountdownWishReport[];
  regionalBreakdown: { countryCode: string; count: number }[];
  auditLogs: CountdownAuditLogEntry[];
}> {
  const res = await fetch('/api/countdowns/admin/overview', {
    headers: buildHeaders({ includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function moderateAdminWish(
  eventId: string,
  wishId: string,
  decision: 'approved' | 'hidden' | 'removed'
): Promise<{ wish: CountdownWish }> {
  const res = await fetch(
    `/api/countdowns/admin/wishes/${encodeURIComponent(eventId)}/${encodeURIComponent(wishId)}/moderate`,
    {
      method: 'POST',
      headers: buildHeaders({ includeAdmin: true }),
      body: JSON.stringify({ decision }),
    }
  );
  const data = await parseJsonOrThrow<{ wish: CountdownWish }>(res);
  emitLocalSyncSignal({ kind: 'wish-updated', eventId, wish: data.wish }, { broadcast: false });
  return data;
}

export async function saveAdminEventStory(
  eventId: string,
  story: Partial<CountdownStoryProfile> & { versionNote?: string }
): Promise<{ event: CountdownEvent }> {
  const res = await fetch(`/api/countdowns/admin/events/${encodeURIComponent(eventId)}/story`, {
    method: 'PUT',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify(story),
  });
  const data = await parseJsonOrThrow<{ event: CountdownEvent }>(res);
  emitLocalSyncSignal({ kind: 'event-updated', event: data.event }, { broadcast: false });
  return data;
}

export async function restoreAdminEventStoryVersion(
  eventId: string,
  versionId: string
): Promise<{ event: CountdownEvent }> {
  const res = await fetch(
    `/api/countdowns/admin/events/${encodeURIComponent(eventId)}/story/restore`,
    {
      method: 'POST',
      headers: buildHeaders({ includeAdmin: true }),
      body: JSON.stringify({ versionId }),
    }
  );
  const data = await parseJsonOrThrow<{ event: CountdownEvent }>(res);
  emitLocalSyncSignal({ kind: 'event-updated', event: data.event }, { broadcast: false });
  return data;
}

export async function triggerAdminCatalogSeed(): Promise<{
  addedCount: number;
  updatedStoryCount: number;
  totalGeneralEvents: number;
}> {
  const res = await fetch('/api/countdowns/admin/seed-catalog', {
    method: 'POST',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

// -----------------------------------------------------------------------------
// Modules 1–8 Client APIs: Timezone Prefs, Server Notifications,
// Permanent Celebration Inbox, Goodwill Engine & Operational Monitoring
// -----------------------------------------------------------------------------

export function isCountdownBackendOffline(): boolean {
  const hint = getBackendMountedHint();
  return Boolean(hint && !hint.available);
}

export async function fetchParticipantPreferences(
  firebaseUid?: string | null
): Promise<{ preferences: CountdownParticipantPreferences }> {
  const res = await fetch('/api/countdowns/preferences', {
    headers: buildHeaders({ firebaseUid }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function saveParticipantPreferences(
  prefs: Partial<CountdownParticipantPreferences>,
  firebaseUid?: string | null
): Promise<{ preferences: CountdownParticipantPreferences }> {
  const res = await fetch('/api/countdowns/preferences', {
    method: 'PUT',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify(prefs),
  });
  return parseJsonOrThrow(res);
}

export async function fetchEventMembership(
  eventId: string,
  firebaseUid?: string | null
): Promise<{ membership: CountdownMemberRecord | null }> {
  try {
    const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/membership`, {
      headers: buildHeaders({ firebaseUid }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch {
    return { membership: null };
  }
}

export async function updateEventMembership(
  eventId: string,
  body: {
    timeZone?: string;
    displayName?: string;
    notificationPrefs?: Partial<CountdownParticipantPreferences>;
  },
  firebaseUid?: string | null
): Promise<{ membership: CountdownMemberRecord }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/membership`, {
    method: 'PATCH',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function fetchServerNotifications(
  firebaseUid?: string | null
): Promise<{ notifications: ScheduledNotificationRecord[]; unreadCount: number }> {
  try {
    const res = await fetch('/api/countdowns/notifications', {
      headers: buildHeaders({ firebaseUid }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch {
    return { notifications: [], unreadCount: 0 };
  }
}

export async function markServerNotificationRead(
  notificationId: string,
  firebaseUid?: string | null
): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/countdowns/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function markAllServerNotificationsRead(
  firebaseUid?: string | null
): Promise<{ ok: boolean; markedCount: number }> {
  const res = await fetch('/api/countdowns/notifications/read-all', {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export interface CelebrationInboxResponse {
  celebrations: CelebrationDelivery[];
  counts: {
    total: number;
    unseen: number;
    unread: number;
    saved: number;
  };
  offlineFallback?: boolean;
}

export async function fetchCelebrationInbox(
  firebaseUid?: string | null
): Promise<CelebrationInboxResponse> {
  try {
    const res = await fetch('/api/countdowns/celebrations/inbox', {
      headers: buildHeaders({ firebaseUid }),
      cache: 'no-store',
    });
    return await parseJsonOrThrow(res);
  } catch {
    return {
      celebrations: [],
      counts: { total: 0, unseen: 0, unread: 0, saved: 0 },
      offlineFallback: true,
    };
  }
}

export async function fetchCelebrationById(
  celebrationId: string,
  firebaseUid?: string | null
): Promise<{ celebration: CelebrationDelivery }> {
  const res = await fetch(`/api/countdowns/celebrations/${encodeURIComponent(celebrationId)}`, {
    headers: buildHeaders({ firebaseUid }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function markCelebrationSeen(
  celebrationId: string,
  firebaseUid?: string | null
): Promise<{ celebration: CelebrationDelivery }> {
  const res = await fetch(`/api/countdowns/celebrations/${encodeURIComponent(celebrationId)}/seen`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function markCelebrationRead(
  celebrationId: string,
  read: boolean,
  firebaseUid?: string | null
): Promise<{ celebration: CelebrationDelivery }> {
  const res = await fetch(`/api/countdowns/celebrations/${encodeURIComponent(celebrationId)}/read`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({ read }),
  });
  return parseJsonOrThrow(res);
}

export async function toggleCelebrationSaved(
  celebrationId: string,
  saved?: boolean,
  firebaseUid?: string | null
): Promise<{ celebration: CelebrationDelivery }> {
  const res = await fetch(`/api/countdowns/celebrations/${encodeURIComponent(celebrationId)}/save`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify(typeof saved === 'boolean' ? { saved } : {}),
  });
  return parseJsonOrThrow(res);
}

export async function recordCelebrationShare(
  celebrationId: string,
  firebaseUid?: string | null
): Promise<{ celebration: CelebrationDelivery }> {
  const res = await fetch(`/api/countdowns/celebrations/${encodeURIComponent(celebrationId)}/share`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function preparePersonalGoodwillAi(
  eventId: string,
  contextNote?: string,
  firebaseUid?: string | null
): Promise<{ prepared: PreparedPersonalGoodwill }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/goodwill/prepare`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({ contextNote }),
  });
  return parseJsonOrThrow(res);
}

export interface AdminParticipantRow {
  eventId: string;
  eventTitle: string;
  timingMode: string;
  participantId: string;
  displayName: string;
  timeZone: string;
  arrivalUtc: string;
  status: string;
  isAuthenticated: boolean;
  notificationsEnabled: boolean;
  pushSubscriptionCount: number;
  hasPreparedAiMessage: boolean;
  celebrationDeliveredAt?: string;
  joinedAt: string;
  updatedAt: string;
}

export async function fetchAdminParticipants(eventId?: string): Promise<{ participants: AdminParticipantRow[] }> {
  const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
  const res = await fetch(`/api/countdowns/admin/participants${qs}`, {
    headers: buildHeaders({ includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function saveAdminGoodwillConfig(
  eventId: string,
  config: Partial<GoodwillMessageConfig> & { note?: string }
): Promise<{ event: CountdownEvent }> {
  const res = await fetch(`/api/countdowns/admin/events/${encodeURIComponent(eventId)}/goodwill`, {
    method: 'PUT',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify(config),
  });
  const data = await parseJsonOrThrow<{ event: CountdownEvent }>(res);
  emitLocalSyncSignal({ kind: 'event-updated', event: data.event }, { broadcast: false });
  return data;
}

export async function restoreAdminGoodwillVersion(
  eventId: string,
  versionId: string
): Promise<{ event: CountdownEvent }> {
  const res = await fetch(`/api/countdowns/admin/events/${encodeURIComponent(eventId)}/goodwill/restore`, {
    method: 'POST',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify({ versionId }),
  });
  const data = await parseJsonOrThrow<{ event: CountdownEvent }>(res);
  emitLocalSyncSignal({ kind: 'event-updated', event: data.event }, { broadcast: false });
  return data;
}

export async function generateAdminGoodwillAiDraft(
  eventId: string,
  body: { brandName?: string; tone?: string; contextNote?: string }
): Promise<{ draft: PreparedPersonalGoodwill }> {
  const res = await fetch(`/api/countdowns/admin/events/${encodeURIComponent(eventId)}/goodwill/ai-draft`, {
    method: 'POST',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export interface AdminDeliveryMonitorResponse {
  counts: {
    totalNotifications: number;
    deliveredNotifications: number;
    failedNotifications: number;
    deferredNotifications: number;
    expiredNotifications: number;
    skippedNotifications: number;
    totalCelebrations: number;
    unseenCelebrations: number;
    savedCelebrations: number;
    activePushSubscriptions: number;
    expiredPushSubscriptions: number;
    operationalErrorCount: number;
  };
  notifications: ScheduledNotificationRecord[];
  celebrations: CelebrationDelivery[];
  errors: OperationalErrorRecord[];
  scheduler: {
    running: boolean;
    lastTick: {
      ranAt: string;
      eventsEvaluated: number;
      participantsEvaluated: number;
      remindersCreated: number;
      remindersDelivered: number;
      remindersRetried: number;
      remindersFailed: number;
      celebrationsCreated: number;
      pushSent: number;
      pushFailed: number;
      pushExpired: number;
    } | null;
  };
  aiConfigured: boolean;
  pushVapidInfo: { configured: boolean; publicKey?: string; source?: string };
}

export async function fetchAdminDeliveryMonitor(): Promise<AdminDeliveryMonitorResponse> {
  const res = await fetch('/api/countdowns/admin/monitor', {
    headers: buildHeaders({ includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function retryAdminNotification(notificationId: string): Promise<{ notification: ScheduledNotificationRecord }> {
  const res = await fetch(`/api/countdowns/admin/notifications/${encodeURIComponent(notificationId)}/retry`, {
    method: 'POST',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function triggerAdminSchedulerTick(): Promise<{ summary: AdminDeliveryMonitorResponse['scheduler']['lastTick'] }> {
  const res = await fetch('/api/countdowns/admin/scheduler/run', {
    method: 'POST',
    headers: buildHeaders({ includeAdmin: true }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}
