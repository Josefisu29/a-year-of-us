import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import type {
  CountdownEvent,
  CountdownListQuery,
  CountdownMemberRecord,
  CountdownWish,
  CountdownWishReport,
} from '../../types/countdown';
import { db } from '../firebase';
import {
  buildInitialGeneralEvents,
  normalizeCountdownEvent,
  queryCountdownEvents,
} from './officialCatalog';
import { emitLocalSyncSignal } from './countdownRealtime';
import type {
  MotionWishSlide,
  WishRelationship,
  WishTemplateStyle,
  WishVisibility,
} from '../../types/wishesInMotion';
import {
  buildOfficialEditorialSlides,
  orderWishesQueue,
} from './wishesScheduler';

const SERVERLESS_STATE_KEY = 'ayou_serverless_countdowns_v1';

interface ServerlessState {
  personalEvents: CountdownEvent[];
  joinedByEvent: Record<string, Record<string, CountdownMemberRecord>>;
  wishesByEvent: Record<string, CountdownWish[]>;
  wishReactionsByEvent?: Record<string, Record<string, Record<string, string[]>>>; // eventId -> wishId -> participantId -> emojis
  stageReactionsByEvent?: Record<string, Record<string, number>>;
  reports?: CountdownWishReport[];
}

function emptyState(): ServerlessState {
  return {
    personalEvents: [],
    joinedByEvent: {},
    wishesByEvent: {},
    wishReactionsByEvent: {},
    stageReactionsByEvent: {},
    reports: [],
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
      wishReactionsByEvent:
        parsed.wishReactionsByEvent && typeof parsed.wishReactionsByEvent === 'object'
          ? parsed.wishReactionsByEvent
          : {},
      stageReactionsByEvent:
        parsed.stageReactionsByEvent && typeof parsed.stageReactionsByEvent === 'object'
          ? parsed.stageReactionsByEvent
          : {},
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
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

/**
 * Live Firestore onSnapshot listener for public Countdown events when operating without Express.
 */
export function subscribeFirestorePublicCountdowns(
  onUpdate: (events: CountdownEvent[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  try {
    const q = query(
      collection(db, 'countdownEvents'),
      where('privacy', '==', 'public'),
      where('lifecycleStatus', '==', 'published')
    );
    return onSnapshot(
      q,
      snap => {
        const events: CountdownEvent[] = [];
        snap.forEach(docSnap => {
          const normalized = normalizeCountdownEvent({ id: docSnap.id, ...docSnap.data() }, docSnap.id);
          if (normalized && normalized.privacy === 'public' && normalized.lifecycleStatus === 'published') {
            events.push(normalized);
          }
        });
        cachedFirestorePublicEvents = { fetchedAtMs: Date.now(), events };
        onUpdate(events);
      },
      () => {
        // Offline / unconfigured Firestore degrades gracefully without throwing
      }
    );
  } catch {
    return () => {};
  }
}

/**
 * Live Firestore onSnapshot listener for approved wishes on a public Countdown event.
 */
export function subscribeFirestoreEventWishes(
  eventId: string,
  onUpdate: (wishes: CountdownWish[]) => void
): () => void {
  if (typeof window === 'undefined' || !eventId) return () => {};
  try {
    const q = query(
      collection(db, 'countdownEvents', eventId, 'wishes'),
      where('moderationStatus', '==', 'approved')
    );
    return onSnapshot(
      q,
      snap => {
        const wishes: CountdownWish[] = [];
        snap.forEach(docSnap => {
          const d = docSnap.data() as Partial<CountdownWish>;
          wishes.push({
            id: docSnap.id,
            eventId,
            authorId: String(d.authorId || 'guest'),
            authorName: String(d.authorName || 'Community Member'),
            countryCode: typeof d.countryCode === 'string' ? d.countryCode : undefined,
            message: String(d.message || ''),
            groupScope: d.groupScope === 'group' ? 'group' : 'global',
            groupId: typeof d.groupId === 'string' ? d.groupId : undefined,
            moderationStatus: 'approved',
            reactionCounts:
              d.reactionCounts && typeof d.reactionCounts === 'object' ? d.reactionCounts : {},
            reportCount: Number(d.reportCount || 0),
            createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
          });
        });
        wishes.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        onUpdate(wishes);
      },
      () => {
        // Graceful degradation if unauthenticated/blocked/offline
      }
    );
  } catch {
    return () => {};
  }
}

function hydrateServerlessMetrics(ev: CountdownEvent, state: ServerlessState): CountdownEvent {
  const members = Object.values(state.joinedByEvent[ev.id] || {});
  const wishes = (state.wishesByEvent[ev.id] || []).filter(w => w.moderationStatus === 'approved');
  const wishReactions = wishes.reduce(
    (sum, w) => sum + Object.values(w.reactionCounts || {}).reduce((a, b) => a + b, 0),
    0
  );
  const stageReactions = Object.values(state.stageReactionsByEvent?.[ev.id] || {}).reduce(
    (a, b) => a + b,
    0
  );
  return {
    ...ev,
    metrics: {
      ...ev.metrics,
      verifiedParticipants: Math.max(ev.metrics.verifiedParticipants, members.length),
      activeMembers: Math.max(ev.metrics.activeMembers, members.length),
      wishCount: Math.max(ev.metrics.wishCount, wishes.length),
      reactionCount: Math.max(ev.metrics.reactionCount, wishReactions + stageReactions),
    },
  };
}

function buildServerlessParticipantSummary(evId: string, state: ServerlessState) {
  const membersMap = state.joinedByEvent[evId] || {};
  const recentParticipants = Object.values(membersMap)
    .filter(m => m.showDisplayName)
    .sort((a, b) => Date.parse(b.joinedAt) - Date.parse(a.joinedAt))
    .slice(0, 16)
    .map(m => ({ displayName: m.displayName, countryCode: m.countryCode, joinedAt: m.joinedAt }));

  const countryMap = new Map<string, number>();
  for (const m of Object.values(membersMap)) {
    if (m.countryCode) {
      countryMap.set(m.countryCode, (countryMap.get(m.countryCode) || 0) + 1);
    }
  }
  const countryBreakdown = Array.from(countryMap.entries())
    .map(([countryCode, count]) => ({ countryCode, count }))
    .sort((a, b) => b.count - a.count);

  return { countryBreakdown, recentParticipants };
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
  const { countryBreakdown, recentParticipants } = buildServerlessParticipantSummary(found.id, state);

  return {
    event: found,
    joined: Boolean(myMembership),
    myMembership,
    isOwner,
    countryBreakdown,
    recentParticipants,
    stageReactions: { ...(state.stageReactionsByEvent?.[found.id] || {}) },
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
  const hydrated = hydrateServerlessMetrics(target, state);
  const summary = buildServerlessParticipantSummary(target.id, state);
  emitLocalSyncSignal({
    kind: 'event-updated',
    event: hydrated,
    ...summary,
    membershipChangedFor: { participantId, action: 'joined' },
  });
  return {
    event: hydrated,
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
  const hydrated = hydrateServerlessMetrics(target, state);
  if (had) {
    const summary = buildServerlessParticipantSummary(target.id, state);
    emitLocalSyncSignal({
      kind: 'event-updated',
      event: hydrated,
      ...summary,
      membershipChangedFor: { participantId, action: 'left' },
    });
  }
  return {
    event: hydrated,
    removed: had,
  };
}

export function listServerlessWishes(
  eventId: string,
  participantId?: string
): {
  wishes: CountdownWish[];
  total: number;
  page: number;
  pageSize: number;
} {
  const state = loadServerlessState();
  const wishes = (state.wishesByEvent[eventId] || [])
    .filter(w => w.moderationStatus === 'approved')
    .map(w => ({
      ...w,
      reactedByMe: participantId ? state.wishReactionsByEvent?.[eventId]?.[w.id]?.[participantId] || [] : [],
    }));
  return { wishes, total: wishes.length, page: 1, pageSize: 24 };
}

export function postServerlessWish(
  eventId: string,
  participantId: string,
  body: {
    authorName: string;
    message: string;
    countryCode?: string;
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
  }
): { wish: CountdownWish } {
  const state = loadServerlessState();
  const cleanMsg = (body.message || '').replace(/[<>]/g, '').trim().slice(0, 500);
  if (cleanMsg.length < 3) {
    throw new Error('Wish message must be at least 3 characters.');
  }
  const isAnonymous = Boolean(body.isAnonymous);
  const authorName = isAnonymous
    ? 'A Well-Wisher'
    : (body.authorName || 'A Well-Wisher').replace(/[<>]/g, '').trim().slice(0, 60) || 'A Well-Wisher';

  const wish: CountdownWish = {
    id: `wish_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    eventId,
    authorId: participantId,
    authorName,
    countryCode: body.countryCode,
    message: cleanMsg,
    templateStyle: body.templateStyle || (isAnonymous ? 'anonymous-wish' : 'golden-wish'),
    isAnonymous,
    visibility: body.visibility || 'public-community',
    relationship: body.relationship,
    recipientId: body.recipientId,
    recipientName: body.recipientName,
    photoUrl: body.photoUrl,
    photoCaption: body.photoCaption,
    voiceUrl: body.voiceUrl,
    voiceDurationSec: body.voiceDurationSec,
    soundThemeId: body.soundThemeId,
    savedKeepsake: false,
    moderationStatus: 'approved',
    reactionCounts: {},
    reportCount: 0,
    createdAt: new Date().toISOString(),
  };
  state.wishesByEvent[eventId] = [wish, ...(state.wishesByEvent[eventId] || [])].slice(0, 100);
  saveServerlessState(state);
  emitLocalSyncSignal({ kind: 'wish-added', eventId, wish });
  return { wish: { ...wish, reactedByMe: [] } };
}

export function listServerlessWishesInMotion(
  eventId: string,
  participantId?: string,
  options?: {
    filter?: 'all' | 'personal' | 'community' | 'official';
    includeCommunity?: boolean;
  }
): { slides: MotionWishSlide[]; total: number; eventTitle: string } {
  const state = loadServerlessState();
  const rawWishes = (state.wishesByEvent[eventId] || []).filter(w => w.moderationStatus === 'approved');

  const mapped: MotionWishSlide[] = rawWishes.map(w => {
    const isPersonal = Boolean(w.recipientId && participantId && w.recipientId === participantId);
    const isMine = Boolean(participantId && w.authorId === participantId);
    const sourceType = isPersonal || isMine ? 'personal' : (w.groupScope === 'group' ? 'circle' : 'community');
    return {
      id: w.id,
      eventId,
      source: sourceType,
      templateStyle: w.templateStyle || (w.isAnonymous ? 'anonymous-wish' : 'golden-wish'),
      visibility: w.visibility || 'public-community',
      authorId: w.authorId,
      authorName: w.isAnonymous ? 'A Well-Wisher' : w.authorName,
      isAnonymous: w.isAnonymous,
      recipientId: w.recipientId,
      recipientName: w.recipientName,
      relationship: w.relationship as WishRelationship | undefined,
      message: w.message,
      photoUrl: w.photoUrl,
      photoCaption: w.photoCaption,
      voiceUrl: w.voiceUrl,
      voiceDurationSec: w.voiceDurationSec,
      soundThemeId: w.soundThemeId,
      savedKeepsake: w.savedKeepsake,
      moderationStatus: w.moderationStatus,
      isOfficial: false,
      createdAt: w.createdAt,
    };
  });

  const { intro, outro } = buildOfficialEditorialSlides(eventId, 'New Year 2027', 2027);
  const slides = orderWishesQueue({
    wishes: mapped,
    participantId,
    officialIntro: intro,
    officialOutro: outro,
    includeCommunity: options?.includeCommunity !== false,
    filter: options?.filter || 'all',
  });

  return { slides, total: slides.length, eventTitle: 'New Year 2027' };
}

export function toggleServerlessWishKeepsake(
  eventId: string,
  wishId: string,
  saved: boolean
): { ok: boolean; wishId: string; saved: boolean } {
  const state = loadServerlessState();
  const list = state.wishesByEvent[eventId] || [];
  const target = list.find(w => w.id === wishId);
  if (!target) throw new Error('Wish not found.');
  target.savedKeepsake = Boolean(saved);
  saveServerlessState(state);
  return { ok: true, wishId, saved: Boolean(saved) };
}

export function deleteServerlessWish(
  eventId: string,
  wishId: string,
  participantId: string
): { deleted: true; wishId: string } {
  const state = loadServerlessState();
  const list = state.wishesByEvent[eventId] || [];
  const idx = list.findIndex(w => w.id === wishId);
  if (idx === -1) throw new Error('Wish not found.');
  const ownerMatch = state.personalEvents.some(e => e.id === eventId && e.ownerId === participantId);
  if (list[idx].authorId !== participantId && !ownerMatch) {
    throw new Error('You can only delete your own wishes.');
  }
  list.splice(idx, 1);
  saveServerlessState(state);
  emitLocalSyncSignal({ kind: 'wish-deleted', eventId, wishId });
  return { deleted: true, wishId };
}

export function reactToServerlessWish(
  eventId: string,
  wishId: string,
  participantId: string,
  emoji: string
): { wish: CountdownWish } {
  const state = loadServerlessState();
  const wish = (state.wishesByEvent[eventId] || []).find(w => w.id === wishId);
  if (!wish) throw new Error('Wish not found.');
  if (!state.wishReactionsByEvent) state.wishReactionsByEvent = {};
  if (!state.wishReactionsByEvent[eventId]) state.wishReactionsByEvent[eventId] = {};
  if (!state.wishReactionsByEvent[eventId][wishId]) state.wishReactionsByEvent[eventId][wishId] = {};
  const mine = new Set(state.wishReactionsByEvent[eventId][wishId][participantId] || []);
  if (mine.has(emoji)) {
    mine.delete(emoji);
    wish.reactionCounts[emoji] = Math.max(0, (wish.reactionCounts[emoji] || 1) - 1);
  } else {
    mine.add(emoji);
    wish.reactionCounts[emoji] = (wish.reactionCounts[emoji] || 0) + 1;
  }
  state.wishReactionsByEvent[eventId][wishId][participantId] = Array.from(mine);
  saveServerlessState(state);
  const broadcastWish: CountdownWish = { ...wish, reactedByMe: undefined };
  emitLocalSyncSignal({ kind: 'wish-updated', eventId, wish: broadcastWish });
  return { wish: { ...wish, reactedByMe: Array.from(mine) } };
}

export function reportServerlessWish(
  eventId: string,
  wishId: string,
  reporterId: string,
  reason: string
): { report: CountdownWishReport } {
  const state = loadServerlessState();
  const wish = (state.wishesByEvent[eventId] || []).find(w => w.id === wishId);
  if (!wish) throw new Error('Wish not found.');
  wish.reportCount += 1;
  const report: CountdownWishReport = {
    id: `rep_${Date.now().toString(36)}`,
    eventId,
    wishId,
    reporterId,
    reason: reason.trim().slice(0, 200) || 'Inappropriate content',
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  state.reports = [report, ...(state.reports || [])].slice(0, 50);
  saveServerlessState(state);
  emitLocalSyncSignal({ kind: 'wish-updated', eventId, wish: { ...wish, reactedByMe: undefined } });
  return { report };
}

export function sendServerlessStageReaction(
  eventId: string,
  emoji: string
): { reactionCounts: Record<string, number>; totalReactions: number } {
  const state = loadServerlessState();
  if (!state.stageReactionsByEvent) state.stageReactionsByEvent = {};
  if (!state.stageReactionsByEvent[eventId]) state.stageReactionsByEvent[eventId] = {};
  state.stageReactionsByEvent[eventId][emoji] = (state.stageReactionsByEvent[eventId][emoji] || 0) + 1;
  saveServerlessState(state);
  const reactionCounts = { ...state.stageReactionsByEvent[eventId] };
  const totalReactions = Object.values(reactionCounts).reduce((a, b) => a + b, 0);
  emitLocalSyncSignal({
    kind: 'stage-reaction',
    eventId,
    emoji,
    reactionCounts,
    totalReactions,
  });
  return { reactionCounts, totalReactions };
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
  emitLocalSyncSignal({ kind: 'catalog-upsert', event: normalized });
  emitLocalSyncSignal({ kind: 'mine-dirty' });
  return { event: normalized, ownerSecret: `local_${id}` };
}

export function updateServerlessCountdown(
  eventId: string,
  patch: Record<string, unknown>,
  participantId: string
): { event: CountdownEvent } {
  const state = loadServerlessState();
  const idx = state.personalEvents.findIndex(e => e.id === eventId && e.ownerId === participantId);
  if (idx === -1) {
    throw new Error('You do not have permission to edit this countdown offline.');
  }
  const existing = state.personalEvents[idx];
  const merged = normalizeCountdownEvent(
    {
      ...existing,
      ...patch,
      visual:
        patch.visual && typeof patch.visual === 'object'
          ? { ...existing.visual, ...(patch.visual as Record<string, unknown>) }
          : existing.visual,
      audio:
        patch.audio && typeof patch.audio === 'object'
          ? { ...existing.audio, ...(patch.audio as Record<string, unknown>) }
          : existing.audio,
      afterglow:
        patch.afterglow && typeof patch.afterglow === 'object'
          ? { ...existing.afterglow, ...(patch.afterglow as Record<string, unknown>) }
          : existing.afterglow,
      id: existing.id,
      slug: existing.slug,
      kind: existing.kind,
      ownerId: existing.ownerId,
      updatedAt: new Date().toISOString(),
    },
    existing.id
  );
  if (!merged) throw new Error('Invalid countdown update.');
  state.personalEvents[idx] = merged;
  saveServerlessState(state);
  const hydrated = hydrateServerlessMetrics(merged, state);
  const summary = buildServerlessParticipantSummary(merged.id, state);
  emitLocalSyncSignal({ kind: 'event-updated', event: hydrated, ...summary });
  return { event: hydrated };
}

export function deleteServerlessCountdown(eventId: string, participantId: string): void {
  const state = loadServerlessState();
  const idx = state.personalEvents.findIndex(e => e.id === eventId && e.ownerId === participantId);
  if (idx === -1) {
    throw new Error('You do not have permission to delete this countdown.');
  }
  state.personalEvents.splice(idx, 1);
  delete state.joinedByEvent[eventId];
  delete state.wishesByEvent[eventId];
  saveServerlessState(state);
  emitLocalSyncSignal({ kind: 'event-deleted', eventId });
}
