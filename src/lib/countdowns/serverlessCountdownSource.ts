import { collection, getDocs, query, where } from 'firebase/firestore';
import type {
  CountdownEvent,
  CountdownListQuery,
  CountdownMemberRecord,
  CountdownWish,
} from '../../types/countdown';
import { db } from '../firebase';
import {
  buildInitialGeneralEvents,
  normalizeCountdownEvent,
  queryCountdownEvents,
} from './officialCatalog';

const SERVERLESS_STATE_KEY = 'ayou_serverless_countdowns_v1';

interface ServerlessState {
  personalEvents: CountdownEvent[];
  joinedByEvent: Record<string, Record<string, CountdownMemberRecord>>;
  wishesByEvent: Record<string, CountdownWish[]>;
}

function emptyState(): ServerlessState {
  return {
    personalEvents: [],
    joinedByEvent: {},
    wishesByEvent: {},
  };
}

function loadServerlessState(): ServerlessState {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = window.localStorage.getItem(SERVERLESS_STATE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<ServerlessState>;
    return {
      personalEvents: Array.isArray(parsed.personalEvents)
        ? parsed.personalEvents
            .map(e => normalizeCountdownEvent(e))
            .filter((e): e is CountdownEvent => Boolean(e))
        : [],
      joinedByEvent:
        parsed.joinedByEvent && typeof parsed.joinedByEvent === 'object' ? parsed.joinedByEvent : {},
      wishesByEvent:
        parsed.wishesByEvent && typeof parsed.wishesByEvent === 'object' ? parsed.wishesByEvent : {},
    };
  } catch {
    return emptyState();
  }
}

function saveServerlessState(state: ServerlessState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SERVERLESS_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

let cachedFirestorePublicEvents: { fetchedAtMs: number; events: CountdownEvent[] } | null = null;
const FIRESTORE_CACHE_TTL_MS = 60_000;

export async function fetchPublicFirestoreCountdowns(): Promise<CountdownEvent[]> {
  if (typeof window === 'undefined') {
    return [];
  }
  if (
    cachedFirestorePublicEvents &&
    Date.now() - cachedFirestorePublicEvents.fetchedAtMs < FIRESTORE_CACHE_TTL_MS
  ) {
    return cachedFirestorePublicEvents.events;
  }

  try {
    const q = query(
      collection(db, 'countdownEvents'),
      where('privacy', '==', 'public'),
      where('lifecycleStatus', '==', 'published')
    );
    const snap = await Promise.race([
      getDocs(q),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 2500)),
    ]);
    if (!snap) return [];

    const events: CountdownEvent[] = [];
    snap.forEach(docSnap => {
      const normalized = normalizeCountdownEvent({ id: docSnap.id, ...docSnap.data() }, docSnap.id);
      if (normalized && normalized.privacy === 'public' && normalized.lifecycleStatus === 'published') {
        events.push(normalized);
      }
    });
    cachedFirestorePublicEvents = { fetchedAtMs: Date.now(), events };
    return events;
  } catch {
    // Offline, unavailable, or unconfigured Firestore falls back cleanly to canonical official catalog
    return [];
  }
}

function hydrateServerlessMetrics(ev: CountdownEvent, state: ServerlessState): CountdownEvent {
  const members = Object.values(state.joinedByEvent[ev.id] || {});
  const wishes = (state.wishesByEvent[ev.id] || []).filter(w => w.moderationStatus === 'approved');
  return {
    ...ev,
    metrics: {
      ...ev.metrics,
      verifiedParticipants: Math.max(ev.metrics.verifiedParticipants, members.length),
      activeMembers: Math.max(ev.metrics.activeMembers, members.length),
      wishCount: Math.max(ev.metrics.wishCount, wishes.length),
    },
  };
}

async function getMergedServerlessCatalog(
  participantId?: string,
  includePrivateOwned = false
): Promise<{ events: CountdownEvent[]; state: ServerlessState }> {
  const state = loadServerlessState();
  const [firestorePublic, official] = await Promise.all([
    fetchPublicFirestoreCountdowns(),
    Promise.resolve(buildInitialGeneralEvents()),
  ]);

  const byId = new Map<string, CountdownEvent>();
  for (const ev of official) {
    byId.set(ev.id, ev);
  }
  for (const ev of firestorePublic) {
    if (ev.privacy === 'public' && ev.lifecycleStatus === 'published') {
      byId.set(ev.id, ev);
    }
  }
  for (const ev of state.personalEvents) {
    const isOwner = Boolean(participantId && ev.ownerId === participantId);
    if ((ev.privacy === 'public' && ev.lifecycleStatus === 'published') || (includePrivateOwned && isOwner)) {
      byId.set(ev.id, ev);
    }
  }

  const hydrated = Array.from(byId.values()).map(ev => hydrateServerlessMetrics(ev, state));
  return { events: hydrated, state };
}

export async function listServerlessCountdowns(
  listQuery: CountdownListQuery = {},
  participantId?: string
): Promise<{
  events: CountdownEvent[];
  total: number;
  page: number;
  pageSize: number;
  joinedIds: string[];
}> {
  const { events, state } = await getMergedServerlessCatalog(participantId, listQuery.kind === 'personal');
  const joinedIds: string[] = [];
  if (participantId) {
    for (const [evId, memberMap] of Object.entries(state.joinedByEvent)) {
      if (memberMap[participantId]) joinedIds.push(evId);
    }
  }

  const result = queryCountdownEvents(events, listQuery, {
    nowMs: Date.now(),
    allowNonPublic: ev =>
      listQuery.kind === 'personal' && Boolean(participantId && ev.ownerId === participantId),
  });

  return {
    ...result,
    joinedIds,
  };
}

export async function listServerlessPersonalAndJoined(participantId: string): Promise<{
  created: CountdownEvent[];
  joined: CountdownEvent[];
}> {
  const { events, state } = await getMergedServerlessCatalog(participantId, true);
  const created = events.filter(ev => ev.ownerId === participantId && ev.kind === 'personal');
  const joined = events.filter(ev => Boolean(state.joinedByEvent[ev.id]?.[participantId]));
  return { created, joined };
}

export async function getServerlessCountdownDetail(
  eventIdOrSlug: string,
  participantId?: string
): Promise<{
  event: CountdownEvent;
  joined: boolean;
  myMembership: CountdownMemberRecord | null;
  isOwner: boolean;
  countryBreakdown: { countryCode: string; count: number }[];
  recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[];
  stageReactions?: Record<string, number>;
} | null> {
  const { events, state } = await getMergedServerlessCatalog(participantId, true);
  const needle = eventIdOrSlug.trim().toLowerCase();
  const found = events.find(ev => ev.id.toLowerCase() === needle || ev.slug.toLowerCase() === needle);
  if (!found) return null;

  const isOwner = Boolean(participantId && found.ownerId === participantId && found.kind === 'personal');
  if (found.privacy === 'private' && !isOwner) {
    return null;
  }

  const membersMap = state.joinedByEvent[found.id] || {};
  const myMembership = participantId ? membersMap[participantId] || null : null;
  const recentParticipants = Object.values(membersMap)
    .filter(m => m.showDisplayName)
    .slice(0, 20)
    .map(m => ({ displayName: m.displayName, countryCode: m.countryCode, joinedAt: m.joinedAt }));

  const countryMap = new Map<string, number>();
  for (const m of Object.values(membersMap)) {
    if (m.countryCode) {
      countryMap.set(m.countryCode, (countryMap.get(m.countryCode) || 0) + 1);
    }
  }

  return {
    event: found,
    joined: Boolean(myMembership),
    myMembership,
    isOwner,
    countryBreakdown: Array.from(countryMap.entries()).map(([countryCode, count]) => ({
      countryCode,
      count,
    })),
    recentParticipants,
    stageReactions: {},
  };
}

export async function joinServerlessCountdown(
  eventId: string,
  participantId: string,
  body: {
    displayName?: string;
    showDisplayName?: boolean;
    countryCode?: string;
    notificationsEnabled?: boolean;
  }
): Promise<{ event: CountdownEvent; membership: CountdownMemberRecord; alreadyJoined: boolean }> {
  const { events, state } = await getMergedServerlessCatalog(participantId, true);
  const target = events.find(ev => ev.id === eventId || ev.slug === eventId);
  if (!target) {
    throw new Error('Countdown not found.');
  }
  const nowIso = new Date().toISOString();
  const existing = state.joinedByEvent[target.id]?.[participantId];
  const membership: CountdownMemberRecord = existing || {
    eventId: target.id,
    participantId,
    displayName: (body.displayName || 'Community Member').trim().slice(0, 60) || 'Community Member',
    showDisplayName: body.showDisplayName ?? true,
    countryCode: body.countryCode,
    notificationsEnabled: body.notificationsEnabled ?? true,
    joinedAt: nowIso,
    updatedAt: nowIso,
  };
  if (!existing) {
    state.joinedByEvent[target.id] = {
      ...(state.joinedByEvent[target.id] || {}),
      [participantId]: membership,
    };
    saveServerlessState(state);
  }
  return {
    event: hydrateServerlessMetrics(target, state),
    membership,
    alreadyJoined: Boolean(existing),
  };
}

export async function leaveServerlessCountdown(
  eventId: string,
  participantId: string
): Promise<{ event: CountdownEvent; removed: boolean }> {
  const { events, state } = await getMergedServerlessCatalog(participantId, true);
  const target = events.find(ev => ev.id === eventId || ev.slug === eventId);
  if (!target) {
    throw new Error('Countdown not found.');
  }
  const had = Boolean(state.joinedByEvent[target.id]?.[participantId]);
  if (had && state.joinedByEvent[target.id]) {
    delete state.joinedByEvent[target.id][participantId];
    saveServerlessState(state);
  }
  return {
    event: hydrateServerlessMetrics(target, state),
    removed: had,
  };
}

export function listServerlessWishes(eventId: string): {
  wishes: CountdownWish[];
  total: number;
  page: number;
  pageSize: number;
} {
  const state = loadServerlessState();
  const wishes = (state.wishesByEvent[eventId] || []).filter(w => w.moderationStatus === 'approved');
  return { wishes, total: wishes.length, page: 1, pageSize: 24 };
}

export function postServerlessWish(
  eventId: string,
  participantId: string,
  body: { authorName: string; message: string; countryCode?: string }
): { wish: CountdownWish } {
  const state = loadServerlessState();
  const cleanMsg = (body.message || '').replace(/[<>]/g, '').trim().slice(0, 280);
  if (cleanMsg.length < 3) {
    throw new Error('Wish message must be at least 3 characters.');
  }
  const wish: CountdownWish = {
    id: `wish_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    eventId,
    authorId: participantId,
    authorName: (body.authorName || 'Community Member').replace(/[<>]/g, '').trim().slice(0, 60) || 'Community Member',
    countryCode: body.countryCode,
    message: cleanMsg,
    moderationStatus: 'approved',
    reactionCounts: {},
    reportCount: 0,
    createdAt: new Date().toISOString(),
  };
  state.wishesByEvent[eventId] = [wish, ...(state.wishesByEvent[eventId] || [])].slice(0, 100);
  saveServerlessState(state);
  return { wish };
}

export function createServerlessPersonalCountdown(
  payload: Record<string, unknown>,
  participantId: string
): { event: CountdownEvent; ownerSecret: string } {
  const state = loadServerlessState();
  const nowIso = new Date().toISOString();
  const id = `per_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const normalized = normalizeCountdownEvent(
    {
      ...payload,
      id,
      slug: id,
      kind: 'personal',
      ownerId: participantId,
      featured: false,
      lifecycleStatus: 'published',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    id
  );
  if (!normalized) {
    throw new Error('Please provide a valid title and date for your countdown.');
  }
  state.personalEvents.unshift(normalized);
  saveServerlessState(state);
  return { event: normalized, ownerSecret: `local_${id}` };
}
