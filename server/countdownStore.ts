import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CelebrationDelivery,
  CountdownAuditLogEntry,
  CountdownCategory,
  CountdownEvent,
  CountdownGroup,
  CountdownInvitation,
  CountdownListQuery,
  CountdownMemberRecord,
  CountdownParticipantPreferences,
  CountdownPrivacy,
  CountdownStoryProfile,
  CountdownStoryTranslation,
  CountdownStoryVersion,
  CountdownWish,
  CountdownWishReport,
  GoodwillMessageConfig,
  GoodwillMessageSource,
  GoodwillTemplateId,
  OperationalErrorRecord,
  ParticipantPushSubscriptionRecord,
  PreparedPersonalGoodwill,
  ScheduledNotificationRecord,
} from '../src/types/countdown.ts';
import type {
  MotionWishSlide,
  WishRelationship,
  WishTemplateStyle,
  WishVisibility,
} from '../src/types/wishesInMotion.ts';
import {
  buildOfficialEditorialSlides,
  orderWishesQueue,
} from '../src/lib/countdowns/wishesScheduler.ts';
import {
  DEFAULT_MILESTONES,
  computeParticipantArrivalUtcMs,
  isValidIanaTimeZone,
  resolveWallClockToUtcMs,
} from '../src/lib/countdowns/countdownEngine.ts';
import {
  GOODWILL_TEMPLATES,
  getDefaultGoodwillConfig,
  sanitizeGoodwillText,
} from '../src/lib/countdowns/goodwillEngine.ts';
import {
  buildInitialGeneralEvents,
  createEmptyCountdownMetrics as emptyMetrics,
  queryCountdownEvents,
} from '../src/lib/countdowns/officialCatalog.ts';
import type {
  AnimationId,
  ChoreographyPreset,
  EventAnimationAssignment,
  PublishedAnimationConfig,
} from '../src/celebration-animations/core/types.ts';
import { ANIMATION_REGISTRY } from '../src/celebration-animations/core/AnimationRegistry.ts';
import { createInitialPublishedConfig } from '../src/celebration-animations/presets/choreographyPresets.ts';

const VALID_ANIMATION_IDS = new Set<string>(ANIMATION_REGISTRY.map(a => a.id));

const VALID_CATEGORIES = new Set<CountdownCategory>([
  'worldwide',
  'national',
  'cultural',
  'religious',
  'seasonal',
  'personal',
  'community',
  'entertainment',
  'user-public',
]);

const VALID_PRIVACY = new Set<CountdownPrivacy>(['private', 'unlisted', 'public']);
const VALID_THEMES = new Set([
  'new-year',
  'christmas',
  'valentines',
  'independence',
  'cultural',
  'seasonal',
  'personal-gold',
  'personal-evergreen',
  'personal-midnight',
  'personal-rose',
  'dawn-lilac',
]);
const VALID_TIMING_MODES = new Set([
  'fixed-global',
  'local-time',
  'selected-location',
  'multi-day',
  'recurring',
]);

function sanitizeWallClock(raw: unknown): CountdownEvent['wallClock'] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const month = Number(r.month);
  const day = Number(r.day);
  if (!Number.isInteger(month) || month < 1 || month > 12) return undefined;
  if (!Number.isInteger(day) || day < 1 || day > 31) return undefined;
  const hour = Number.isFinite(Number(r.hour)) ? Math.max(0, Math.min(23, Math.floor(Number(r.hour)))) : 0;
  const minute = Number.isFinite(Number(r.minute)) ? Math.max(0, Math.min(59, Math.floor(Number(r.minute)))) : 0;
  const second = Number.isFinite(Number(r.second)) ? Math.max(0, Math.min(59, Math.floor(Number(r.second)))) : 0;
  const yearNum = r.year === undefined || r.year === null ? undefined : Number(r.year);
  const year =
    yearNum !== undefined && Number.isInteger(yearNum) && yearNum >= 1970 && yearNum <= 2100
      ? yearNum
      : undefined;
  return year !== undefined ? { year, month, day, hour, minute, second } : { month, day, hour, minute, second };
}

const BLOCKED_WISH_PATTERNS = [
  /<script/i,
  /javascript:/i,
  /onerror\s*=/i,
  /onload\s*=/i,
  /https?:\/\/[^\s]{4,}/i,
  /\b(buy now|free crypto|casino bonus|viagra|click here to win)\b/i,
];

interface PersistedCountdownDb {
  schemaVersion: number;
  adminCredential?: {
    salt: string;
    hash: string;
    claimedAt: string;
  };
  events: CountdownEvent[];
  members: Record<string, Record<string, CountdownMemberRecord>>; // eventId -> participantId -> record
  wishes: Record<string, CountdownWish[]>; // eventId -> wishes
  wishReactions: Record<string, Record<string, string[]>>; // wishId -> participantId -> emojis
  reports: CountdownWishReport[];
  invitations: Record<string, CountdownInvitation>; // token -> invitation
  ownerSecrets: Record<string, string>; // eventId -> sha256(ownerSecret)
  passcodeSecrets?: Record<string, { salt: string; hash: string }>; // eventId -> scrypt hash (never serialized to client)
  groups?: Record<string, CountdownGroup[]>; // eventId -> private groups
  groupMembers?: Record<string, string[]>; // groupId -> participantId[]
  stageReactions?: Record<string, Record<string, number>>; // eventId -> emoji -> count
  auditLogs: CountdownAuditLogEntry[];
  animationConfig?: PublishedAnimationConfig;
  pushSubscriptions?: Record<string, ParticipantPushSubscriptionRecord>; // id -> record
  scheduledNotifications?: ScheduledNotificationRecord[];
  celebrationDeliveries?: CelebrationDelivery[];
  participantPrefs?: Record<string, CountdownParticipantPreferences>; // participantId -> prefs
  operationalErrors?: OperationalErrorRecord[];
}

export function sanitizePlainText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function isValidSafeCountdownId(id: string): boolean {
  return typeof id === 'string' && id.length >= 2 && id.length <= 96 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function isSafeServerMediaUrl(url: unknown): boolean {
  if (typeof url !== 'string' || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.length > 2_800_000) return false; // max ~2MB base64 data URI
  if (trimmed.startsWith('data:image/')) {
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
  }
  if (trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'moment';
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export class CountdownStore {
  private readonly dbFile: string;
  private readonly sessionSecret: Buffer;
  private readonly envAdminSecret: string;
  private initialized = false;
  private db: PersistedCountdownDb = {
    schemaVersion: 1,
    events: [],
    members: {},
    wishes: {},
    wishReactions: {},
    reports: [],
    invitations: {},
    ownerSecrets: {},
    passcodeSecrets: {},
    groups: {},
    groupMembers: {},
    stageReactions: {},
    auditLogs: [],
  };
  // Ephemeral in-memory live viewer presence map: eventId -> Map<viewerId, lastSeenMs>
  private readonly livePresence = new Map<string, Map<string, number>>();
  // In-memory active admin sessions: token -> { actorId, actorLabel, expiresAtMs }
  private readonly adminSessions = new Map<
    string,
    { actorId: string; actorLabel: string; expiresAtMs: number }
  >();
  // In-memory signed passcode unlock sessions: token -> { eventId, participantId, expiresAtMs }
  private readonly passcodeSessions = new Map<
    string,
    { eventId: string; participantId: string; expiresAtMs: number }
  >();
  // Sliding-window timestamps for server-enforced stage live reaction throttling
  private readonly stageReactionWindows = new Map<string, number[]>();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(options?: { dataDir?: string; envAdminSecret?: string }) {
    const baseDir = options?.dataDir || path.resolve(process.cwd(), '.ayou-data');
    this.dbFile = path.join(baseDir, 'countdowns.json');
    this.envAdminSecret = (options?.envAdminSecret ?? process.env.COUNTDOWN_ADMIN_SECRET ?? '').trim();
    const configuredSessionKey = (process.env.COUNTDOWN_SESSION_SECRET || '').trim();
    this.sessionSecret = configuredSessionKey
      ? crypto.createHash('sha256').update(configuredSessionKey).digest()
      : crypto.randomBytes(32);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await fs.mkdir(path.dirname(this.dbFile), { recursive: true });
    try {
      const raw = await fs.readFile(this.dbFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedCountdownDb>;
      if (parsed && Array.isArray(parsed.events)) {
        this.db = {
          schemaVersion: parsed.schemaVersion || 1,
          adminCredential: parsed.adminCredential,
          events: parsed.events,
          members: parsed.members || {},
          wishes: parsed.wishes || {},
          wishReactions: parsed.wishReactions || {},
          reports: parsed.reports || [],
          invitations: parsed.invitations || {},
          ownerSecrets: parsed.ownerSecrets || {},
          passcodeSecrets: parsed.passcodeSecrets || {},
          groups: parsed.groups || {},
          groupMembers: parsed.groupMembers || {},
          stageReactions: parsed.stageReactions || {},
          auditLogs: parsed.auditLogs || [],
          animationConfig: parsed.animationConfig,
          pushSubscriptions: parsed.pushSubscriptions || {},
          scheduledNotifications: parsed.scheduledNotifications || [],
          celebrationDeliveries: parsed.celebrationDeliveries || [],
          participantPrefs: parsed.participantPrefs || {},
          operationalErrors: parsed.operationalErrors || [],
        };
      }
    } catch {
      // Fresh database — seed initial data-driven general celebrations catalog
      const nowIso = new Date().toISOString();
      this.db.events = buildInitialGeneralEvents(nowIso);
      await this.persist();
    }
    if (this.db.events.length === 0) {
      this.db.events = buildInitialGeneralEvents(new Date().toISOString());
      await this.persist();
    } else {
      const defaults = buildInitialGeneralEvents(new Date().toISOString());
      const byId = new Map(defaults.map(e => [e.id, e]));
      let dirty = false;
      for (let i = 0; i < this.db.events.length; i += 1) {
        let cur = this.db.events[i];
        const def = byId.get(cur.id);
        if (def?.story && !cur.story) {
          cur = { ...cur, story: def.story };
          dirty = true;
        }
        // Migrate and enforce New Year 2027 permanent year anchor and participant local midnight
        if (cur.id === 'gen-new-year-2027') {
          if (cur.wallClock?.year !== 2027 || cur.recurrence !== 'none' || cur.timingMode !== 'local-time') {
            cur = {
              ...cur,
              timingMode: 'local-time',
              timeZone: 'UTC',
              locationLabel: 'Your local midnight · Timezone-aware',
              wallClock: { year: 2027, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
              recurrence: 'none',
            };
            dirty = true;
          }
        }

        // Migrate legacy Nigeria Independence Day UTC instant (Africa/Lagos = UTC+1)
        if (
          cur.id === 'gen-nigeria-independence' &&
          cur.targetUtc === '2027-10-01T00:00:00.000Z'
        ) {
          cur = {
            ...cur,
            targetUtc: '2027-09-30T23:00:00.000Z',
          };
          dirty = true;
        }
        if (!cur.goodwillConfig) {
          cur = { ...cur, goodwillConfig: getDefaultGoodwillConfig(cur) };
          dirty = true;
        }
        this.db.events[i] = cur;
      }
      if (dirty) await this.persist();
    }
    this.initialized = true;
  }

  private async persist(): Promise<void> {
    const snapshot = JSON.stringify(this.db, null, 2);
    const tmpFile = `${this.dbFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    this.writeQueue = this.writeQueue.then(async () => {
      await fs.writeFile(tmpFile, snapshot, 'utf8');
      await fs.rename(tmpFile, this.dbFile);
    });
    await this.writeQueue;
  }

  private countLiveViewers(eventId: string, nowMs = Date.now()): number {
    const map = this.livePresence.get(eventId);
    if (!map) return 0;
    const cutoff = nowMs - 90_000;
    for (const [viewerId, lastSeen] of map.entries()) {
      if (lastSeen < cutoff) map.delete(viewerId);
    }
    return map.size;
  }

  private hydrateEventMetrics(event: CountdownEvent, nowMs = Date.now()): CountdownEvent {
    const memberMap = this.db.members[event.id] || {};
    const members = Object.values(memberMap);
    const wishes = (this.db.wishes[event.id] || []).filter(
      w => w.moderationStatus === 'approved' && w.groupScope !== 'group'
    );
    const wishReactionCount = wishes.reduce(
      (sum, w) => sum + Object.values(w.reactionCounts || {}).reduce((a, b) => a + b, 0),
      0
    );
    const stageReactionCount = Object.values(this.db.stageReactions?.[event.id] || {}).reduce(
      (a, b) => a + b,
      0
    );
    return {
      ...event,
      passcodeProtected: Boolean(this.db.passcodeSecrets?.[event.id]?.hash),
      metrics: {
        ...event.metrics,
        verifiedParticipants: members.length,
        activeMembers: members.length,
        liveViewers: this.countLiveViewers(event.id, nowMs),
        wishCount: wishes.length,
        reactionCount: wishReactionCount + stageReactionCount,
      },
    };
  }

  private appendAudit(entry: Omit<CountdownAuditLogEntry, 'id' | 'createdAt'>): void {
    this.db.auditLogs.unshift({
      ...entry,
      id: `audit-${crypto.randomBytes(6).toString('hex')}`,
      createdAt: new Date().toISOString(),
    });
    if (this.db.auditLogs.length > 500) {
      this.db.auditLogs = this.db.auditLogs.slice(0, 500);
    }
  }

  // ---------------------------------------------------------------------------
  // Admin Authentication & First-Run Claim Bootstrap (securecoder-persona)
  // ---------------------------------------------------------------------------

  async getAdminAuthState(bearerToken?: string): Promise<{
    isAdmin: boolean;
    actorLabel?: string;
    configuredViaEnv: boolean;
    claimed: boolean;
    needsFirstRunClaim: boolean;
  }> {
    await this.init();
    const verified = this.verifyAdminBearerToken(bearerToken);
    const configuredViaEnv = Boolean(this.envAdminSecret);
    const claimed = Boolean(this.db.adminCredential?.hash);
    return {
      isAdmin: Boolean(verified),
      actorLabel: verified?.actorLabel,
      configuredViaEnv,
      claimed,
      needsFirstRunClaim: !configuredViaEnv && !claimed,
    };
  }

  verifyAdminBearerToken(
    bearerToken?: string
  ): { actorId: string; actorLabel: string } | null {
    if (!bearerToken || !bearerToken.trim()) return null;
    const session = this.adminSessions.get(bearerToken.trim());
    if (!session) return null;
    if (Date.now() > session.expiresAtMs) {
      this.adminSessions.delete(bearerToken.trim());
      return null;
    }
    return { actorId: session.actorId, actorLabel: session.actorLabel };
  }

  private issueAdminSession(actorId: string, actorLabel: string): { token: string; expiresInSec: number } {
    const raw = crypto.randomBytes(24).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(`${actorId}:${raw}`)
      .digest('base64url');
    const token = `${raw}.${sig}`;
    const expiresInSec = 8 * 3600;
    this.adminSessions.set(token, {
      actorId,
      actorLabel,
      expiresAtMs: Date.now() + expiresInSec * 1000,
    });
    return { token, expiresInSec };
  }

  async claimFirstRunAdmin(password: string, actorLabel = 'Workspace Administrator'): Promise<{
    token: string;
    expiresInSec: number;
    actorLabel: string;
  }> {
    await this.init();
    if (this.envAdminSecret) {
      throw new Error('Admin passcode is already configured via environment variable.');
    }
    if (this.db.adminCredential?.hash) {
      throw new Error('Admin access has already been claimed. Sign in with the admin passcode.');
    }
    const cleanPassword = typeof password === 'string' ? password.trim() : '';
    if (cleanPassword.length < 8 || cleanPassword.length > 128) {
      throw new Error('Choose an admin passcode between 8 and 128 characters.');
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(cleanPassword, salt, 64).toString('hex');
    this.db.adminCredential = {
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    const safeLabel = sanitizePlainText(actorLabel, 80) || 'Workspace Administrator';
    this.appendAudit({
      actorId: 'admin-bootstrap',
      actorLabel: safeLabel,
      action: 'admin.claim',
      targetType: 'admin',
      targetId: 'admin-console',
      summary: 'First-run administrator passcode claimed.',
    });
    await this.persist();
    const issued = this.issueAdminSession('admin-bootstrap', safeLabel);
    return { ...issued, actorLabel: safeLabel };
  }

  async loginAdmin(password: string, actorLabel = 'Event Administrator'): Promise<{
    token: string;
    expiresInSec: number;
    actorLabel: string;
  }> {
    await this.init();
    const candidate = typeof password === 'string' ? password.trim() : '';
    if (!candidate) {
      throw new Error('Admin passcode is required.');
    }
    if (this.envAdminSecret) {
      const a = crypto.createHash('sha256').update(candidate).digest();
      const b = crypto.createHash('sha256').update(this.envAdminSecret).digest();
      if (!crypto.timingSafeEqual(a, b)) {
        throw new Error('Invalid administrator passcode.');
      }
    } else if (this.db.adminCredential?.hash && this.db.adminCredential.salt) {
      const derived = crypto.scryptSync(candidate, this.db.adminCredential.salt, 64);
      const expected = Buffer.from(this.db.adminCredential.hash, 'hex');
      if (derived.length !== expected.length || !crypto.timingSafeEqual(derived, expected)) {
        throw new Error('Invalid administrator passcode.');
      }
    } else {
      throw new Error('Administrator access has not been claimed yet.');
    }
    const safeLabel = sanitizePlainText(actorLabel, 80) || 'Event Administrator';
    const issued = this.issueAdminSession('admin-verified', safeLabel);
    return { ...issued, actorLabel: safeLabel };
  }

  // ---------------------------------------------------------------------------
  // Discovery, Detail & Access Control
  // ---------------------------------------------------------------------------

  async listEvents(
    query: CountdownListQuery,
    context: {
      participantId?: string;
      ownerTokenMap?: Record<string, string>;
      isAdmin?: boolean;
      viewerTimeZone?: string;
    } = {}
  ): Promise<{
    events: CountdownEvent[];
    total: number;
    page: number;
    pageSize: number;
    joinedIds: string[];
  }> {
    await this.init();
    const nowMs = Date.now();
    const joinedIds: string[] = [];
    if (context.participantId) {
      for (const [evId, members] of Object.entries(this.db.members)) {
        if (members[context.participantId]) joinedIds.push(evId);
      }
    }

    const hydrated = this.db.events.map(ev => this.hydrateEventMetrics(ev, nowMs));
    const paged = queryCountdownEvents(hydrated, query, {
      nowMs,
      viewerTimeZone: context.viewerTimeZone,
      allowNonPublic: ev => {
        const isOwner = this.isEventOwner(ev, context.participantId, context.ownerTokenMap?.[ev.id]);
        if (ev.privacy !== 'public') {
          return query.kind === 'personal' && Boolean(isOwner || context.isAdmin);
        }
        return Boolean(context.isAdmin || isOwner);
      },
    });

    return {
      ...paged,
      joinedIds,
    };
  }

  async listPersonalAndJoined(params: {
    participantId: string;
    ownerTokens?: Record<string, string>;
  }): Promise<{
    created: CountdownEvent[];
    joined: CountdownEvent[];
  }> {
    await this.init();
    const nowMs = Date.now();
    const created: CountdownEvent[] = [];
    const joined: CountdownEvent[] = [];
    for (const ev of this.db.events) {
      const hydrated = this.hydrateEventMetrics(ev, nowMs);
      if (this.isEventOwner(ev, params.participantId, params.ownerTokens?.[ev.id])) {
        created.push(hydrated);
      }
      if (this.db.members[ev.id]?.[params.participantId]) {
        joined.push(hydrated);
      }
    }
    return { created, joined };
  }

  isEventOwner(event: CountdownEvent, participantId?: string, ownerSecret?: string): boolean {
    if (ownerSecret && this.db.ownerSecrets[event.id]) {
      const expected = Buffer.from(this.db.ownerSecrets[event.id], 'hex');
      const actual = Buffer.from(sha256(ownerSecret), 'hex');
      if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
        return true;
      }
    }
    return Boolean(participantId && event.ownerId === participantId && event.kind === 'personal');
  }

  resolveEventRecord(eventIdOrSlug: string): CountdownEvent | null {
    if (!isValidSafeCountdownId(eventIdOrSlug)) return null;
    return this.db.events.find(e => e.id === eventIdOrSlug || e.slug === eventIdOrSlug) || null;
  }

  getHydratedEventById(eventIdOrSlug: string): CountdownEvent | null {
    const raw = this.resolveEventRecord(eventIdOrSlug);
    return raw ? this.hydrateEventMetrics(raw) : null;
  }

  isPasscodeProtected(eventId: string): boolean {
    return Boolean(this.db.passcodeSecrets?.[eventId]?.hash);
  }

  getEventMemberIds(eventId: string): string[] {
    return Object.keys(this.db.members[eventId] || {});
  }

  canAccessPrivateGroup(
    eventId: string,
    groupId: string,
    context: { participantId?: string; ownerSecret?: string; isAdmin?: boolean } = {}
  ): boolean {
    const event = this.resolveEventRecord(eventId);
    if (!event) return false;
    if (context.isAdmin) return true;
    if (this.isEventOwner(event, context.participantId, context.ownerSecret)) return true;
    if (!context.participantId) return false;
    return (this.db.groupMembers?.[groupId] || []).includes(context.participantId);
  }

  getParticipantSummary(eventId: string): {
    countryBreakdown: { countryCode: string; count: number }[];
    recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[];
  } {
    const found = this.resolveEventRecord(eventId);
    if (!found) {
      return { countryBreakdown: [], recentParticipants: [] };
    }
    const memberMap = this.db.members[found.id] || {};
    const countryCounts = new Map<string, number>();
    const recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[] = [];
    for (const member of Object.values(memberMap)) {
      if (member.countryCode) {
        countryCounts.set(member.countryCode, (countryCounts.get(member.countryCode) || 0) + 1);
      }
      if (member.showDisplayName && found.participation.showParticipantList) {
        recentParticipants.push({
          displayName: member.displayName,
          countryCode: member.countryCode,
          joinedAt: member.joinedAt,
        });
      }
    }
    recentParticipants.sort((a, b) => Date.parse(b.joinedAt) - Date.parse(a.joinedAt));
    const countryBreakdown = Array.from(countryCounts.entries())
      .map(([countryCode, count]) => ({ countryCode, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
    return {
      countryBreakdown,
      recentParticipants: recentParticipants.slice(0, 16),
    };
  }

  private hasValidInvite(eventId: string, inviteToken?: string): boolean {
    if (!inviteToken) return false;
    const inv = this.db.invitations[inviteToken];
    if (!inv || inv.eventId !== eventId || inv.revoked) return false;
    if (Date.parse(inv.expiresAt) < Date.now()) return false;
    if (typeof inv.maxUses === 'number' && inv.uses >= inv.maxUses) return false;
    return true;
  }

  private hasValidPasscodeToken(eventId: string, passcodeToken?: string): boolean {
    if (!passcodeToken || !passcodeToken.trim()) return false;
    const session = this.passcodeSessions.get(passcodeToken.trim());
    if (!session || session.eventId !== eventId) return false;
    if (Date.now() > session.expiresAtMs) {
      this.passcodeSessions.delete(passcodeToken.trim());
      return false;
    }
    return true;
  }

  canAccessEvent(
    event: CountdownEvent,
    context: {
      participantId?: string;
      ownerSecret?: string;
      inviteToken?: string;
      passcodeToken?: string;
      isAdmin?: boolean;
    }
  ): boolean {
    if (context.isAdmin) return true;
    if (this.isEventOwner(event, context.participantId, context.ownerSecret)) return true;
    if (event.lifecycleStatus !== 'published') return false;
    if (event.privacy === 'public' || event.privacy === 'unlisted') return true;
    // Private event requires membership, valid invite token, or verified passcode session token
    if (context.participantId && this.db.members[event.id]?.[context.participantId]) return true;
    if (this.hasValidPasscodeToken(event.id, context.passcodeToken)) return true;
    return this.hasValidInvite(event.id, context.inviteToken);
  }

  async unlockEventWithPasscode(
    eventIdOrSlug: string,
    passcode: string,
    participantId?: string
  ): Promise<{ unlocked: true; passcodeToken: string; eventId: string; expiresInSec: number }> {
    await this.init();
    if (!isValidSafeCountdownId(eventIdOrSlug)) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const found = this.db.events.find(e => e.id === eventIdOrSlug || e.slug === eventIdOrSlug);
    if (!found) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const secret = this.db.passcodeSecrets?.[found.id];
    if (!secret?.hash || !secret?.salt) {
      const err = new Error('This private countdown uses invitation links instead of a passcode.');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }
    const candidate = typeof passcode === 'string' ? passcode.trim() : '';
    if (candidate.length < 4 || candidate.length > 64) {
      const err = new Error('Invalid passcode.');
      (err as { statusCode?: number }).statusCode = 401;
      throw err;
    }
    const derived = crypto.scryptSync(candidate, secret.salt, 64);
    const expected = Buffer.from(secret.hash, 'hex');
    if (derived.length !== expected.length || !crypto.timingSafeEqual(derived, expected)) {
      const err = new Error('Incorrect passcode. Please check with the host and try again.');
      (err as { statusCode?: number }).statusCode = 401;
      throw err;
    }
    const raw = crypto.randomBytes(24).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(`passcode:${found.id}:${raw}`)
      .digest('base64url');
    const passcodeToken = `${raw}.${sig}`;
    const expiresInSec = 6 * 3600;
    this.passcodeSessions.set(passcodeToken, {
      eventId: found.id,
      participantId: participantId || 'guest',
      expiresAtMs: Date.now() + expiresInSec * 1000,
    });
    return { unlocked: true, passcodeToken, eventId: found.id, expiresInSec };
  }

  async getEventDetail(
    eventId: string,
    context: {
      participantId?: string;
      ownerSecret?: string;
      inviteToken?: string;
      passcodeToken?: string;
      isAdmin?: boolean;
    } = {}
  ): Promise<{
    event: CountdownEvent;
    joined: boolean;
    myMembership: CountdownMemberRecord | null;
    isOwner: boolean;
    countryBreakdown: { countryCode: string; count: number }[];
    recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[];
    stageReactions: Record<string, number>;
  } | null> {
    await this.init();
    if (!isValidSafeCountdownId(eventId)) return null;
    const found = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!found) return null;
    if (!this.canAccessEvent(found, context)) {
      const hasPasscode = Boolean(this.db.passcodeSecrets?.[found.id]?.hash);
      const err = new Error(
        hasPasscode
          ? 'This private countdown is passcode-protected. Enter the host passcode or use an invitation link.'
          : 'This countdown is private. Ask the host for an invitation link.'
      ) as Error & { statusCode?: number; passcodeProtected?: boolean; eventId?: string };
      err.statusCode = 403;
      err.passcodeProtected = hasPasscode;
      err.eventId = found.id;
      throw err;
    }

    const hydrated = this.hydrateEventMetrics(found);
    const memberMap = this.db.members[found.id] || {};
    const myMembership = context.participantId ? memberMap[context.participantId] || null : null;
    const isOwner = this.isEventOwner(found, context.participantId, context.ownerSecret);

    const countryCounts = new Map<string, number>();
    const recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[] = [];
    for (const member of Object.values(memberMap)) {
      if (member.countryCode) {
        countryCounts.set(member.countryCode, (countryCounts.get(member.countryCode) || 0) + 1);
      }
      if (member.showDisplayName && found.participation.showParticipantList) {
        recentParticipants.push({
          displayName: member.displayName,
          countryCode: member.countryCode,
          joinedAt: member.joinedAt,
        });
      }
    }
    recentParticipants.sort((a, b) => Date.parse(b.joinedAt) - Date.parse(a.joinedAt));

    const countryBreakdown = Array.from(countryCounts.entries())
      .map(([countryCode, count]) => ({ countryCode, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);

    return {
      event: hydrated,
      joined: Boolean(myMembership),
      myMembership,
      isOwner,
      countryBreakdown,
      recentParticipants: recentParticipants.slice(0, 16),
      stageReactions: { ...(this.db.stageReactions?.[found.id] || {}) },
    };
  }

  // ---------------------------------------------------------------------------
  // Create, Update, Archive, Delete (Server-Enforced Ownership & RBAC)
  // ---------------------------------------------------------------------------

  async createEvent(
    payload: Record<string, unknown>,
    context: {
      participantId: string;
      ownerDisplayName?: string;
      isAdmin?: boolean;
      actorLabel?: string;
    }
  ): Promise<{ event: CountdownEvent; ownerSecret: string }> {
    await this.init();
    const kind = payload.kind === 'general' ? 'general' : 'personal';
    if (kind === 'general' && !context.isAdmin) {
      const err = new Error('Only authorised event administrators can create general public countdowns.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const title = sanitizePlainText(payload.title, 120);
    if (title.length < 2) {
      throw new Error('Event title must be at least 2 characters.');
    }
    const subtitle = sanitizePlainText(payload.subtitle, 180);
    const description = sanitizePlainText(payload.description, 2000);
    const personalMessage = sanitizePlainText(payload.personalMessage, 1500);
    const locationLabel = sanitizePlainText(payload.locationLabel, 100) || 'Your local time';

    const categoryRaw = String(payload.category || (kind === 'personal' ? 'personal' : 'worldwide')) as CountdownCategory;
    const category: CountdownCategory = VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'personal';

    const timingModeRaw = String(payload.timingMode || 'fixed-global');
    const timingMode = (VALID_TIMING_MODES.has(timingModeRaw)
      ? timingModeRaw
      : 'fixed-global') as CountdownEvent['timingMode'];

    const timeZone = typeof payload.timeZone === 'string' && isValidIanaTimeZone(payload.timeZone)
      ? payload.timeZone
      : 'UTC';

    const targetUtc = typeof payload.targetUtc === 'string' ? payload.targetUtc : '';
    const parsedTarget = Date.parse(targetUtc);
    if (!Number.isFinite(parsedTarget)) {
      throw new Error('Please choose a valid event date and time.');
    }

    let endUtc: string | undefined;
    if (typeof payload.endUtc === 'string' && payload.endUtc.trim()) {
      const parsedEnd = Date.parse(payload.endUtc);
      if (!Number.isFinite(parsedEnd) || parsedEnd < parsedTarget) {
        throw new Error('End date must be on or after the event start date.');
      }
      endUtc = new Date(parsedEnd).toISOString();
    }

    const privacyRaw = String(payload.privacy || (kind === 'personal' ? 'private' : 'public')) as CountdownPrivacy;
    const privacy: CountdownPrivacy = VALID_PRIVACY.has(privacyRaw) ? privacyRaw : 'private';
    const lifecycleStatus =
      payload.lifecycleStatus === 'draft' ? 'draft' : 'published';

    const visualInput = (payload.visual && typeof payload.visual === 'object'
      ? payload.visual
      : {}) as Record<string, unknown>;
    const themeIdRaw = String(visualInput.themeId || 'personal-evergreen');
    const themeId = (VALID_THEMES.has(themeIdRaw)
      ? themeIdRaw
      : 'personal-evergreen') as CountdownEvent['visual']['themeId'];

    const coverImageUrl = typeof visualInput.coverImageUrl === 'string' ? visualInput.coverImageUrl.trim() : '';
    if (coverImageUrl && !isSafeServerMediaUrl(coverImageUrl)) {
      throw new Error('Cover image must be a valid HTTPS URL or uploaded image under 2 MB.');
    }
    const backgroundVideoUrl =
      typeof visualInput.backgroundVideoUrl === 'string' ? visualInput.backgroundVideoUrl.trim() : '';
    if (backgroundVideoUrl && !isSafeServerMediaUrl(backgroundVideoUrl)) {
      throw new Error('Background video URL must be a safe HTTPS URL.');
    }

    const afterglowInput = (payload.afterglow && typeof payload.afterglow === 'object'
      ? payload.afterglow
      : {}) as Record<string, unknown>;
    const participationInput = (payload.participation && typeof payload.participation === 'object'
      ? payload.participation
      : {}) as Record<string, unknown>;
    const audioInput = (payload.audio && typeof payload.audio === 'object'
      ? payload.audio
      : {}) as Record<string, unknown>;

    const wallClockInput = sanitizeWallClock(payload.wallClock);
    let normalizedTargetMs = parsedTarget;
    if (
      wallClockInput?.year &&
      (timingMode === 'selected-location' || timingMode === 'multi-day')
    ) {
      const resolvedMs = resolveWallClockToUtcMs(
        wallClockInput.year,
        wallClockInput.month,
        wallClockInput.day,
        wallClockInput.hour ?? 0,
        wallClockInput.minute ?? 0,
        wallClockInput.second ?? 0,
        timeZone
      );
      if (Number.isFinite(resolvedMs)) {
        normalizedTargetMs = resolvedMs;
      }
    }

    const regions = Array.isArray(payload.regions)
      ? payload.regions
          .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
          .map(r => r.trim().toUpperCase().slice(0, 12))
          .slice(0, 12)
      : ['GLOBAL'];

    const nowIso = new Date().toISOString();
    const id = `${kind === 'general' ? 'gen' : 'per'}-${crypto.randomBytes(5).toString('hex')}`;
    const ownerSecret = crypto.randomBytes(24).toString('base64url');

    const event: CountdownEvent = {
      id,
      slug: `${makeSlug(title)}-${id.slice(-4)}`,
      kind,
      title,
      subtitle,
      description,
      category,
      regions: regions.length ? regions : ['GLOBAL'],
      countryCode: typeof payload.countryCode === 'string' ? payload.countryCode.slice(0, 8).toUpperCase() : undefined,
      locationLabel,
      timingMode,
      targetUtc: new Date(normalizedTargetMs).toISOString(),
      endUtc,
      wallClock: wallClockInput,
      timeZone,
      allowTimezoneSwitch: Boolean(payload.allowTimezoneSwitch),
      recurrence: payload.recurrence === 'annual' ? 'annual' : 'none',
      privacy,
      lifecycleStatus,
      featured: kind === 'general' && Boolean(payload.featured),
      featuredOrder: typeof payload.featuredOrder === 'number' ? payload.featuredOrder : undefined,
      ownerId: context.participantId,
      ownerDisplayName:
        sanitizePlainText(payload.ownerDisplayName || context.ownerDisplayName, 80) || 'A Year of Us Host',
      personalMessage: personalMessage || undefined,
      wishPrompt: sanitizePlainText(payload.wishPrompt, 140) || undefined,
      preferredPresetId:
        typeof payload.preferredPresetId === 'string' && payload.preferredPresetId.trim()
          ? sanitizePlainText(payload.preferredPresetId, 64)
          : undefined,
      preferredAnimationId:
        typeof payload.preferredAnimationId === 'string' && VALID_ANIMATION_IDS.has(payload.preferredAnimationId)
          ? payload.preferredAnimationId
          : undefined,
      story:
        payload.story && typeof payload.story === 'object'
          ? this.sanitizeStoryInput(payload.story as Record<string, unknown>, nowIso, context.actorLabel || 'Creator')
          : undefined,
      visual: {
        themeId,
        artworkPreset:
          typeof visualInput.artworkPreset === 'string'
            ? (visualInput.artworkPreset as CountdownEvent['visual']['artworkPreset'])
            : undefined,
        coverImageUrl: coverImageUrl || undefined,
        backgroundVideoUrl: backgroundVideoUrl || undefined,
        accentColor: typeof visualInput.accentColor === 'string' ? visualInput.accentColor.slice(0, 24) : undefined,
        typography:
          visualInput.typography === 'modern-sans' || visualInput.typography === 'monumental'
            ? visualInput.typography
            : 'editorial-serif',
        countdownStyle:
          visualInput.countdownStyle === 'cinematic-split' || visualInput.countdownStyle === 'minimal-line'
            ? visualInput.countdownStyle
            : 'classic-grid',
        particleStyle:
          typeof visualInput.particleStyle === 'string'
            ? (visualInput.particleStyle as CountdownEvent['visual']['particleStyle'])
            : 'gold-motes',
        enableParallax: visualInput.enableParallax !== false,
      },
      audio: {
        ambientTrackId:
          typeof audioInput.ambientTrackId === 'string' ? audioInput.ambientTrackId.slice(0, 80) : undefined,
        finalCountdownTrackId:
          typeof audioInput.finalCountdownTrackId === 'string'
            ? audioInput.finalCountdownTrackId.slice(0, 80)
            : undefined,
        celebrationTrackId:
          typeof audioInput.celebrationTrackId === 'string'
            ? audioInput.celebrationTrackId.slice(0, 80)
            : undefined,
        arrivalSfxId:
          typeof audioInput.arrivalSfxId === 'string' ? audioInput.arrivalSfxId.slice(0, 80) : 'sfx-birthday-chime',
        defaultVolume: Math.max(0.1, Math.min(1, Number(audioInput.defaultVolume || 0.48))),
        silentByDefault: audioInput.silentByDefault !== false,
      },
      participation: {
        allowJoin: participationInput.allowJoin !== false,
        allowWishes: participationInput.allowWishes !== false,
        wishModerationMode:
          participationInput.wishModerationMode === 'pre-moderated' ? 'pre-moderated' : 'auto-filter',
        allowReactions: participationInput.allowReactions !== false,
        allowCountryRepresentation: participationInput.allowCountryRepresentation !== false,
        showParticipantList: participationInput.showParticipantList !== false,
      },
      afterglow: {
        durationHours: Math.max(1, Math.min(720, Number(afterglowInput.durationHours || 48))),
        greetingHeadline: sanitizePlainText(afterglowInput.greetingHeadline, 120) || `Celebrating ${title}!`,
        celebrationMessage:
          sanitizePlainText(afterglowInput.celebrationMessage, 600) ||
          personalMessage ||
          'The moment we counted down to has finally arrived.',
        thankYouMessage:
          sanitizePlainText(afterglowInput.thankYouMessage, 600) ||
          'Thank you for sharing this moment together.',
        allowMemoryPreservation: afterglowInput.allowMemoryPreservation !== false,
        showNextCelebrations: afterglowInput.showNextCelebrations !== false,
      },
      milestones: Array.isArray(payload.milestones)
        ? (payload.milestones.filter((m): m is CountdownEvent['milestones'][number] => typeof m === 'string').slice(0, 13))
        : [...DEFAULT_MILESTONES],
      milestoneMessages: Array.isArray(payload.milestoneMessages)
        ? payload.milestoneMessages.slice(0, 13).map((m: Record<string, unknown>) => ({
            milestone: String(m.milestone || '1d') as CountdownEvent['milestones'][number],
            headline: sanitizePlainText(m.headline, 120),
            body: sanitizePlainText(m.body, 320),
          }))
        : [],
      encouragementCategory:
        typeof payload.encouragementCategory === 'string'
          ? (payload.encouragementCategory as CountdownEvent['encouragementCategory'])
          : 'celebration',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Optional private event passcode: hashed immediately with scrypt + random salt; never returned or stored in plaintext
    if (typeof payload.passcode === 'string' && payload.passcode.trim().length > 0) {
      const cleanPasscode = payload.passcode.trim();
      if (cleanPasscode.length < 4 || cleanPasscode.length > 64) {
        throw new Error('Event passcode must be between 4 and 64 characters.');
      }
      if (!this.db.passcodeSecrets) this.db.passcodeSecrets = {};
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(cleanPasscode, salt, 64).toString('hex');
      this.db.passcodeSecrets[id] = { salt, hash };
      event.passcodeProtected = true;
    }

    this.db.events.unshift(event);
    this.db.ownerSecrets[id] = sha256(ownerSecret);

    // Creator automatically joins their own personal countdown once (idempotent)
    if (kind === 'personal') {
      const arrival = computeParticipantArrivalUtcMs(event, timeZone, Date.now());
      this.db.members[id] = {
        [context.participantId]: {
          eventId: id,
          participantId: context.participantId,
          displayName: event.ownerDisplayName,
          showDisplayName: true,
          timeZone: arrival.effectiveTimeZone,
          arrivalUtc: arrival.arrivalUtc,
          occurrenceKey: arrival.occurrenceKey,
          notificationsEnabled: true,
          joinedAt: nowIso,
          updatedAt: nowIso,
        },
      };
    }

    if (context.isAdmin) {
      this.appendAudit({
        actorId: context.participantId,
        actorLabel: context.actorLabel || 'Administrator',
        action: 'event.create',
        targetType: 'event',
        targetId: id,
        summary: `Created ${kind} countdown “${title}”.`,
      });
    }

    await this.persist();
    return { event: this.hydrateEventMetrics(event), ownerSecret };
  }

  async updateEvent(
    eventId: string,
    patch: Record<string, unknown>,
    context: {
      participantId?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
      actorLabel?: string;
    }
  ): Promise<CountdownEvent> {
    await this.init();
    const idx = this.db.events.findIndex(e => e.id === eventId);
    if (idx === -1) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const existing = this.db.events[idx];
    const isOwner = this.isEventOwner(existing, context.participantId, context.ownerSecret);
    if (!isOwner && !context.isAdmin) {
      const err = new Error('You do not have permission to edit this countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    if (existing.kind === 'general' && !context.isAdmin) {
      const err = new Error('Only authorised administrators can modify general celebrations.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    // Never allow client patches to forge metrics or ownerId!
    const next: CountdownEvent = { ...existing };
    if (typeof patch.title === 'string') {
      const t = sanitizePlainText(patch.title, 120);
      if (t.length < 2) throw new Error('Event title must be at least 2 characters.');
      next.title = t;
    }
    if (typeof patch.subtitle === 'string') next.subtitle = sanitizePlainText(patch.subtitle, 180);
    if (typeof patch.description === 'string') next.description = sanitizePlainText(patch.description, 2000);
    if (typeof patch.personalMessage === 'string') next.personalMessage = sanitizePlainText(patch.personalMessage, 1500);
    if (typeof patch.locationLabel === 'string') next.locationLabel = sanitizePlainText(patch.locationLabel, 100);
    if (typeof patch.category === 'string' && VALID_CATEGORIES.has(patch.category as CountdownCategory)) {
      next.category = patch.category as CountdownCategory;
    }
    if (typeof patch.privacy === 'string' && VALID_PRIVACY.has(patch.privacy as CountdownPrivacy)) {
      next.privacy = patch.privacy as CountdownPrivacy;
    }
    if (
      patch.lifecycleStatus === 'draft' ||
      patch.lifecycleStatus === 'published' ||
      patch.lifecycleStatus === 'archived'
    ) {
      next.lifecycleStatus = patch.lifecycleStatus;
    }
    if (typeof patch.timeZone === 'string' && isValidIanaTimeZone(patch.timeZone)) {
      next.timeZone = patch.timeZone;
    }
    if (typeof patch.timingMode === 'string' && VALID_TIMING_MODES.has(patch.timingMode)) {
      next.timingMode = patch.timingMode as CountdownEvent['timingMode'];
    }
    if (patch.recurrence === 'annual' || patch.recurrence === 'none') {
      next.recurrence = patch.recurrence;
    }
    if (typeof patch.allowTimezoneSwitch === 'boolean') {
      next.allowTimezoneSwitch = patch.allowTimezoneSwitch;
    }
    if (Array.isArray(patch.regions)) {
      const cleanedRegions = patch.regions
        .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        .map(r => r.trim().toUpperCase().slice(0, 12))
        .slice(0, 12);
      if (cleanedRegions.length > 0) {
        next.regions = cleanedRegions;
      }
    }
    if (typeof patch.countryCode === 'string') {
      const cleanedCountry = patch.countryCode.trim().slice(0, 8).toUpperCase();
      next.countryCode = cleanedCountry || undefined;
    }
    if ('wallClock' in patch) {
      if (patch.wallClock === null) {
        next.wallClock = undefined;
      } else {
        const sanitizedWc = sanitizeWallClock(patch.wallClock);
        if (sanitizedWc) {
          next.wallClock = sanitizedWc;
        }
      }
    }
    if (typeof patch.targetUtc === 'string') {
      const ts = Date.parse(patch.targetUtc);
      if (!Number.isFinite(ts)) throw new Error('Invalid target date.');
      next.targetUtc = new Date(ts).toISOString();
    } else if (
      next.wallClock?.year &&
      ('wallClock' in patch || 'timeZone' in patch || 'timingMode' in patch) &&
      (next.timingMode === 'selected-location' || next.timingMode === 'multi-day')
    ) {
      const alignedMs = resolveWallClockToUtcMs(
        next.wallClock.year,
        next.wallClock.month,
        next.wallClock.day,
        next.wallClock.hour ?? 0,
        next.wallClock.minute ?? 0,
        next.wallClock.second ?? 0,
        next.timeZone
      );
      if (Number.isFinite(alignedMs)) {
        next.targetUtc = new Date(alignedMs).toISOString();
      }
    }
    if (typeof patch.endUtc === 'string') {
      if (!patch.endUtc.trim()) {
        next.endUtc = undefined;
      } else {
        const endTs = Date.parse(patch.endUtc);
        if (!Number.isFinite(endTs) || endTs < Date.parse(next.targetUtc)) {
          throw new Error('End date must be on or after the event start date.');
        }
        next.endUtc = new Date(endTs).toISOString();
      }
    } else if (patch.endUtc === null) {
      next.endUtc = undefined;
    }
    if (patch.visual && typeof patch.visual === 'object') {
      const v = patch.visual as Record<string, unknown>;
      if (typeof v.coverImageUrl === 'string' && v.coverImageUrl && !isSafeServerMediaUrl(v.coverImageUrl)) {
        throw new Error('Invalid cover image URL.');
      }
      next.visual = {
        ...next.visual,
        ...(typeof v.themeId === 'string' && VALID_THEMES.has(v.themeId)
          ? { themeId: v.themeId as CountdownEvent['visual']['themeId'] }
          : {}),
        ...(typeof v.artworkPreset === 'string'
          ? { artworkPreset: v.artworkPreset as CountdownEvent['visual']['artworkPreset'] }
          : {}),
        ...(typeof v.coverImageUrl === 'string' ? { coverImageUrl: v.coverImageUrl || undefined } : {}),
        ...(typeof v.particleStyle === 'string'
          ? { particleStyle: v.particleStyle as CountdownEvent['visual']['particleStyle'] }
          : {}),
      };
    }
    if (patch.afterglow && typeof patch.afterglow === 'object') {
      const ag = patch.afterglow as Record<string, unknown>;
      next.afterglow = {
        ...next.afterglow,
        ...(typeof ag.durationHours === 'number'
          ? { durationHours: Math.max(1, Math.min(720, ag.durationHours)) }
          : {}),
        ...(typeof ag.greetingHeadline === 'string'
          ? { greetingHeadline: sanitizePlainText(ag.greetingHeadline, 120) }
          : {}),
        ...(typeof ag.celebrationMessage === 'string'
          ? { celebrationMessage: sanitizePlainText(ag.celebrationMessage, 600) }
          : {}),
        ...(typeof ag.thankYouMessage === 'string'
          ? { thankYouMessage: sanitizePlainText(ag.thankYouMessage, 600) }
          : {}),
      };
    }
    if (patch.audio && typeof patch.audio === 'object') {
      const a = patch.audio as Record<string, unknown>;
      next.audio = {
        ...next.audio,
        ...(typeof a.ambientTrackId === 'string' ? { ambientTrackId: a.ambientTrackId.slice(0, 80) || undefined } : {}),
        ...(typeof a.finalCountdownTrackId === 'string'
          ? { finalCountdownTrackId: a.finalCountdownTrackId.slice(0, 80) || undefined }
          : {}),
        ...(typeof a.celebrationTrackId === 'string'
          ? { celebrationTrackId: a.celebrationTrackId.slice(0, 80) || undefined }
          : {}),
        ...(typeof a.arrivalSfxId === 'string' ? { arrivalSfxId: a.arrivalSfxId.slice(0, 80) || undefined } : {}),
        ...(typeof a.defaultVolume === 'number'
          ? { defaultVolume: Math.max(0.1, Math.min(1, a.defaultVolume)) }
          : {}),
        ...(typeof a.silentByDefault === 'boolean' ? { silentByDefault: a.silentByDefault } : {}),
      };
    }
    if (typeof patch.wishPrompt === 'string') {
      next.wishPrompt = sanitizePlainText(patch.wishPrompt, 140) || undefined;
    }
    if (typeof patch.preferredPresetId === 'string') {
      next.preferredPresetId = sanitizePlainText(patch.preferredPresetId, 64) || undefined;
    }
    if (typeof patch.preferredAnimationId === 'string') {
      next.preferredAnimationId = VALID_ANIMATION_IDS.has(patch.preferredAnimationId)
        ? patch.preferredAnimationId
        : undefined;
    }
    if (patch.clearPasscode === true && this.db.passcodeSecrets?.[eventId]) {
      delete this.db.passcodeSecrets[eventId];
      next.passcodeProtected = false;
    } else if (typeof patch.passcode === 'string' && patch.passcode.trim().length > 0) {
      const cleanPasscode = patch.passcode.trim();
      if (cleanPasscode.length < 4 || cleanPasscode.length > 64) {
        throw new Error('Event passcode must be between 4 and 64 characters.');
      }
      if (!this.db.passcodeSecrets) this.db.passcodeSecrets = {};
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(cleanPasscode, salt, 64).toString('hex');
      this.db.passcodeSecrets[eventId] = { salt, hash };
      next.passcodeProtected = true;
    }
    if (context.isAdmin && typeof patch.featured === 'boolean') {
      next.featured = patch.featured;
    }

    next.updatedAt = new Date().toISOString();
    this.db.events[idx] = next;

    // Recalculate active participant arrival instants if event schedule or timezone rules changed
    if (
      next.targetUtc !== existing.targetUtc ||
      next.timeZone !== existing.timeZone ||
      next.timingMode !== existing.timingMode ||
      next.recurrence !== existing.recurrence ||
      JSON.stringify(next.wallClock) !== JSON.stringify(existing.wallClock)
    ) {
      const memberMap = this.db.members[eventId];
      if (memberMap) {
        const calcNow = Date.now();
        for (const rec of Object.values(memberMap)) {
          const arrival = computeParticipantArrivalUtcMs(next, rec.timeZone, calcNow);
          rec.timeZone = arrival.effectiveTimeZone;
          rec.arrivalUtc = arrival.arrivalUtc;
          rec.occurrenceKey = arrival.occurrenceKey;
          rec.updatedAt = next.updatedAt;
        }
      }
    }

    if (context.isAdmin) {
      this.appendAudit({
        actorId: context.participantId || 'admin',
        actorLabel: context.actorLabel || 'Administrator',
        action: 'event.update',
        targetType: 'event',
        targetId: eventId,
        summary: `Updated “${next.title}” (status: ${next.lifecycleStatus}, featured: ${next.featured}).`,
      });
    }

    await this.persist();
    return this.hydrateEventMetrics(next);
  }

  async deleteEvent(
    eventId: string,
    context: { participantId?: string; ownerSecret?: string; isAdmin?: boolean; actorLabel?: string }
  ): Promise<void> {
    await this.init();
    const idx = this.db.events.findIndex(e => e.id === eventId);
    if (idx === -1) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const target = this.db.events[idx];
    const isOwner = this.isEventOwner(target, context.participantId, context.ownerSecret);
    if (!isOwner && !context.isAdmin) {
      const err = new Error('You do not have permission to delete this countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    if (target.kind === 'general' && !context.isAdmin) {
      const err = new Error('Only administrators can delete general events.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    this.db.events.splice(idx, 1);
    delete this.db.members[eventId];
    delete this.db.wishes[eventId];
    delete this.db.ownerSecrets[eventId];
    if (this.db.passcodeSecrets) delete this.db.passcodeSecrets[eventId];
    if (this.db.groups) {
      for (const g of this.db.groups[eventId] || []) {
        if (this.db.groupMembers) delete this.db.groupMembers[g.id];
      }
      delete this.db.groups[eventId];
    }
    if (this.db.stageReactions) delete this.db.stageReactions[eventId];
    if (context.isAdmin) {
      this.appendAudit({
        actorId: context.participantId || 'admin',
        actorLabel: context.actorLabel || 'Administrator',
        action: 'event.delete',
        targetType: 'event',
        targetId: eventId,
        summary: `Deleted countdown “${target.title}”.`,
      });
    }
    await this.persist();
  }

  // ---------------------------------------------------------------------------
  // Idempotent Participation & Live Viewer Presence
  // ---------------------------------------------------------------------------

  async joinEvent(
    eventId: string,
    params: {
      participantId: string;
      displayName?: string;
      showDisplayName?: boolean;
      countryCode?: string;
      timeZone?: string;
      isAuthenticated?: boolean;
      authUid?: string;
      notificationsEnabled?: boolean;
      notificationPrefs?: Partial<CountdownParticipantPreferences>;
      inviteToken?: string;
      passcodeToken?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
    }
  ): Promise<{ event: CountdownEvent; membership: CountdownMemberRecord; alreadyJoined: boolean }> {
    await this.init();
    if (!isValidSafeCountdownId(params.participantId)) {
      throw new Error('Invalid participant identifier.');
    }
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    eventId = event.id;
    if (!event.participation.allowJoin) {
      const err = new Error('Joining is disabled for this countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    if (!this.canAccessEvent(event, params)) {
      const err = new Error('Invitation required to join this private countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    if (!this.db.members[eventId]) this.db.members[eventId] = {};
    const existing = this.db.members[eventId][params.participantId];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const safeName = sanitizePlainText(params.displayName, 60) || existing?.displayName || 'Community Member';
    const safeCountry =
      typeof params.countryCode === 'string' && /^[A-Z]{2}$/.test(params.countryCode.trim().toUpperCase())
        ? params.countryCode.trim().toUpperCase()
        : undefined;
    const savedGlobalPrefs = this.db.participantPrefs?.[params.participantId];
    const rawTz = params.timeZone || params.notificationPrefs?.timeZone || existing?.timeZone || savedGlobalPrefs?.timeZone || event.timeZone || 'UTC';
    const safeTz = isValidIanaTimeZone(rawTz) ? rawTz : 'UTC';
    const arrival = computeParticipantArrivalUtcMs(event, safeTz, nowMs);

    const buildPrefs = (prev?: CountdownParticipantPreferences): CountdownParticipantPreferences => {
      const incoming = params.notificationPrefs;
      const base = prev || savedGlobalPrefs;
      const enabled = incoming?.enabled ?? params.notificationsEnabled ?? base?.enabled ?? true;
      return {
        enabled,
        channels: {
          inApp: incoming?.channels?.inApp ?? base?.channels?.inApp ?? true,
          webPush: incoming?.channels?.webPush ?? base?.channels?.webPush ?? true,
        },
        milestones: {
          confirmation: incoming?.milestones?.confirmation ?? base?.milestones?.confirmation ?? true,
          '1d': incoming?.milestones?.['1d'] ?? base?.milestones?.['1d'] ?? true,
          '1h': incoming?.milestones?.['1h'] ?? base?.milestones?.['1h'] ?? true,
          '10m': incoming?.milestones?.['10m'] ?? base?.milestones?.['10m'] ?? true,
          '1m': incoming?.milestones?.['1m'] ?? base?.milestones?.['1m'] ?? true,
          arrival: incoming?.milestones?.arrival ?? base?.milestones?.arrival ?? true,
        },
        quietHoursEnabled: incoming?.quietHoursEnabled ?? base?.quietHoursEnabled ?? false,
        quietHoursStart: Math.max(0, Math.min(23, Number(incoming?.quietHoursStart ?? base?.quietHoursStart ?? 22))),
        quietHoursEnd: Math.max(0, Math.min(23, Number(incoming?.quietHoursEnd ?? base?.quietHoursEnd ?? 7))),
        timeZone: safeTz,
        updatedAt: nowIso,
      };
    };

    if (existing) {
      const nextPrefs = buildPrefs(existing.notificationPrefs);
      const updated: CountdownMemberRecord = {
        ...existing,
        displayName: safeName,
        showDisplayName: params.showDisplayName ?? existing.showDisplayName,
        countryCode: safeCountry ?? existing.countryCode,
        timeZone: safeTz,
        arrivalUtc: arrival.arrivalUtc,
        occurrenceKey: arrival.occurrenceKey,
        status: existing.celebrationDeliveredAt ? 'celebrated' : 'active',
        isAuthenticated: params.isAuthenticated ?? existing.isAuthenticated,
        authUid: params.authUid ? sanitizePlainText(params.authUid, 128) : existing.authUid,
        notificationsEnabled: nextPrefs.enabled,
        notificationPrefs: nextPrefs,
        updatedAt: nowIso,
      };
      this.db.members[eventId][params.participantId] = updated;
      if (!this.db.participantPrefs) this.db.participantPrefs = {};
      this.db.participantPrefs[params.participantId] = nextPrefs;
      await this.persist();
      return { event: this.hydrateEventMetrics(event), membership: updated, alreadyJoined: true };
    }

    // Consume invite use if joining via invite token
    if (params.inviteToken && this.hasValidInvite(eventId, params.inviteToken)) {
      this.db.invitations[params.inviteToken].uses += 1;
    }

    const nextPrefs = buildPrefs();
    const membership: CountdownMemberRecord = {
      eventId,
      participantId: params.participantId,
      displayName: safeName,
      showDisplayName: params.showDisplayName !== false,
      countryCode: safeCountry,
      timeZone: safeTz,
      arrivalUtc: arrival.arrivalUtc,
      occurrenceKey: arrival.occurrenceKey,
      status: 'active',
      isAuthenticated: Boolean(params.isAuthenticated || params.authUid),
      authUid: params.authUid ? sanitizePlainText(params.authUid, 128) : undefined,
      notificationsEnabled: nextPrefs.enabled,
      notificationPrefs: nextPrefs,
      joinedAt: nowIso,
      updatedAt: nowIso,
    };
    this.db.members[eventId][params.participantId] = membership;
    if (!this.db.participantPrefs) this.db.participantPrefs = {};
    this.db.participantPrefs[params.participantId] = nextPrefs;
    await this.persist();
    return { event: this.hydrateEventMetrics(event), membership, alreadyJoined: false };
  }

  async leaveEvent(
    eventId: string,
    participantId: string
  ): Promise<{ event: CountdownEvent; removed: boolean }> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const members = this.db.members[eventId];
    const removed = Boolean(members && members[participantId]);
    if (removed && members) {
      delete members[participantId];
      await this.persist();
    }
    return { event: this.hydrateEventMetrics(event), removed };
  }

  recordHeartbeat(eventId: string, viewerId: string): number {
    if (!isValidSafeCountdownId(eventId) || !isValidSafeCountdownId(viewerId)) return 0;
    const canonicalId = this.resolveEventRecord(eventId)?.id || eventId;
    let map = this.livePresence.get(canonicalId);
    if (!map) {
      map = new Map();
      this.livePresence.set(canonicalId, map);
    }
    map.set(viewerId, Date.now());
    return this.countLiveViewers(canonicalId);
  }

  removeLiveViewer(
    eventIdOrSlug: string,
    viewerId: string
  ): { eventId: string; liveViewers: number; removed: boolean } | null {
    if (!isValidSafeCountdownId(eventIdOrSlug) || !isValidSafeCountdownId(viewerId)) return null;
    const canonicalId = this.resolveEventRecord(eventIdOrSlug)?.id || eventIdOrSlug;
    const map = this.livePresence.get(canonicalId);
    if (!map) return { eventId: canonicalId, liveViewers: 0, removed: false };
    const removed = map.delete(viewerId);
    const liveViewers = this.countLiveViewers(canonicalId);
    return { eventId: canonicalId, liveViewers, removed };
  }

  sweepExpiredLivePresence(nowMs = Date.now()): { eventId: string; liveViewers: number }[] {
    const changed: { eventId: string; liveViewers: number }[] = [];
    for (const [eventId, map] of this.livePresence.entries()) {
      const before = map.size;
      const after = this.countLiveViewers(eventId, nowMs);
      if (after !== before) {
        changed.push({ eventId, liveViewers: after });
      }
    }
    return changed;
  }

  // ---------------------------------------------------------------------------
  // Wish Wall (Sanitization, Moderation, Reactions, Reporting & Pagination)
  // ---------------------------------------------------------------------------

  async listWishes(
    eventId: string,
    options: {
      page?: number;
      pageSize?: number;
      participantId?: string;
      includePending?: boolean;
      groupId?: string;
      ownerSecret?: string;
      inviteToken?: string;
      passcodeToken?: string;
      isAdmin?: boolean;
    } = {}
  ): Promise<{ wishes: CountdownWish[]; total: number; page: number; pageSize: number }> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      return { wishes: [], total: 0, page: 1, pageSize: 12 };
    }
    eventId = event.id;
    if (!this.canAccessEvent(event, options)) {
      const err = new Error('You do not have permission to view wishes on this private countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const isOwner = this.isEventOwner(event, options.participantId, options.ownerSecret);
    const requestedGroupId = typeof options.groupId === 'string' && options.groupId.trim() ? options.groupId.trim() : '';
    if (requestedGroupId) {
      const group = (this.db.groups?.[eventId] || []).find(g => g.id === requestedGroupId);
      if (!group) {
        const err = new Error('Private group not found.');
        (err as { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const members = this.db.groupMembers?.[requestedGroupId] || [];
      const isMember = Boolean(options.participantId && members.includes(options.participantId));
      if (!isMember && !isOwner && !options.isAdmin) {
        const err = new Error('Only members of this private group can read its wishes.');
        (err as { statusCode?: number }).statusCode = 403;
        throw err;
      }
    }

    const all = this.db.wishes[eventId] || [];
    const scoped = requestedGroupId
      ? all.filter(w => w.groupScope === 'group' && w.groupId === requestedGroupId)
      : all.filter(w => w.groupScope !== 'group');

    const visible = scoped.filter(w =>
      options.includePending
        ? w.moderationStatus !== 'removed'
        : w.moderationStatus === 'approved' ||
          (options.participantId && w.authorId === options.participantId && w.moderationStatus === 'pending')
    );
    const page = Math.max(1, Math.floor(options.page || 1));
    const pageSize = Math.max(1, Math.min(40, Math.floor(options.pageSize || 12)));
    const start = (page - 1) * pageSize;
    const slice = visible.slice(start, start + pageSize).map(w => ({
      ...w,
      reactedByMe: options.participantId
        ? this.db.wishReactions[w.id]?.[options.participantId] || []
        : [],
    }));
    return { wishes: slice, total: visible.length, page, pageSize };
  }

  async addWish(
    eventId: string,
    params: {
      participantId: string;
      authorName?: string;
      countryCode?: string;
      message: string;
      groupId?: string;
      inviteToken?: string;
      passcodeToken?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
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
  ): Promise<CountdownWish> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    eventId = event.id;
    if (!event.participation.allowWishes) {
      const err = new Error('The wish wall is closed for this event.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    if (!this.canAccessEvent(event, params)) {
      const err = new Error('Invitation or passcode required to post a wish on this private countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const requestedGroupId = typeof params.groupId === 'string' && params.groupId.trim() ? params.groupId.trim() : '';
    if (requestedGroupId) {
      const group = (this.db.groups?.[eventId] || []).find(g => g.id === requestedGroupId);
      if (!group) {
        const err = new Error('Private group not found.');
        (err as { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const members = this.db.groupMembers?.[requestedGroupId] || [];
      const isOwner = this.isEventOwner(event, params.participantId, params.ownerSecret);
      if (!members.includes(params.participantId) && !isOwner && !params.isAdmin) {
        const err = new Error('Join this private group first before posting a group wish.');
        (err as { statusCode?: number }).statusCode = 403;
        throw err;
      }
    }

    const raw = typeof params.message === 'string' ? params.message.trim() : '';
    if (BLOCKED_WISH_PATTERNS.some(rx => rx.test(raw))) {
      throw new Error('Wishes cannot include scripts, links, or promotional spam.');
    }
    const cleanMessage = sanitizePlainText(raw, 500);
    if (cleanMessage.length < 3) {
      throw new Error('Please write at least 3 characters for your wish.');
    }

    const isAnonymous = Boolean(params.isAnonymous);
    let authorName = sanitizePlainText(params.authorName, 60) || 'A Well-Wisher';
    if (isAnonymous) {
      authorName = 'A Well-Wisher';
    }

    const countryCode =
      typeof params.countryCode === 'string' && /^[A-Z]{2}$/.test(params.countryCode.trim().toUpperCase())
        ? params.countryCode.trim().toUpperCase()
        : undefined;

    const VALID_STYLES = new Set<WishTemplateStyle>([
      'golden-wish',
      'love-letter',
      'star-message',
      'modern-glass',
      'memory-message',
      'celebration-message',
      'anonymous-wish',
      'voice-greeting',
    ]);
    const templateStyle: WishTemplateStyle =
      params.templateStyle && VALID_STYLES.has(params.templateStyle)
        ? params.templateStyle
        : isAnonymous
          ? 'anonymous-wish'
          : 'golden-wish';

    const VALID_VISIBILITY = new Set<WishVisibility>(['public-community', 'private', 'unlisted']);
    const visibility: WishVisibility =
      params.visibility && VALID_VISIBILITY.has(params.visibility)
        ? params.visibility
        : 'public-community';

    const VALID_RELATIONSHIPS = new Set<WishRelationship>([
      'Partner',
      'Family',
      'Close Friend',
      'Friend',
      'Colleague',
      'Community',
    ]);
    const relationship: WishRelationship | undefined =
      params.relationship && VALID_RELATIONSHIPS.has(params.relationship)
        ? params.relationship
        : undefined;

    const safePhotoUrl =
      typeof params.photoUrl === 'string' &&
      (params.photoUrl.startsWith('data:image/') || /^https?:\/\//i.test(params.photoUrl))
        ? params.photoUrl.slice(0, 500000)
        : undefined;

    const safeVoiceUrl =
      typeof params.voiceUrl === 'string' &&
      (params.voiceUrl.startsWith('data:audio/') || /^https?:\/\//i.test(params.voiceUrl))
        ? params.voiceUrl.slice(0, 1000000)
        : undefined;

    const wish: CountdownWish = {
      id: `wish-${crypto.randomBytes(6).toString('hex')}`,
      eventId,
      authorId: params.participantId,
      authorName,
      countryCode,
      message: cleanMessage,
      groupScope: requestedGroupId ? 'group' : 'global',
      groupId: requestedGroupId || undefined,
      templateStyle,
      isAnonymous,
      visibility,
      relationship,
      recipientId: typeof params.recipientId === 'string' ? params.recipientId.trim().slice(0, 128) : undefined,
      recipientName: sanitizePlainText(params.recipientName, 60) || undefined,
      photoUrl: safePhotoUrl,
      photoCaption: sanitizePlainText(params.photoCaption, 120) || undefined,
      voiceUrl: safeVoiceUrl,
      voiceDurationSec:
        typeof params.voiceDurationSec === 'number'
          ? Math.max(1, Math.min(120, Math.round(params.voiceDurationSec)))
          : undefined,
      soundThemeId: sanitizePlainText(params.soundThemeId, 64) || undefined,
      savedKeepsake: false,
      moderationStatus: event.participation.wishModerationMode === 'pre-moderated' ? 'pending' : 'approved',
      reactionCounts: {},
      reportCount: 0,
      createdAt: new Date().toISOString(),
    };
    if (!this.db.wishes[eventId]) this.db.wishes[eventId] = [];
    this.db.wishes[eventId].unshift(wish);
    await this.persist();
    return { ...wish, reactedByMe: [] };
  }

  async listWishesInMotion(
    eventId: string,
    participantId?: string,
    options?: {
      filter?: 'all' | 'personal' | 'community' | 'official';
      includeCommunity?: boolean;
    }
  ): Promise<{ slides: MotionWishSlide[]; total: number; eventTitle: string }> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const rawWishes = this.db.wishes[event.id] || [];

    const mapped: MotionWishSlide[] = rawWishes.map(w => {
      const isPersonal = Boolean(w.recipientId && participantId && w.recipientId === participantId);
      const isMine = Boolean(participantId && w.authorId === participantId);
      const sourceType = isPersonal || isMine ? 'personal' : (w.groupScope === 'group' ? 'circle' : 'community');
      return {
        id: w.id,
        eventId: event.id,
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

    const { intro, outro } = buildOfficialEditorialSlides(event.id, event.title, 2027);
    const slides = orderWishesQueue({
      wishes: mapped,
      participantId,
      officialIntro: intro,
      officialOutro: outro,
      includeCommunity: options?.includeCommunity !== false,
      filter: options?.filter || 'all',
    });

    return {
      slides,
      total: slides.length,
      eventTitle: event.title,
    };
  }

  async toggleWishKeepsake(
    eventId: string,
    wishId: string,
    _participantId: string,
    saved: boolean
  ): Promise<{ ok: boolean; wishId: string; saved: boolean }> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const list = this.db.wishes[event.id] || [];
    const target = list.find(w => w.id === wishId);
    if (!target) {
      const err = new Error('Wish not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    target.savedKeepsake = Boolean(saved);
    await this.persist();
    return { ok: true, wishId, saved: Boolean(saved) };
  }

  async deleteWish(
    eventId: string,
    wishId: string,
    context: {
      participantId?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
      actorLabel?: string;
    }
  ): Promise<{ deleted: true; wishId: string }> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const list = this.db.wishes[event.id] || [];
    const idx = list.findIndex(w => w.id === wishId);
    if (idx === -1) {
      const err = new Error('Wish not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const target = list[idx];
    const isAuthor = Boolean(context.participantId && target.authorId === context.participantId);
    const isOwner = this.isEventOwner(event, context.participantId, context.ownerSecret);
    if (!isAuthor && !isOwner && !context.isAdmin) {
      const err = new Error('You can only delete your own wishes.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    list.splice(idx, 1);
    delete this.db.wishReactions[wishId];
    if (context.isAdmin) {
      this.appendAudit({
        actorId: context.participantId || 'admin',
        actorLabel: context.actorLabel || 'Administrator',
        action: 'wish.delete',
        targetType: 'wish',
        targetId: wishId,
        summary: `Deleted wish ${wishId} from ${event.id}.`,
      });
    }
    await this.persist();
    return { deleted: true, wishId };
  }

  // ---------------------------------------------------------------------------
  // Private Groups (Backend-Enforced Private Group Wish Wall)
  // ---------------------------------------------------------------------------

  async createPrivateGroup(
    eventId: string,
    params: {
      participantId: string;
      ownerDisplayName?: string;
      name: string;
      description?: string;
      inviteToken?: string;
      passcodeToken?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
    }
  ): Promise<CountdownGroup> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (!this.canAccessEvent(event, params)) {
      const err = new Error('Access required before creating a private group on this countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    const cleanName = sanitizePlainText(params.name, 72);
    if (cleanName.length < 2) {
      throw new Error('Group name must be at least 2 characters.');
    }
    if (!this.db.groups) this.db.groups = {};
    if (!this.db.groupMembers) this.db.groupMembers = {};
    if (!this.db.groups[event.id]) this.db.groups[event.id] = [];

    const id = `grp-${crypto.randomBytes(6).toString('hex')}`;
    const joinCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const group: CountdownGroup = {
      id,
      eventId: event.id,
      name: cleanName,
      description: sanitizePlainText(params.description, 180) || undefined,
      ownerId: params.participantId,
      ownerDisplayName: sanitizePlainText(params.ownerDisplayName, 60) || 'Group Host',
      joinCode,
      memberCount: 1,
      createdAt: new Date().toISOString(),
    };
    this.db.groups[event.id].unshift(group);
    this.db.groupMembers[id] = [params.participantId];
    await this.persist();
    return group;
  }

  async joinPrivateGroup(
    eventId: string,
    joinCode: string,
    participantId: string
  ): Promise<CountdownGroup> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const normalized = typeof joinCode === 'string' ? joinCode.trim().toUpperCase() : '';
    if (normalized.length < 4 || normalized.length > 24) {
      const err = new Error('Invalid private group code.');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }
    const groups = this.db.groups?.[event.id] || [];
    const found = groups.find(g => {
      const a = Buffer.from(g.joinCode.toUpperCase());
      const b = Buffer.from(normalized);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    if (!found) {
      const err = new Error('No private group matches that join code.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (!this.db.groupMembers) this.db.groupMembers = {};
    const members = this.db.groupMembers[found.id] || [];
    if (!members.includes(participantId)) {
      members.push(participantId);
      this.db.groupMembers[found.id] = members;
      found.memberCount = members.length;
      await this.persist();
    }
    return { ...found, memberCount: members.length };
  }

  async listMyGroups(
    eventId: string,
    participantId?: string,
    context: { ownerSecret?: string; isAdmin?: boolean } = {}
  ): Promise<CountdownGroup[]> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) return [];
    const groups = this.db.groups?.[event.id] || [];
    const isOwner = this.isEventOwner(event, participantId, context.ownerSecret);
    return groups
      .filter(g => {
        if (context.isAdmin || isOwner) return true;
        if (!participantId) return false;
        return (this.db.groupMembers?.[g.id] || []).includes(participantId);
      })
      .map(g => ({
        ...g,
        memberCount: (this.db.groupMembers?.[g.id] || []).length,
      }));
  }

  // ---------------------------------------------------------------------------
  // Server-Enforced Stage Live Reactions (Rate-Limited, Genuine Counts)
  // ---------------------------------------------------------------------------

  async recordStageReaction(
    eventId: string,
    participantId: string,
    emoji: string,
    context: { inviteToken?: string; passcodeToken?: string; ownerSecret?: string; isAdmin?: boolean } = {}
  ): Promise<{ reactionCounts: Record<string, number>; totalReactions: number }> {
    await this.init();
    const allowed = new Set(['❤️', '🎉', '🙌', '✨', '🥂']);
    if (!allowed.has(emoji)) {
      throw new Error('Unsupported celebration reaction.');
    }
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (!event.participation.allowReactions) {
      const err = new Error('Reactions are disabled for this countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    if (!this.canAccessEvent(event, { participantId, ...context })) {
      const err = new Error('Access required to send reactions on this private countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    // Sliding-window server-side throttle: max 12 stage reactions per participant per 60 seconds
    const key = `${event.id}:${participantId}`;
    const now = Date.now();
    const recent = (this.stageReactionWindows.get(key) || []).filter(ts => now - ts < 60_000);
    if (recent.length >= 12) {
      const err = new Error('Reaction burst limit reached. Please pause a few seconds before sending more.');
      (err as { statusCode?: number }).statusCode = 429;
      throw err;
    }
    recent.push(now);
    this.stageReactionWindows.set(key, recent);

    if (!this.db.stageReactions) this.db.stageReactions = {};
    if (!this.db.stageReactions[event.id]) this.db.stageReactions[event.id] = {};
    this.db.stageReactions[event.id][emoji] = (this.db.stageReactions[event.id][emoji] || 0) + 1;
    await this.persist();

    const reactionCounts = { ...this.db.stageReactions[event.id] };
    const totalReactions = Object.values(reactionCounts).reduce((a, b) => a + b, 0);
    return { reactionCounts, totalReactions };
  }

  async toggleWishReaction(
    eventId: string,
    wishId: string,
    participantId: string,
    emoji: string
  ): Promise<CountdownWish> {
    await this.init();
    const allowedEmojis = new Set(['✨', '❤️', '🎉', '🙏', '🥂']);
    if (!allowedEmojis.has(emoji)) {
      throw new Error('Unsupported reaction.');
    }
    const wish = (this.db.wishes[eventId] || []).find(w => w.id === wishId);
    if (!wish) {
      const err = new Error('Wish not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (!this.db.wishReactions[wishId]) this.db.wishReactions[wishId] = {};
    const mine = new Set(this.db.wishReactions[wishId][participantId] || []);
    if (mine.has(emoji)) {
      mine.delete(emoji);
      wish.reactionCounts[emoji] = Math.max(0, (wish.reactionCounts[emoji] || 1) - 1);
    } else {
      mine.add(emoji);
      wish.reactionCounts[emoji] = (wish.reactionCounts[emoji] || 0) + 1;
    }
    this.db.wishReactions[wishId][participantId] = Array.from(mine);
    await this.persist();
    return { ...wish, reactedByMe: Array.from(mine) };
  }

  async reportWish(
    eventId: string,
    wishId: string,
    reporterId: string,
    reason: string
  ): Promise<CountdownWishReport> {
    await this.init();
    const wish = (this.db.wishes[eventId] || []).find(w => w.id === wishId);
    if (!wish) {
      const err = new Error('Wish not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const alreadyReported = this.db.reports.some(
      r => r.wishId === wishId && r.reporterId === reporterId && r.status === 'open'
    );
    if (alreadyReported) {
      throw new Error('You have already reported this wish.');
    }
    const report: CountdownWishReport = {
      id: `rep-${crypto.randomBytes(5).toString('hex')}`,
      eventId,
      wishId,
      reporterId,
      reason: sanitizePlainText(reason, 200) || 'Inappropriate content',
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    wish.reportCount += 1;
    if (wish.reportCount >= 3 && wish.moderationStatus === 'approved') {
      wish.moderationStatus = 'pending';
    }
    this.db.reports.unshift(report);
    await this.persist();
    return report;
  }

  async moderateWish(
    eventId: string,
    wishId: string,
    decision: 'approved' | 'hidden' | 'removed',
    actor: { actorId: string; actorLabel: string }
  ): Promise<CountdownWish> {
    await this.init();
    const wish = (this.db.wishes[eventId] || []).find(w => w.id === wishId);
    if (!wish) {
      const err = new Error('Wish not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    wish.moderationStatus = decision;
    for (const rep of this.db.reports) {
      if (rep.wishId === wishId && rep.status === 'open') {
        rep.status = decision === 'approved' ? 'dismissed' : 'resolved';
      }
    }
    this.appendAudit({
      actorId: actor.actorId,
      actorLabel: actor.actorLabel,
      action: `wish.${decision}`,
      targetType: 'wish',
      targetId: wishId,
      summary: `Set wish ${wishId} on ${eventId} to ${decision}.`,
    });
    await this.persist();
    return wish;
  }

  // ---------------------------------------------------------------------------
  // Secure Invitation Tokens (with Expiry & Usage Limits)
  // ---------------------------------------------------------------------------

  async createInvitation(
    eventId: string,
    params: {
      label?: string;
      expiresInHours?: number;
      maxUses?: number;
      participantId?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
    }
  ): Promise<CountdownInvitation> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const isOwner = this.isEventOwner(event, params.participantId, params.ownerSecret);
    if (!isOwner && !params.isAdmin) {
      const err = new Error('Only the countdown creator or an administrator can generate invite links.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    const hours = Math.max(1, Math.min(24 * 90, Number(params.expiresInHours || 24 * 14)));
    const token = crypto.randomBytes(24).toString('base64url');
    const invitation: CountdownInvitation = {
      token,
      eventId,
      createdBy: params.participantId || 'admin',
      label: sanitizePlainText(params.label, 80) || 'Friends & Family Invite',
      role: 'participant',
      maxUses: typeof params.maxUses === 'number' && params.maxUses > 0 ? Math.min(500, Math.floor(params.maxUses)) : undefined,
      uses: 0,
      expiresAt: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
      revoked: false,
      createdAt: new Date().toISOString(),
    };
    this.db.invitations[token] = invitation;
    await this.persist();
    return invitation;
  }

  async resolveInvitation(token: string): Promise<{
    valid: boolean;
    reason?: string;
    invitation?: CountdownInvitation;
    event?: CountdownEvent;
  }> {
    await this.init();
    const inv = this.db.invitations[token];
    if (!inv) return { valid: false, reason: 'Invitation token not found.' };
    if (inv.revoked) return { valid: false, reason: 'This invitation has been revoked.' };
    if (Date.parse(inv.expiresAt) < Date.now()) return { valid: false, reason: 'This invitation has expired.' };
    if (typeof inv.maxUses === 'number' && inv.uses >= inv.maxUses) {
      return { valid: false, reason: 'This invitation has reached its maximum number of uses.' };
    }
    const event = this.db.events.find(e => e.id === inv.eventId);
    if (!event) return { valid: false, reason: 'The associated countdown no longer exists.' };
    return { valid: true, invitation: inv, event: this.hydrateEventMetrics(event) };
  }

  async listInvitations(
    eventId: string,
    context: { participantId?: string; ownerSecret?: string; isAdmin?: boolean }
  ): Promise<CountdownInvitation[]> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const isOwner = this.isEventOwner(event, context.participantId, context.ownerSecret);
    if (!isOwner && !context.isAdmin) {
      const err = new Error('Only the host or an administrator can list invitations.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    return Object.values(this.db.invitations)
      .filter(inv => inv.eventId === event.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async revokeInvitation(
    eventId: string,
    token: string,
    context: { participantId?: string; ownerSecret?: string; isAdmin?: boolean; actorLabel?: string }
  ): Promise<CountdownInvitation> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const isOwner = this.isEventOwner(event, context.participantId, context.ownerSecret);
    if (!isOwner && !context.isAdmin) {
      const err = new Error('Only the host or an administrator can revoke invitations.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    const inv = this.db.invitations[token];
    if (!inv || inv.eventId !== event.id) {
      const err = new Error('Invitation not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    inv.revoked = true;
    this.appendAudit({
      actorId: context.participantId || 'admin',
      actorLabel: context.actorLabel || 'Host',
      action: 'invitation.revoke',
      targetType: 'invitation',
      targetId: token.slice(0, 12),
      summary: `Revoked invitation "${inv.label}" for "${event.title}".`,
    });
    await this.persist();
    return inv;
  }

  // ---------------------------------------------------------------------------
  // Message Studio — Event Story Versioning, Translations & Restore (Admin Only)
  // ---------------------------------------------------------------------------

  private sanitizeStoryInput(
    raw: Record<string, unknown>,
    nowIso: string,
    actorLabel: string,
    existingVersions: CountdownStoryVersion[] = []
  ): CountdownStoryProfile {
    const cleanStringList = (input: unknown, maxItems: number, maxLen: number): string[] =>
      Array.isArray(input)
        ? input
            .filter((x): x is string => typeof x === 'string')
            .map(s => sanitizePlainText(s, maxLen))
            .filter(Boolean)
            .slice(0, maxItems)
        : [];

    const translations: Record<string, CountdownStoryTranslation> = {};
    if (raw.translations && typeof raw.translations === 'object') {
      for (const [loc, val] of Object.entries(raw.translations as Record<string, unknown>).slice(0, 12)) {
        const cleanLoc = sanitizePlainText(loc, 12).toLowerCase();
        if (!cleanLoc || !val || typeof val !== 'object') continue;
        const t = val as Record<string, unknown>;
        translations[cleanLoc] = {
          locale: cleanLoc,
          label: sanitizePlainText(t.label, 32) || cleanLoc.toUpperCase(),
          welcomeMessage: sanitizePlainText(t.welcomeMessage, 600) || undefined,
          finalAnticipationMessage: sanitizePlainText(t.finalAnticipationMessage, 600) || undefined,
          completionStory: sanitizePlainText(t.completionStory, 1600) || undefined,
          postEventMessage: sanitizePlainText(t.postEventMessage, 800) || undefined,
        };
      }
    }

    return {
      purpose: sanitizePlainText(raw.purpose, 140),
      intro: sanitizePlainText(raw.intro, 240),
      welcomeMessage: sanitizePlainText(raw.welcomeMessage, 700),
      journeyMessages: cleanStringList(raw.journeyMessages, 10, 400),
      encouragementMessages: cleanStringList(raw.encouragementMessages, 10, 400),
      finalAnticipationMessage: sanitizePlainText(raw.finalAnticipationMessage, 700),
      completionStory: sanitizePlainText(raw.completionStory, 2000),
      postEventMessage: sanitizePlainText(raw.postEventMessage, 900),
      approvalStatus: raw.approvalStatus === 'draft' ? 'draft' : 'approved',
      scheduledReleaseIso:
        typeof raw.scheduledReleaseIso === 'string' && Number.isFinite(Date.parse(raw.scheduledReleaseIso))
          ? new Date(Date.parse(raw.scheduledReleaseIso)).toISOString()
          : undefined,
      translations: Object.keys(translations).length > 0 ? translations : undefined,
      versions: existingVersions.slice(0, 25),
      updatedAt: nowIso,
      updatedBy: actorLabel,
    };
  }

  async updateEventStory(
    eventId: string,
    storyPayload: Record<string, unknown>,
    admin: { actorId: string; actorLabel: string }
  ): Promise<CountdownEvent> {
    await this.init();
    const idx = this.db.events.findIndex(e => e.id === eventId || e.slug === eventId);
    if (idx === -1) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const existing = this.db.events[idx];
    const nowIso = new Date().toISOString();
    const prevVersions = existing.story?.versions ? [...existing.story.versions] : [];

    // Snapshot previous story into immutable version history before overwriting
    if (existing.story) {
      prevVersions.unshift({
        versionId: `ver-${crypto.randomBytes(4).toString('hex')}`,
        savedAt: existing.story.updatedAt || existing.updatedAt,
        savedBy: existing.story.updatedBy || 'Editorial',
        note: sanitizePlainText(storyPayload.versionNote, 120) || 'Saved snapshot before update',
        purpose: existing.story.purpose,
        intro: existing.story.intro,
        welcomeMessage: existing.story.welcomeMessage,
        journeyMessages: [...existing.story.journeyMessages],
        encouragementMessages: [...existing.story.encouragementMessages],
        finalAnticipationMessage: existing.story.finalAnticipationMessage,
        completionStory: existing.story.completionStory,
        postEventMessage: existing.story.postEventMessage,
      });
    }

    const nextStory = this.sanitizeStoryInput(storyPayload, nowIso, admin.actorLabel, prevVersions);
    const next: CountdownEvent = {
      ...existing,
      story: nextStory,
      updatedAt: nowIso,
    };
    this.db.events[idx] = next;
    this.appendAudit({
      actorId: admin.actorId,
      actorLabel: admin.actorLabel,
      action: 'story.update',
      targetType: 'story',
      targetId: existing.id,
      summary: `Updated countdown story for "${existing.title}" (${nextStory.approvalStatus}, ${nextStory.versions?.length || 0} saved versions).`,
    });
    await this.persist();
    return this.hydrateEventMetrics(next);
  }

  async restoreEventStoryVersion(
    eventId: string,
    versionId: string,
    admin: { actorId: string; actorLabel: string }
  ): Promise<CountdownEvent> {
    await this.init();
    const idx = this.db.events.findIndex(e => e.id === eventId || e.slug === eventId);
    if (idx === -1) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const existing = this.db.events[idx];
    const versions = existing.story?.versions || [];
    const target = versions.find(v => v.versionId === versionId);
    if (!target || !existing.story) {
      const err = new Error('Story version not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const nowIso = new Date().toISOString();
    const backupCurrent: CountdownStoryVersion = {
      versionId: `ver-${crypto.randomBytes(4).toString('hex')}`,
      savedAt: nowIso,
      savedBy: admin.actorLabel,
      note: `Auto-backup before restoring ${versionId}`,
      purpose: existing.story.purpose,
      intro: existing.story.intro,
      welcomeMessage: existing.story.welcomeMessage,
      journeyMessages: [...existing.story.journeyMessages],
      encouragementMessages: [...existing.story.encouragementMessages],
      finalAnticipationMessage: existing.story.finalAnticipationMessage,
      completionStory: existing.story.completionStory,
      postEventMessage: existing.story.postEventMessage,
    };

    const next: CountdownEvent = {
      ...existing,
      story: {
        ...existing.story,
        purpose: target.purpose,
        intro: target.intro,
        welcomeMessage: target.welcomeMessage,
        journeyMessages: [...target.journeyMessages],
        encouragementMessages: [...target.encouragementMessages],
        finalAnticipationMessage: target.finalAnticipationMessage,
        completionStory: target.completionStory,
        postEventMessage: target.postEventMessage,
        versions: [backupCurrent, ...versions].slice(0, 25),
        updatedAt: nowIso,
        updatedBy: admin.actorLabel,
      },
      updatedAt: nowIso,
    };
    this.db.events[idx] = next;
    this.appendAudit({
      actorId: admin.actorId,
      actorLabel: admin.actorLabel,
      action: 'story.restore',
      targetType: 'story',
      targetId: existing.id,
      summary: `Restored story version ${versionId} for "${existing.title}".`,
    });
    await this.persist();
    return this.hydrateEventMetrics(next);
  }

  // ---------------------------------------------------------------------------
  // Explicit Admin-Only Official Catalog Seeding & Migration (Idempotent)
  // ---------------------------------------------------------------------------

  async seedOfficialCatalog(admin: {
    actorId: string;
    actorLabel: string;
  }): Promise<{ addedCount: number; updatedStoryCount: number; totalGeneralEvents: number }> {
    await this.init();
    const nowIso = new Date().toISOString();
    const defaults = buildInitialGeneralEvents(nowIso);
    let addedCount = 0;
    let updatedStoryCount = 0;

    for (const def of defaults) {
      const existing = this.db.events.find(e => e.id === def.id);
      if (!existing) {
        this.db.events.push(def);
        addedCount += 1;
      } else if (!existing.story && def.story) {
        existing.story = def.story;
        updatedStoryCount += 1;
      }
    }

    this.appendAudit({
      actorId: admin.actorId,
      actorLabel: admin.actorLabel,
      action: 'catalog.seed',
      targetType: 'catalog',
      targetId: 'official-general-catalog',
      summary: `Synced official catalog (+${addedCount} restored, ${updatedStoryCount} story profiles backfilled).`,
    });
    await this.persist();
    return {
      addedCount,
      updatedStoryCount,
      totalGeneralEvents: this.db.events.filter(e => e.kind === 'general').length,
    };
  }

  // ---------------------------------------------------------------------------
  // Privacy-Conscious Event Analytics & Admin Overview
  // ---------------------------------------------------------------------------

  async recordAnalytics(
    eventId: string,
    action: 'impression' | 'visit' | 'share' | 'stage_visit' | 'completion'
  ): Promise<void> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId);
    if (!event) return;
    if (action === 'impression') event.metrics.impressions += 1;
    else if (action === 'visit') event.metrics.visits += 1;
    else if (action === 'share') event.metrics.shareCount += 1;
    else if (action === 'stage_visit') event.metrics.stageVisits += 1;
    else if (action === 'completion') event.metrics.completions += 1;
    await this.persist();
  }

  async getAdminOverview(): Promise<{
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
    await this.init();
    const nowMs = Date.now();
    const hydrated = this.db.events.map(e => this.hydrateEventMetrics(e, nowMs));
    const pendingWishes: CountdownWish[] = [];
    for (const list of Object.values(this.db.wishes)) {
      for (const w of list) {
        if (w.moderationStatus === 'pending' || w.reportCount > 0) {
          pendingWishes.push(w);
        }
      }
    }
    const openReports = this.db.reports.filter(r => r.status === 'open');
    const regionalMap = new Map<string, number>();
    let totalVerified = 0;
    for (const members of Object.values(this.db.members)) {
      for (const m of Object.values(members)) {
        totalVerified += 1;
        if (m.countryCode) {
          regionalMap.set(m.countryCode, (regionalMap.get(m.countryCode) || 0) + 1);
        }
      }
    }
    const totals = {
      totalEvents: hydrated.length,
      generalEvents: hydrated.filter(e => e.kind === 'general').length,
      personalEvents: hydrated.filter(e => e.kind === 'personal').length,
      verifiedParticipants: totalVerified,
      totalWishes: hydrated.reduce((s, e) => s + e.metrics.wishCount, 0),
      totalShares: hydrated.reduce((s, e) => s + e.metrics.shareCount, 0),
      totalStageVisits: hydrated.reduce((s, e) => s + e.metrics.stageVisits, 0),
      openReports: openReports.length,
      pendingWishes: pendingWishes.filter(w => w.moderationStatus === 'pending').length,
    };
    return {
      events: hydrated,
      totals,
      pendingWishes: pendingWishes.slice(0, 60),
      openReports: openReports.slice(0, 60),
      regionalBreakdown: Array.from(regionalMap.entries())
        .map(([countryCode, count]) => ({ countryCode, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15),
      auditLogs: this.db.auditLogs.slice(0, 80),
    };
  }

  // ---------------------------------------------------------------------------
  // Celebration Motion Library — Published Choreography Configuration
  // ---------------------------------------------------------------------------

  async getPublishedAnimationConfig(): Promise<PublishedAnimationConfig> {
    await this.init();
    if (
      this.db.animationConfig &&
      Array.isArray(this.db.animationConfig.presets) &&
      this.db.animationConfig.presets.length > 0
    ) {
      return this.db.animationConfig;
    }
    return createInitialPublishedConfig();
  }

  async savePublishedAnimationConfig(
    rawConfig: unknown,
    admin: { actorId: string; actorLabel: string }
  ): Promise<PublishedAnimationConfig> {
    await this.init();
    if (!rawConfig || typeof rawConfig !== 'object') {
      throw new Error('Animation configuration payload is required.');
    }
    const input = rawConfig as Partial<PublishedAnimationConfig>;
    if (!Array.isArray(input.presets) || input.presets.length === 0) {
      throw new Error('At least one choreography preset must be provided.');
    }
    if (input.presets.length > 40) {
      throw new Error('Maximum of 40 choreography presets allowed.');
    }

    const nowIso = new Date().toISOString();
    const sanitizedPresets: ChoreographyPreset[] = input.presets.map((p, idx) => {
      const id = sanitizePlainText(p?.id, 64) || `preset-custom-${idx + 1}`;
      const name = sanitizePlainText(p?.name, 80) || `Choreography ${idx + 1}`;
      const subtitle = sanitizePlainText(p?.subtitle, 96) || 'Custom sequence';
      const description = sanitizePlainText(p?.description, 260);
      const rawSteps = Array.isArray(p?.steps) ? p.steps : [];
      const steps = rawSteps
        .filter(s => s && typeof s.animationId === 'string' && VALID_ANIMATION_IDS.has(s.animationId))
        .slice(0, 16)
        .map((s, sIdx) => ({
          id: sanitizePlainText(s.id, 64) || `${id}-step-${sIdx + 1}`,
          animationId: s.animationId as AnimationId,
          storyStage: s.storyStage,
          durationMs: Math.max(800, Math.min(30_000, Number(s.durationMs) || 3500)),
          intensity: Math.max(0.2, Math.min(1, Number(s.intensity) || 0.85)),
          enabled: Boolean(s.enabled),
          customColors:
            s.customColors && typeof s.customColors === 'object'
              ? {
                  primary: typeof s.customColors.primary === 'string' ? sanitizePlainText(s.customColors.primary, 24) : undefined,
                  accent: typeof s.customColors.accent === 'string' ? sanitizePlainText(s.customColors.accent, 24) : undefined,
                }
              : undefined,
        }));
      return {
        id,
        name,
        subtitle,
        description,
        eventThemes: Array.isArray(p?.eventThemes)
          ? p.eventThemes.filter(t => typeof t === 'string' && VALID_THEMES.has(t))
          : [],
        categories: Array.isArray(p?.categories)
          ? p.categories.filter(c => typeof c === 'string' && VALID_CATEGORIES.has(c))
          : [],
        keywords: Array.isArray(p?.keywords)
          ? p.keywords.slice(0, 12).map(k => sanitizePlainText(k, 32)).filter(Boolean)
          : [],
        isSystem: Boolean(p?.isSystem),
        updatedAt: nowIso,
        steps:
          steps.length > 0
            ? steps
            : [
                {
                  id: `${id}-step-1`,
                  animationId: '01-grand-flip-clock',
                  storyStage: 'welcome',
                  durationMs: 4000,
                  intensity: 0.85,
                  enabled: true,
                },
              ],
      };
    });

    const sanitizedAssignments: Record<string, EventAnimationAssignment> = {};
    if (input.assignments && typeof input.assignments === 'object') {
      for (const [evId, rawAssign] of Object.entries(input.assignments).slice(0, 200)) {
        if (!isValidSafeCountdownId(evId) || !rawAssign || typeof rawAssign !== 'object') continue;
        const primaryOverride =
          typeof rawAssign.primaryOverride === 'string' && VALID_ANIMATION_IDS.has(rawAssign.primaryOverride)
            ? (rawAssign.primaryOverride as AnimationId)
            : undefined;
        const supportingOverride =
          typeof rawAssign.supportingOverride === 'string' &&
          (rawAssign.supportingOverride === 'auto' ||
            rawAssign.supportingOverride === 'none' ||
            VALID_ANIMATION_IDS.has(rawAssign.supportingOverride))
            ? rawAssign.supportingOverride
            : undefined;
        sanitizedAssignments[evId] = {
          eventId: evId,
          presetId: sanitizePlainText(rawAssign.presetId, 64) || sanitizedPresets[0]!.id,
          primaryOverride,
          supportingOverride,
          disabledIds: Array.isArray(rawAssign.disabledIds)
            ? (rawAssign.disabledIds.filter(
                id => typeof id === 'string' && VALID_ANIMATION_IDS.has(id)
              ) as AnimationId[])
            : [],
          configOverrides:
            rawAssign.configOverrides && typeof rawAssign.configOverrides === 'object'
              ? {
                  primaryColor:
                    typeof rawAssign.configOverrides.primaryColor === 'string'
                      ? sanitizePlainText(rawAssign.configOverrides.primaryColor, 24)
                      : undefined,
                  secondaryColor:
                    typeof rawAssign.configOverrides.secondaryColor === 'string'
                      ? sanitizePlainText(rawAssign.configOverrides.secondaryColor, 24)
                      : undefined,
                  accentColor:
                    typeof rawAssign.configOverrides.accentColor === 'string'
                      ? sanitizePlainText(rawAssign.configOverrides.accentColor, 24)
                      : undefined,
                  speed:
                    typeof rawAssign.configOverrides.speed === 'number'
                      ? Math.max(0.25, Math.min(2.5, rawAssign.configOverrides.speed))
                      : undefined,
                  density:
                    typeof rawAssign.configOverrides.density === 'number'
                      ? Math.max(0.15, Math.min(1.5, rawAssign.configOverrides.density))
                      : undefined,
                  intensity:
                    typeof rawAssign.configOverrides.intensity === 'number'
                      ? Math.max(0.2, Math.min(1, rawAssign.configOverrides.intensity))
                      : undefined,
                }
              : undefined,
          updatedAt: nowIso,
        };
      }
    }

    const disabledGlobalIds = Array.isArray(input.disabledGlobalIds)
      ? (input.disabledGlobalIds.filter(
          id => typeof id === 'string' && VALID_ANIMATION_IDS.has(id)
        ) as AnimationId[])
      : [];

    const published: PublishedAnimationConfig = {
      presets: sanitizedPresets,
      assignments: sanitizedAssignments,
      disabledGlobalIds,
      publishedAt: new Date().toISOString(),
      publishedBy: admin.actorLabel,
    };

    this.db.animationConfig = published;
    this.appendAudit({
      actorId: admin.actorId,
      actorLabel: admin.actorLabel,
      action: 'publish_animation_config',
      targetType: 'admin',
      targetId: 'celebration-motion-library',
      summary: `Published ${sanitizedPresets.length} choreography presets and ${Object.keys(sanitizedAssignments).length} event assignments.`,
    });
    await this.persist();
    return published;
  }

  // ---------------------------------------------------------------------------
  // Modules 1–8: Timezone-Aware Participants, Push Subscriptions, Scheduler
  // Notifications, Celebration Deliveries, Goodwill Config & Ops Monitoring
  // ---------------------------------------------------------------------------

  getAllRawEvents(): CountdownEvent[] {
    return this.db.events;
  }

  getEventMemberRecords(eventId: string): CountdownMemberRecord[] {
    const map = this.db.members[eventId];
    return map ? Object.values(map) : [];
  }

  getEventMembershipForParticipant(eventId: string, participantId: string): CountdownMemberRecord | null {
    const resolved = this.resolveEventRecord(eventId);
    if (!resolved) return null;
    return this.db.members[resolved.id]?.[participantId] || null;
  }

  async updateMemberArrivalMeta(
    eventId: string,
    participantId: string,
    meta: { timeZone: string; arrivalUtc: string; occurrenceKey: string }
  ): Promise<void> {
    const rec = this.db.members[eventId]?.[participantId];
    if (!rec) return;
    rec.timeZone = meta.timeZone;
    rec.arrivalUtc = meta.arrivalUtc;
    rec.occurrenceKey = meta.occurrenceKey;
    rec.updatedAt = new Date().toISOString();
    await this.persist();
  }

  async updateMemberCelebrationDelivered(
    eventId: string,
    participantId: string,
    deliveredAtIso: string
  ): Promise<void> {
    const rec = this.db.members[eventId]?.[participantId];
    if (!rec) return;
    rec.celebrationDeliveredAt = deliveredAtIso;
    rec.status = 'celebrated';
    rec.updatedAt = deliveredAtIso;
    await this.persist();
  }

  async getParticipantPreferences(participantId: string): Promise<CountdownParticipantPreferences> {
    await this.init();
    const existing = this.db.participantPrefs?.[participantId];
    if (existing) return existing;
    return {
      enabled: true,
      channels: { inApp: true, webPush: true },
      milestones: {
        confirmation: true,
        '1d': true,
        '1h': true,
        '10m': true,
        '1m': true,
        arrival: true,
      },
      quietHoursEnabled: false,
      quietHoursStart: 22,
      quietHoursEnd: 7,
      timeZone: 'UTC',
      updatedAt: new Date().toISOString(),
    };
  }

  async saveParticipantPreferences(
    participantId: string,
    input: Partial<CountdownParticipantPreferences>
  ): Promise<CountdownParticipantPreferences> {
    await this.init();
    if (!isValidSafeCountdownId(participantId)) {
      throw new Error('Invalid participant identifier.');
    }
    const prev = await this.getParticipantPreferences(participantId);
    const nextTz = input.timeZone && isValidIanaTimeZone(input.timeZone) ? input.timeZone : prev.timeZone;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const next: CountdownParticipantPreferences = {
      enabled: input.enabled ?? prev.enabled,
      channels: {
        inApp: input.channels?.inApp ?? prev.channels.inApp,
        webPush: input.channels?.webPush ?? prev.channels.webPush,
      },
      milestones: {
        confirmation: input.milestones?.confirmation ?? prev.milestones.confirmation,
        '1d': input.milestones?.['1d'] ?? prev.milestones['1d'],
        '1h': input.milestones?.['1h'] ?? prev.milestones['1h'],
        '10m': input.milestones?.['10m'] ?? prev.milestones['10m'],
        '1m': input.milestones?.['1m'] ?? prev.milestones['1m'],
        arrival: input.milestones?.arrival ?? prev.milestones.arrival,
      },
      quietHoursEnabled: input.quietHoursEnabled ?? prev.quietHoursEnabled,
      quietHoursStart: Math.max(0, Math.min(23, Math.floor(Number(input.quietHoursStart ?? prev.quietHoursStart)))),
      quietHoursEnd: Math.max(0, Math.min(23, Math.floor(Number(input.quietHoursEnd ?? prev.quietHoursEnd)))),
      timeZone: nextTz,
      updatedAt: nowIso,
    };
    if (!this.db.participantPrefs) this.db.participantPrefs = {};
    this.db.participantPrefs[participantId] = next;

    // Sync preferences & recalculate arrival UTC across all joined events for this participant
    for (const event of this.db.events) {
      const rec = this.db.members[event.id]?.[participantId];
      if (!rec) continue;
      const arrival = computeParticipantArrivalUtcMs(event, nextTz, nowMs);
      rec.timeZone = arrival.effectiveTimeZone;
      rec.arrivalUtc = arrival.arrivalUtc;
      rec.occurrenceKey = arrival.occurrenceKey;
      rec.notificationsEnabled = next.enabled;
      rec.notificationPrefs = next;
      rec.updatedAt = nowIso;
    }

    await this.persist();
    return next;
  }

  async updateMemberTimezoneAndPrefs(
    eventId: string,
    participantId: string,
    input: { timeZone?: string; notificationPrefs?: Partial<CountdownParticipantPreferences>; displayName?: string }
  ): Promise<CountdownMemberRecord> {
    await this.init();
    const event = this.resolveEventRecord(eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const existing = this.db.members[event.id]?.[participantId];
    if (!existing) {
      const err = new Error('Participant membership not found for this countdown.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const candidateTz = input.timeZone || input.notificationPrefs?.timeZone || existing.timeZone || 'UTC';
    if (!isValidIanaTimeZone(candidateTz)) {
      const err = new Error(`Invalid IANA timezone identifier: ${candidateTz}`);
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }
    const prevPrefs = existing.notificationPrefs || (await this.getParticipantPreferences(participantId));
    const nextPrefs: CountdownParticipantPreferences = {
      enabled: input.notificationPrefs?.enabled ?? prevPrefs.enabled,
      channels: {
        inApp: input.notificationPrefs?.channels?.inApp ?? prevPrefs.channels.inApp,
        webPush: input.notificationPrefs?.channels?.webPush ?? prevPrefs.channels.webPush,
      },
      milestones: {
        confirmation: input.notificationPrefs?.milestones?.confirmation ?? prevPrefs.milestones.confirmation,
        '1d': input.notificationPrefs?.milestones?.['1d'] ?? prevPrefs.milestones['1d'],
        '1h': input.notificationPrefs?.milestones?.['1h'] ?? prevPrefs.milestones['1h'],
        '10m': input.notificationPrefs?.milestones?.['10m'] ?? prevPrefs.milestones['10m'],
        '1m': input.notificationPrefs?.milestones?.['1m'] ?? prevPrefs.milestones['1m'],
        arrival: input.notificationPrefs?.milestones?.arrival ?? prevPrefs.milestones.arrival,
      },
      quietHoursEnabled: input.notificationPrefs?.quietHoursEnabled ?? prevPrefs.quietHoursEnabled,
      quietHoursStart: Math.max(0, Math.min(23, Math.floor(Number(input.notificationPrefs?.quietHoursStart ?? prevPrefs.quietHoursStart)))),
      quietHoursEnd: Math.max(0, Math.min(23, Math.floor(Number(input.notificationPrefs?.quietHoursEnd ?? prevPrefs.quietHoursEnd)))),
      timeZone: candidateTz,
      updatedAt: nowIso,
    };

    const arrival = computeParticipantArrivalUtcMs(event, candidateTz, nowMs);
    const updated: CountdownMemberRecord = {
      ...existing,
      displayName: input.displayName ? sanitizePlainText(input.displayName, 60) || existing.displayName : existing.displayName,
      timeZone: arrival.effectiveTimeZone,
      arrivalUtc: arrival.arrivalUtc,
      occurrenceKey: arrival.occurrenceKey,
      notificationsEnabled: nextPrefs.enabled,
      notificationPrefs: nextPrefs,
      updatedAt: nowIso,
    };
    this.db.members[event.id][participantId] = updated;
    if (!this.db.participantPrefs) this.db.participantPrefs = {};
    this.db.participantPrefs[participantId] = nextPrefs;
    await this.persist();
    return updated;
  }

  // Push Subscriptions
  async savePushSubscription(params: {
    participantId: string;
    endpoint: string;
    expirationTime?: number | null;
    keys: { p256dh: string; auth: string };
    userAgent?: string;
  }): Promise<ParticipantPushSubscriptionRecord> {
    await this.init();
    if (!isValidSafeCountdownId(params.participantId)) {
      throw new Error('Invalid participant identifier.');
    }
    if (!this.db.pushSubscriptions) this.db.pushSubscriptions = {};
    const nowIso = new Date().toISOString();
    const id = `push-${sha256(`${params.participantId}:${params.endpoint}`).slice(0, 16)}`;
    const existing = this.db.pushSubscriptions[id];
    const record: ParticipantPushSubscriptionRecord = {
      id,
      participantId: params.participantId,
      endpoint: params.endpoint.trim(),
      expirationTime: params.expirationTime ?? null,
      keys: {
        p256dh: String(params.keys.p256dh || '').trim(),
        auth: String(params.keys.auth || '').trim(),
      },
      userAgent: params.userAgent ? sanitizePlainText(params.userAgent, 180) : existing?.userAgent,
      active: true,
      failureCount: 0,
      lastError: undefined,
      lastSentAt: existing?.lastSentAt,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    this.db.pushSubscriptions[id] = record;
    await this.persist();
    return record;
  }

  async removePushSubscription(participantId: string, endpoint: string): Promise<boolean> {
    await this.init();
    if (!this.db.pushSubscriptions) return false;
    const id = `push-${sha256(`${participantId}:${endpoint.trim()}`).slice(0, 16)}`;
    if (this.db.pushSubscriptions[id]) {
      delete this.db.pushSubscriptions[id];
      await this.persist();
      return true;
    }
    return false;
  }

  async listPushSubscriptionsForParticipant(participantId: string): Promise<ParticipantPushSubscriptionRecord[]> {
    await this.init();
    return Object.values(this.db.pushSubscriptions || {}).filter(s => s.participantId === participantId);
  }

  async listActivePushSubscriptionsForParticipant(participantId: string): Promise<ParticipantPushSubscriptionRecord[]> {
    const all = await this.listPushSubscriptionsForParticipant(participantId);
    return all.filter(s => s.active);
  }

  async markPushSubscriptionResult(
    id: string,
    result: { ok: boolean; expired?: boolean; error?: string }
  ): Promise<void> {
    const sub = this.db.pushSubscriptions?.[id];
    if (!sub) return;
    const nowIso = new Date().toISOString();
    if (result.ok) {
      sub.active = true;
      sub.failureCount = 0;
      sub.lastError = undefined;
      sub.lastSentAt = nowIso;
    } else if (result.expired) {
      sub.active = false;
      sub.lastError = result.error || 'Push subscription expired (410/404).';
    } else {
      sub.failureCount += 1;
      sub.lastError = result.error || 'Delivery error.';
      if (sub.failureCount >= 5) {
        sub.active = false;
      }
    }
    sub.updatedAt = nowIso;
    await this.persist();
  }

  // Scheduled Notifications (Idempotent persistence)
  findScheduledNotificationByKey(deliveryKey: string): ScheduledNotificationRecord | undefined {
    return (this.db.scheduledNotifications || []).find(n => n.deliveryKey === deliveryKey);
  }

  async upsertScheduledNotification(record: ScheduledNotificationRecord): Promise<ScheduledNotificationRecord> {
    await this.init();
    if (!this.db.scheduledNotifications) this.db.scheduledNotifications = [];
    const idx = this.db.scheduledNotifications.findIndex(n => n.deliveryKey === record.deliveryKey);
    if (idx >= 0) {
      this.db.scheduledNotifications[idx] = record;
    } else {
      this.db.scheduledNotifications.unshift(record);
      if (this.db.scheduledNotifications.length > 5000) {
        this.db.scheduledNotifications = this.db.scheduledNotifications.slice(0, 5000);
      }
    }
    await this.persist();
    return record;
  }

  listRetryableScheduledNotifications(nowMs: number): ScheduledNotificationRecord[] {
    return (this.db.scheduledNotifications || []).filter(n => {
      if (n.status !== 'failed') return false;
      if (n.attempts >= n.maxAttempts) return false;
      if (!n.nextRetryAt) return false;
      return Date.parse(n.nextRetryAt) <= nowMs;
    });
  }

  async listScheduledNotificationsForParticipant(participantId: string): Promise<ScheduledNotificationRecord[]> {
    await this.init();
    return (this.db.scheduledNotifications || [])
      .filter(n => n.participantId === participantId && n.status !== 'skipped')
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async markScheduledNotificationRead(participantId: string, notificationId: string): Promise<boolean> {
    await this.init();
    const item = (this.db.scheduledNotifications || []).find(
      n => n.id === notificationId && n.participantId === participantId
    );
    if (!item) return false;
    item.read = true;
    item.updatedAt = new Date().toISOString();
    await this.persist();
    return true;
  }

  async markAllScheduledNotificationsRead(participantId: string): Promise<number> {
    await this.init();
    let count = 0;
    const nowIso = new Date().toISOString();
    for (const item of this.db.scheduledNotifications || []) {
      if (item.participantId === participantId && !item.read) {
        item.read = true;
        item.updatedAt = nowIso;
        count += 1;
      }
    }
    if (count > 0) await this.persist();
    return count;
  }

  // Celebration Deliveries (Permanent Keepsake Inbox records)
  findCelebrationByKey(deliveryKey: string): CelebrationDelivery | undefined {
    return (this.db.celebrationDeliveries || []).find(c => c.deliveryKey === deliveryKey);
  }

  async upsertCelebrationDelivery(record: CelebrationDelivery): Promise<CelebrationDelivery> {
    await this.init();
    if (!this.db.celebrationDeliveries) this.db.celebrationDeliveries = [];
    const idx = this.db.celebrationDeliveries.findIndex(c => c.deliveryKey === record.deliveryKey);
    if (idx >= 0) {
      this.db.celebrationDeliveries[idx] = record;
    } else {
      this.db.celebrationDeliveries.unshift(record);
    }
    await this.persist();
    return record;
  }

  async listCelebrationsForParticipant(participantId: string): Promise<CelebrationDelivery[]> {
    await this.init();
    return (this.db.celebrationDeliveries || [])
      .filter(c => c.participantId === participantId)
      .sort((a, b) => Date.parse(b.deliveredAt) - Date.parse(a.deliveredAt));
  }

  async getCelebrationByIdForParticipant(id: string, participantId: string): Promise<CelebrationDelivery | null> {
    await this.init();
    const rec = (this.db.celebrationDeliveries || []).find(
      c => c.id === id && c.participantId === participantId
    );
    return rec || null;
  }

  async markCelebrationSeen(id: string, participantId: string): Promise<CelebrationDelivery | null> {
    const rec = await this.getCelebrationByIdForParticipant(id, participantId);
    if (!rec) return null;
    const nowIso = new Date().toISOString();
    rec.seenAt = rec.seenAt || nowIso;
    rec.readAt = rec.readAt || nowIso;
    await this.persist();
    return rec;
  }

  async markCelebrationRead(id: string, participantId: string, read: boolean): Promise<CelebrationDelivery | null> {
    const rec = await this.getCelebrationByIdForParticipant(id, participantId);
    if (!rec) return null;
    rec.readAt = read ? (rec.readAt || new Date().toISOString()) : undefined;
    await this.persist();
    return rec;
  }

  async toggleCelebrationSaved(id: string, participantId: string, saved?: boolean): Promise<CelebrationDelivery | null> {
    const rec = await this.getCelebrationByIdForParticipant(id, participantId);
    if (!rec) return null;
    rec.saved = typeof saved === 'boolean' ? saved : !rec.saved;
    await this.persist();
    return rec;
  }

  async incrementCelebrationShared(id: string, participantId: string): Promise<CelebrationDelivery | null> {
    const rec = await this.getCelebrationByIdForParticipant(id, participantId);
    if (!rec) return null;
    rec.sharedCount = (rec.sharedCount || 0) + 1;
    await this.persist();
    return rec;
  }

  // Goodwill Config, Templates, Versions & Pre-generated Personalised AI Messages
  async saveEventGoodwillConfig(
    eventId: string,
    input: Partial<GoodwillMessageConfig> & { note?: string },
    admin: { actorId: string; actorLabel: string }
  ): Promise<CountdownEvent> {
    await this.init();
    const event = this.resolveEventRecord(eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const nowIso = new Date().toISOString();
    const prev = event.goodwillConfig || getDefaultGoodwillConfig(event);
    const nextVersionNumber = (prev.versionNumber || 1) + 1;

    const validSources = new Set<GoodwillMessageSource>([
      'official-approved',
      'prepared-template',
      'ai-prepared',
    ]);
    const activeSource: GoodwillMessageSource =
      input.activeSource && validSources.has(input.activeSource) ? input.activeSource : prev.activeSource;
    const selectedTemplateId: GoodwillTemplateId =
      input.selectedTemplateId && Object.prototype.hasOwnProperty.call(GOODWILL_TEMPLATES, input.selectedTemplateId)
        ? input.selectedTemplateId
        : prev.selectedTemplateId;

    const archivedVersion = {
      versionId: `gwv-${crypto.randomBytes(5).toString('hex')}`,
      versionNumber: prev.versionNumber || 1,
      source: prev.activeSource,
      heading: prev.heading,
      greetingLine: prev.greetingLine,
      bodyParagraphs: [...prev.bodyParagraphs],
      branding: { ...prev.branding },
      savedAt: nowIso,
      savedBy: admin.actorLabel,
      note: input.note ? sanitizePlainText(input.note, 140) : 'Archived before update',
    };

    const nextConfig: GoodwillMessageConfig = {
      enabled: input.enabled ?? prev.enabled,
      activeSource,
      approvalStatus: input.approvalStatus === 'draft' ? 'draft' : 'approved',
      selectedTemplateId,
      heading: sanitizeGoodwillText(input.heading ?? prev.heading, 140) || prev.heading,
      greetingLine: sanitizeGoodwillText(input.greetingLine ?? prev.greetingLine, 160) || prev.greetingLine,
      bodyParagraphs: Array.isArray(input.bodyParagraphs)
        ? input.bodyParagraphs.map(p => sanitizeGoodwillText(p, 1000)).filter(Boolean).slice(0, 6)
        : prev.bodyParagraphs,
      branding: {
        brandName: sanitizeGoodwillText(input.branding?.brandName ?? prev.branding.brandName, 80) || 'A Year of Us',
        brandSubtitle: sanitizeGoodwillText(input.branding?.brandSubtitle ?? prev.branding.brandSubtitle, 100),
        signature: sanitizeGoodwillText(input.branding?.signature ?? prev.branding.signature, 120),
        accentColor: sanitizePlainText(input.branding?.accentColor ?? prev.branding.accentColor ?? '#e2bc72', 24),
        badgeText: sanitizeGoodwillText(input.branding?.badgeText ?? prev.branding.badgeText, 40),
      },
      allowAiPersonalization: input.allowAiPersonalization ?? prev.allowAiPersonalization,
      aiPromptContext: sanitizeGoodwillText(input.aiPromptContext ?? prev.aiPromptContext ?? '', 600),
      reminderTemplates: input.reminderTemplates
        ? Object.fromEntries(
            Object.entries(input.reminderTemplates)
              .filter(([k]) => ['confirmation', '1d', '1h', '10m', '1m', 'arrival'].includes(k))
              .map(([k, v]) => [
                k,
                {
                  headline: sanitizeGoodwillText(v?.headline, 120),
                  body: sanitizeGoodwillText(v?.body, 320),
                },
              ])
          )
        : prev.reminderTemplates,
      versionNumber: nextVersionNumber,
      versions: [archivedVersion, ...(prev.versions || [])].slice(0, 20),
      updatedAt: nowIso,
      updatedBy: admin.actorLabel,
    };

    event.goodwillConfig = nextConfig;
    event.updatedAt = nowIso;
    this.appendAudit({
      actorId: admin.actorId,
      actorLabel: admin.actorLabel,
      action: 'goodwill.update',
      targetType: 'goodwill',
      targetId: event.id,
      summary: `Updated goodwill message for “${event.title}” (v${nextVersionNumber}, source: ${activeSource}).`,
    });
    await this.persist();
    return this.hydrateEventMetrics(event);
  }

  async restoreEventGoodwillVersion(
    eventId: string,
    versionId: string,
    admin: { actorId: string; actorLabel: string }
  ): Promise<CountdownEvent> {
    await this.init();
    const event = this.resolveEventRecord(eventId);
    if (!event || !event.goodwillConfig) {
      const err = new Error('Event goodwill configuration not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    const target = event.goodwillConfig.versions.find(v => v.versionId === versionId);
    if (!target) {
      const err = new Error('Goodwill version not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    return this.saveEventGoodwillConfig(
      event.id,
      {
        activeSource: target.source,
        heading: target.heading,
        greetingLine: target.greetingLine,
        bodyParagraphs: target.bodyParagraphs,
        branding: target.branding,
        approvalStatus: 'approved',
        note: `Restored from v${target.versionNumber}`,
      },
      admin
    );
  }

  async saveMemberPreparedPersonalGoodwill(
    eventId: string,
    participantId: string,
    prepared: PreparedPersonalGoodwill
  ): Promise<void> {
    await this.init();
    const event = this.resolveEventRecord(eventId);
    if (!event) return;
    const rec = this.db.members[event.id]?.[participantId];
    if (!rec) return;
    rec.preparedPersonalMessage = prepared;
    rec.updatedAt = new Date().toISOString();
    await this.persist();
  }

  // Operational Errors & Admin Monitoring (real records only)
  async recordOperationalError(entry: Omit<OperationalErrorRecord, 'id' | 'createdAt'>): Promise<OperationalErrorRecord> {
    await this.init();
    if (!this.db.operationalErrors) this.db.operationalErrors = [];
    const rec: OperationalErrorRecord = {
      id: `err-${crypto.randomBytes(5).toString('hex')}`,
      scope: entry.scope,
      severity: entry.severity,
      eventId: entry.eventId,
      participantId: entry.participantId,
      message: sanitizePlainText(entry.message, 300),
      details: entry.details ? sanitizePlainText(entry.details, 600) : undefined,
      createdAt: new Date().toISOString(),
    };
    this.db.operationalErrors.unshift(rec);
    if (this.db.operationalErrors.length > 200) {
      this.db.operationalErrors = this.db.operationalErrors.slice(0, 200);
    }
    await this.persist();
    return rec;
  }

  async getAdminParticipants(eventId?: string) {
    await this.init();
    const events = eventId
      ? this.db.events.filter(e => e.id === eventId || e.slug === eventId)
      : this.db.events;
    const rows: Array<{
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
    }> = [];
    const nowMs = Date.now();
    for (const ev of events) {
      for (const m of Object.values(this.db.members[ev.id] || {})) {
        const tz = m.timeZone || ev.timeZone || 'UTC';
        const arrival = computeParticipantArrivalUtcMs(ev, tz, nowMs);
        const subs = Object.values(this.db.pushSubscriptions || {}).filter(
          s => s.participantId === m.participantId && s.active
        );
        rows.push({
          eventId: ev.id,
          eventTitle: ev.title,
          timingMode: ev.timingMode,
          participantId: m.participantId,
          displayName: m.displayName,
          timeZone: arrival.effectiveTimeZone,
          arrivalUtc: m.arrivalUtc || arrival.arrivalUtc,
          status: m.status || (m.celebrationDeliveredAt ? 'celebrated' : 'active'),
          isAuthenticated: Boolean(m.isAuthenticated || m.authUid),
          notificationsEnabled: m.notificationsEnabled !== false,
          pushSubscriptionCount: subs.length,
          hasPreparedAiMessage: Boolean(m.preparedPersonalMessage),
          celebrationDeliveredAt: m.celebrationDeliveredAt,
          joinedAt: m.joinedAt,
          updatedAt: m.updatedAt,
        });
      }
    }
    rows.sort((a, b) => Date.parse(b.joinedAt) - Date.parse(a.joinedAt));
    return rows;
  }

  async getAdminDeliveryMonitor() {
    await this.init();
    const notifications = this.db.scheduledNotifications || [];
    const celebrations = this.db.celebrationDeliveries || [];
    const pushSubs = Object.values(this.db.pushSubscriptions || {});
    const errors = this.db.operationalErrors || [];
    return {
      counts: {
        totalNotifications: notifications.length,
        deliveredNotifications: notifications.filter(n => n.status === 'delivered' || n.status === 'sent').length,
        failedNotifications: notifications.filter(n => n.status === 'failed').length,
        deferredNotifications: notifications.filter(n => n.status === 'deferred-quiet-hours').length,
        expiredNotifications: notifications.filter(n => n.status === 'expired').length,
        skippedNotifications: notifications.filter(n => n.status === 'skipped').length,
        totalCelebrations: celebrations.length,
        unseenCelebrations: celebrations.filter(c => !c.seenAt).length,
        savedCelebrations: celebrations.filter(c => c.saved).length,
        activePushSubscriptions: pushSubs.filter(s => s.active).length,
        expiredPushSubscriptions: pushSubs.filter(s => !s.active).length,
        operationalErrorCount: errors.length,
      },
      notifications: notifications.slice(0, 100),
      celebrations: celebrations.slice(0, 100),
      errors: errors.slice(0, 50),
    };
  }

  async queueNotificationRetry(
    notificationId: string,
    admin: { actorId: string; actorLabel: string }
  ): Promise<ScheduledNotificationRecord> {
    await this.init();
    const rec = (this.db.scheduledNotifications || []).find(n => n.id === notificationId);
    if (!rec) {
      const err = new Error('Notification record not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    rec.status = 'failed';
    rec.attempts = Math.min(rec.attempts, rec.maxAttempts - 1);
    rec.nextRetryAt = new Date().toISOString();
    rec.updatedAt = new Date().toISOString();
    this.appendAudit({
      actorId: admin.actorId,
      actorLabel: admin.actorLabel,
      action: 'scheduler.retry',
      targetType: 'scheduler',
      targetId: notificationId,
      summary: `Queued retry for ${rec.milestone} notification to ${rec.participantId}.`,
    });
    await this.persist();
    return rec;
  }
}
