import type {
  CountdownAuditLogEntry,
  CountdownEvent,
  CountdownGroup,
  CountdownInvitation,
  CountdownListQuery,
  CountdownMemberRecord,
  CountdownNotificationPrefs,
  CountdownNotificationRecord,
  CountdownStoryProfile,
  CountdownWish,
  CountdownWishReport,
} from '../../types/countdown';
import { createDefaultNotificationPrefs } from './notificationEngine';

const PARTICIPANT_KEY = 'ayou_countdown_participant_id_v1';
const OWNER_SECRETS_KEY = 'ayou_countdown_owner_secrets_v1';
const SAVED_EVENTS_KEY = 'ayou_countdown_saved_ids_v1';
const NOTIF_PREFS_KEY = 'ayou_countdown_notif_prefs_v1';
const NOTIF_LOG_KEY = 'ayou_countdown_notif_log_v1';

// Admin & passcode unlock tokens live strictly in JS memory (never localStorage/sessionStorage)
let inMemoryAdminToken = '';
const inMemoryPasscodeTokens = new Map<string, string>();
let cachedServerOffsetMs = 0;
let lastTimeSyncAt = 0;

export function setAdminSessionToken(token: string): void {
  inMemoryAdminToken = token;
}

export function getAdminSessionToken(): string {
  return inMemoryAdminToken;
}

export function setEventPasscodeToken(eventIdOrSlug: string, token: string): void {
  inMemoryPasscodeTokens.set(eventIdOrSlug, token);
}

export function getEventPasscodeToken(eventIdOrSlug?: string): string {
  if (!eventIdOrSlug) return '';
  return inMemoryPasscodeTokens.get(eventIdOrSlug) || '';
}

export function getOrCreateParticipantId(firebaseUid?: string | null): string {
  if (firebaseUid && /^[a-zA-Z0-9_-]{4,128}$/.test(firebaseUid)) {
    return `uid_${firebaseUid}`;
  }
  try {
    const existing = window.localStorage.getItem(PARTICIPANT_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,96}$/.test(existing)) return existing;
    const fresh = `guest_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    window.localStorage.setItem(PARTICIPANT_KEY, fresh);
    return fresh;
  } catch {
    return `guest_ephemeral_${Date.now().toString(36)}`;
  }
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
  try {
    window.localStorage.setItem(NOTIF_LOG_KEY, JSON.stringify(records.slice(0, 120)));
  } catch {
    // ignore
  }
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

export class CountdownApiError extends Error {
  status: number;
  passcodeProtected?: boolean;
  eventId?: string;
  constructor(message: string, status: number, meta?: { passcodeProtected?: boolean; eventId?: string }) {
    super(message);
    this.status = status;
    this.passcodeProtected = meta?.passcodeProtected;
    this.eventId = meta?.eventId;
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    passcodeProtected?: boolean;
    eventId?: string;
  };
  if (!res.ok) {
    throw new CountdownApiError(data.error || `Request failed (${res.status}).`, res.status, {
      passcodeProtected: data.passcodeProtected,
      eventId: data.eventId,
    });
  }
  return data as T;
}

/**
 * Synchronises with the authoritative backend UTC clock to compute server offset without drift.
 */
export async function syncServerClock(force = false): Promise<{ serverOffsetMs: number; synced: boolean }> {
  if (!force && lastTimeSyncAt && Date.now() - lastTimeSyncAt < 60_000) {
    return { serverOffsetMs: cachedServerOffsetMs, synced: true };
  }
  try {
    const t0 = Date.now();
    const res = await fetch('/api/countdowns/time', { cache: 'no-store' });
    const t1 = Date.now();
    if (!res.ok) return { serverOffsetMs: cachedServerOffsetMs, synced: false };
    const data = (await res.json()) as { serverNowMs?: number };
    if (typeof data.serverNowMs === 'number' && Number.isFinite(data.serverNowMs)) {
      const rttHalf = Math.round((t1 - t0) / 2);
      cachedServerOffsetMs = data.serverNowMs + rttHalf - t1;
      lastTimeSyncAt = t1;
      return { serverOffsetMs: cachedServerOffsetMs, synced: true };
    }
    return { serverOffsetMs: cachedServerOffsetMs, synced: false };
  } catch {
    return { serverOffsetMs: cachedServerOffsetMs, synced: false };
  }
}

export function getAuthoritativeNowMs(): number {
  return Date.now() + cachedServerOffsetMs;
}

export async function fetchCountdowns(
  query: CountdownListQuery = {},
  firebaseUid?: string | null
): Promise<{ events: CountdownEvent[]; total: number; page: number; pageSize: number; joinedIds: string[] }> {
  const params = new URLSearchParams();
  if (query.search) params.set('q', query.search);
  if (query.category && query.category !== 'all') params.set('category', query.category);
  if (query.region && query.region !== 'ALL') params.set('region', query.region);
  if (query.dateFilter && query.dateFilter !== 'all') params.set('date', query.dateFilter);
  if (query.sort) params.set('sort', query.sort);
  if (query.kind && query.kind !== 'all') params.set('kind', query.kind);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));

  const res = await fetch(`/api/countdowns?${params.toString()}`, {
    headers: buildHeaders({ firebaseUid, includeOwnerMap: true, includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function fetchMyCountdowns(
  firebaseUid?: string | null
): Promise<{ created: CountdownEvent[]; joined: CountdownEvent[] }> {
  const res = await fetch('/api/countdowns/mine', {
    headers: buildHeaders({ firebaseUid, includeOwnerMap: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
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
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}${qs}`, {
    headers: buildHeaders({
      firebaseUid: options?.firebaseUid,
      eventIdForOwner: eventId,
      includeAdmin: true,
      passcodeToken: options?.passcodeToken,
    }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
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
  const res = await fetch('/api/countdowns', {
    method: 'POST',
    headers: buildHeaders({ firebaseUid: options?.firebaseUid, includeAdmin: options?.asAdmin }),
    body: JSON.stringify(payload),
  });
  const created = await parseJsonOrThrow<{ event: CountdownEvent; ownerSecret: string }>(res);
  if (created.ownerSecret) {
    saveOwnerSecret(created.event.id, created.ownerSecret);
  }
  return created;
}

export async function updateCountdown(
  eventId: string,
  patch: Record<string, unknown>,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ event: CountdownEvent }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    headers: buildHeaders({
      firebaseUid: options?.firebaseUid,
      eventIdForOwner: eventId,
      includeAdmin: options?.asAdmin,
    }),
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow(res);
}

export async function deleteCountdown(
  eventId: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<void> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: buildHeaders({
      firebaseUid: options?.firebaseUid,
      eventIdForOwner: eventId,
      includeAdmin: options?.asAdmin,
    }),
  });
  await parseJsonOrThrow(res);
}

export async function joinCountdown(
  eventId: string,
  body: {
    displayName?: string;
    showDisplayName?: boolean;
    countryCode?: string;
    notificationsEnabled?: boolean;
    inviteToken?: string;
  },
  firebaseUid?: string | null
): Promise<{ event: CountdownEvent; membership: CountdownMemberRecord; alreadyJoined: boolean }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/join`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function leaveCountdown(
  eventId: string,
  firebaseUid?: string | null
): Promise<{ event: CountdownEvent; removed: boolean }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/leave`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid }),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function sendLiveHeartbeat(eventId: string, firebaseUid?: string | null): Promise<number> {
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
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/wishes?${params.toString()}`, {
    headers: buildHeaders({
      firebaseUid: options?.firebaseUid,
      eventIdForOwner: eventId,
      includeAdmin: true,
    }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
}

export async function postWish(
  eventId: string,
  body: {
    authorName: string;
    message: string;
    countryCode?: string;
    inviteToken?: string;
    groupId?: string;
  },
  firebaseUid?: string | null
): Promise<{ wish: CountdownWish }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/wishes`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId }),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function deleteWish(
  eventId: string,
  wishId: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ deleted: true; wishId: string }> {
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
  return parseJsonOrThrow(res);
}

export async function fetchPrivateGroups(
  eventId: string,
  firebaseUid?: string | null
): Promise<{ groups: CountdownGroup[] }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/groups`, {
    headers: buildHeaders({ firebaseUid, eventIdForOwner: eventId, includeAdmin: true }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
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
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/reactions`, {
    method: 'POST',
    headers: buildHeaders({ firebaseUid: options?.firebaseUid, eventIdForOwner: eventId }),
    body: JSON.stringify({ emoji, inviteToken: options?.inviteToken }),
  });
  return parseJsonOrThrow(res);
}

export async function reactToWish(
  eventId: string,
  wishId: string,
  emoji: string,
  firebaseUid?: string | null
): Promise<{ wish: CountdownWish }> {
  const res = await fetch(
    `/api/countdowns/${encodeURIComponent(eventId)}/wishes/${encodeURIComponent(wishId)}/react`,
    {
      method: 'POST',
      headers: buildHeaders({ firebaseUid }),
      body: JSON.stringify({ emoji }),
    }
  );
  return parseJsonOrThrow(res);
}

export async function reportWish(
  eventId: string,
  wishId: string,
  reason: string,
  firebaseUid?: string | null
): Promise<{ report: CountdownWishReport }> {
  const res = await fetch(
    `/api/countdowns/${encodeURIComponent(eventId)}/wishes/${encodeURIComponent(wishId)}/report`,
    {
      method: 'POST',
      headers: buildHeaders({ firebaseUid }),
      body: JSON.stringify({ reason }),
    }
  );
  return parseJsonOrThrow(res);
}

export async function listCountdownInvitations(
  eventId: string,
  options?: { firebaseUid?: string | null; asAdmin?: boolean }
): Promise<{ invitations: CountdownInvitation[] }> {
  const res = await fetch(`/api/countdowns/${encodeURIComponent(eventId)}/invitations`, {
    headers: buildHeaders({
      firebaseUid: options?.firebaseUid,
      eventIdForOwner: eventId,
      includeAdmin: options?.asAdmin,
    }),
    cache: 'no-store',
  });
  return parseJsonOrThrow(res);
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
  return parseJsonOrThrow(res);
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
  return parseJsonOrThrow(res);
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
  return parseJsonOrThrow(res);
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
