import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CountdownAuditLogEntry,
  CountdownCategory,
  CountdownEvent,
  CountdownInvitation,
  CountdownListQuery,
  CountdownMemberRecord,
  CountdownPrivacy,
  CountdownWish,
  CountdownWishReport,
} from '../src/types/countdown.ts';
import {
  computeCountdownSnapshot,
  DEFAULT_MILESTONES,
  isValidIanaTimeZone,
} from '../src/lib/countdowns/countdownEngine.ts';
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
]);
const VALID_TIMING_MODES = new Set([
  'fixed-global',
  'local-time',
  'selected-location',
  'multi-day',
  'recurring',
]);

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
  auditLogs: CountdownAuditLogEntry[];
  animationConfig?: PublishedAnimationConfig;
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

function emptyMetrics(): CountdownEvent['metrics'] {
  return {
    verifiedParticipants: 0,
    activeMembers: 0,
    liveViewers: 0,
    wishCount: 0,
    reactionCount: 0,
    shareCount: 0,
    impressions: 0,
    visits: 0,
    stageVisits: 0,
    completions: 0,
  };
}

function buildInitialGeneralEvents(nowIso: string): CountdownEvent[] {
  return [
    {
      id: 'gen-new-year-2027',
      slug: 'new-year-2027',
      kind: 'general',
      title: 'New Year 2027',
      subtitle: 'Welcome the midnight horizon together across every timezone',
      description:
        'Count down to midnight in your chosen city as fireworks illuminate the skyline. Join others around the world, share your hopes for 2027 on the wish wall, and step into the new year together.',
      category: 'worldwide',
      regions: ['GLOBAL', 'NG', 'GB', 'US', 'CA', 'AU', 'JP', 'ZA'],
      locationLabel: 'Global · Choose your midnight city',
      timingMode: 'selected-location',
      targetUtc: '2027-01-01T00:00:00.000Z',
      wallClock: { month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      timeZone: 'Africa/Lagos',
      allowTimezoneSwitch: true,
      recurrence: 'annual',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: true,
      featuredOrder: 1,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'new-year',
        artworkPreset: 'new-year-midnight',
        typography: 'editorial-serif',
        countdownStyle: 'cinematic-split',
        particleStyle: 'fireworks',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-midnight-confetti',
        finalCountdownTrackId: 'lic-first-light-toast',
        celebrationTrackId: 'lic-midnight-confetti',
        arrivalSfxId: 'sfx-birthday-chime',
        defaultVolume: 0.48,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 72,
        greetingHeadline: 'Happy New Year 2027!',
        celebrationMessage: 'May this new chapter carry peace, bold beginnings, and unforgettable moments with the people you cherish.',
        thankYouMessage: 'Thank you for counting down with A Year of Us. Preserve your wishes and explore the celebrations ahead.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: [...DEFAULT_MILESTONES],
      milestoneMessages: [
        {
          milestone: '1d',
          headline: 'One final sunrise before 2027',
          body: 'Leave a New Year wish on the community wall and invite your circle to count down the final evening.',
        },
        {
          milestone: '1h',
          headline: 'One hour until midnight',
          body: 'Switch to Immersive mode, raise a glass, and watch the final hour unfold together.',
        },
      ],
      encouragementCategory: 'new-beginnings',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-valentines-day',
      slug: 'valentines-day',
      kind: 'general',
      title: "Valentine's Day",
      subtitle: 'A celebration of devotion, tenderness, and the people who hold your heart',
      description:
        'Count down to February 14 in your local time with candlelit botanical visuals, romantic notes, and a shared wall of love and appreciation.',
      category: 'worldwide',
      regions: ['GLOBAL', 'NG', 'GB', 'US', 'CA', 'ZA', 'KE'],
      locationLabel: 'Your local midnight',
      timingMode: 'local-time',
      targetUtc: '2027-02-14T00:00:00.000Z',
      wallClock: { month: 2, day: 14, hour: 0, minute: 0, second: 0 },
      timeZone: 'UTC',
      allowTimezoneSwitch: true,
      recurrence: 'annual',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: true,
      featuredOrder: 2,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'valentines',
        artworkPreset: 'valentines-petals',
        typography: 'editorial-serif',
        countdownStyle: 'classic-grid',
        particleStyle: 'petals',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-letters-by-window',
        celebrationTrackId: 'lic-letters-by-window',
        arrivalSfxId: 'sfx-birthday-chime',
        defaultVolume: 0.45,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 48,
        greetingHeadline: "Happy Valentine's Day",
        celebrationMessage: 'Honouring every quiet gesture of love, friendship, and steadfast care.',
        thankYouMessage: 'Save a love note or appreciation card to your Memory Library to keep this day close.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: [...DEFAULT_MILESTONES],
      milestoneMessages: [],
      encouragementCategory: 'love',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-eid-al-fitr',
      slug: 'eid-al-fitr',
      kind: 'general',
      title: 'Eid al-Fitr Celebration',
      subtitle: 'Three days of gratitude, generosity, and joyful gathering',
      description:
        'A multi-day celebration honouring renewal, family hospitality, and community kindness. Note: regional moon-sighting dates may vary by community.',
      category: 'religious',
      regions: ['GLOBAL', 'NG', 'AE', 'GB', 'US', 'KE', 'ZA'],
      locationLabel: 'Regional observance · Multi-day',
      timingMode: 'multi-day',
      targetUtc: '2027-03-09T06:00:00.000Z',
      endUtc: '2027-03-11T21:00:00.000Z',
      timeZone: 'Africa/Lagos',
      allowTimezoneSwitch: true,
      recurrence: 'none',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: false,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'cultural',
        artworkPreset: 'cultural-lanterns',
        typography: 'editorial-serif',
        countdownStyle: 'classic-grid',
        particleStyle: 'lanterns',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-first-light-toast',
        defaultVolume: 0.45,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 72,
        greetingHeadline: 'Eid Mubarak!',
        celebrationMessage: 'Wishing peace, abundance, and warmth to every household celebrating together.',
        thankYouMessage: 'Preserve your Eid greetings and family photographs in your Memory Library.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: [...DEFAULT_MILESTONES],
      milestoneMessages: [],
      encouragementCategory: 'gratitude',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-easter-sunday',
      slug: 'easter-sunday',
      kind: 'general',
      title: 'Easter Sunday',
      subtitle: 'A luminous morning of hope, renewal, and family tables',
      description:
        'Gather in anticipation of Easter Sunday with reflective messages, joyful greetings, and shared wishes of peace.',
      category: 'religious',
      regions: ['GLOBAL', 'NG', 'GB', 'US', 'CA', 'ZA', 'GH'],
      locationLabel: 'Your local morning',
      timingMode: 'local-time',
      targetUtc: '2027-03-28T06:00:00.000Z',
      wallClock: { year: 2027, month: 3, day: 28, hour: 6, minute: 0, second: 0 },
      timeZone: 'UTC',
      allowTimezoneSwitch: true,
      recurrence: 'none',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: false,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'seasonal',
        artworkPreset: 'seasonal-solstice',
        typography: 'editorial-serif',
        countdownStyle: 'classic-grid',
        particleStyle: 'gold-motes',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-first-light-toast',
        defaultVolume: 0.45,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 48,
        greetingHeadline: 'Happy Easter!',
        celebrationMessage: 'May this day fill your home with quiet hope, grace, and renewed joy.',
        thankYouMessage: 'Share an Easter greeting card with friends and family.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: [...DEFAULT_MILESTONES],
      milestoneMessages: [],
      encouragementCategory: 'hope',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-nigeria-independence',
      slug: 'nigeria-independence-day',
      kind: 'general',
      title: 'Nigeria Independence Day',
      subtitle: 'Honouring heritage, resilience, and shared national pride',
      description:
        'Join Nigerians at home and across the diaspora counting down to October 1 in West Africa Time (Lagos), sharing tributes, stories, and hopes for the nation.',
      category: 'national',
      regions: ['NG', 'GLOBAL'],
      countryCode: 'NG',
      locationLabel: 'Lagos, Nigeria (WAT)',
      timingMode: 'selected-location',
      targetUtc: '2027-10-01T00:00:00.000Z',
      wallClock: { month: 10, day: 1, hour: 0, minute: 0, second: 0 },
      timeZone: 'Africa/Lagos',
      allowTimezoneSwitch: true,
      recurrence: 'annual',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: true,
      featuredOrder: 4,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'independence',
        artworkPreset: 'independence-heritage',
        typography: 'monumental',
        countdownStyle: 'cinematic-split',
        particleStyle: 'gold-motes',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-first-light-toast',
        arrivalSfxId: 'sfx-birthday-chime',
        defaultVolume: 0.5,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 48,
        greetingHeadline: 'Happy Independence Day, Nigeria!',
        celebrationMessage: 'Celebrating unity, creativity, culture, and the spirit of generations past and future.',
        thankYouMessage: 'Thank you for sharing your message of hope and pride.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: [...DEFAULT_MILESTONES],
      milestoneMessages: [],
      encouragementCategory: 'hope',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-christmas-day',
      slug: 'christmas-day',
      kind: 'general',
      title: 'Christmas Day',
      subtitle: 'Candlelit evenings, warm tables, and peace shared near and far',
      description:
        'Count down to Christmas morning in your local timezone surrounded by evergreen warmth, soft snowfall, festive music, and a wall of seasonal wishes.',
      category: 'worldwide',
      regions: ['GLOBAL', 'NG', 'GB', 'US', 'CA', 'AU', 'ZA', 'GH'],
      locationLabel: 'Your local midnight',
      timingMode: 'local-time',
      targetUtc: '2027-12-25T00:00:00.000Z',
      wallClock: { month: 12, day: 25, hour: 0, minute: 0, second: 0 },
      timeZone: 'UTC',
      allowTimezoneSwitch: true,
      recurrence: 'annual',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: true,
      featuredOrder: 3,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'christmas',
        artworkPreset: 'christmas-hearth',
        typography: 'editorial-serif',
        countdownStyle: 'cinematic-split',
        particleStyle: 'snowfall',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-letters-by-window',
        celebrationTrackId: 'lic-first-light-toast',
        arrivalSfxId: 'sfx-birthday-chime',
        defaultVolume: 0.45,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 72,
        greetingHeadline: 'Merry Christmas!',
        celebrationMessage: 'Wishing peace, laughter, and comforting warmth to you and everyone you love.',
        thankYouMessage: 'Create a Christmas keepsake card or save today’s favourite memory.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: [...DEFAULT_MILESTONES],
      milestoneMessages: [],
      encouragementCategory: 'celebration',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-summer-solstice',
      slug: 'summer-solstice',
      kind: 'general',
      title: 'June Solstice Moment',
      subtitle: 'A single astronomical instant shared across the entire planet',
      description:
        'A fixed-global countdown to the exact UTC astronomical solstice instant, marking the longest day in the Northern Hemisphere and winter solstice in the South.',
      category: 'seasonal',
      regions: ['GLOBAL'],
      locationLabel: 'Global Astronomical Instant (UTC)',
      timingMode: 'fixed-global',
      targetUtc: '2027-06-21T14:11:00.000Z',
      timeZone: 'UTC',
      allowTimezoneSwitch: false,
      recurrence: 'none',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: false,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Editorial',
      visual: {
        themeId: 'seasonal',
        artworkPreset: 'seasonal-solstice',
        typography: 'modern-sans',
        countdownStyle: 'minimal-line',
        particleStyle: 'gold-motes',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-first-light-toast',
        defaultVolume: 0.42,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 24,
        greetingHeadline: 'The Solstice Has Arrived',
        celebrationMessage: 'A turning point of light across both hemispheres.',
        thankYouMessage: 'Note a reflection for the season ahead.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: ['7d', '1d', '1h', '10m', 'arrival'],
      milestoneMessages: [],
      encouragementCategory: 'reflection',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gen-year-end-gratitude',
      slug: 'year-end-gratitude-night',
      kind: 'general',
      title: 'Year-End Gratitude Gathering',
      subtitle: 'Pause before midnight to name the people who carried you this year',
      description:
        'A community reflection evening on December 31—join from anywhere, post a thank-you wish, and bridge directly into the New Year celebration.',
      category: 'community',
      regions: ['GLOBAL', 'NG', 'GB', 'US'],
      locationLabel: 'Your local evening (8:00 PM)',
      timingMode: 'local-time',
      targetUtc: '2026-12-31T20:00:00.000Z',
      wallClock: { month: 12, day: 31, hour: 20, minute: 0, second: 0 },
      timeZone: 'UTC',
      allowTimezoneSwitch: true,
      recurrence: 'annual',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: false,
      ownerId: 'system-ayearofus',
      ownerDisplayName: 'A Year of Us Community',
      visual: {
        themeId: 'personal-evergreen',
        artworkPreset: 'personal-botanical',
        typography: 'editorial-serif',
        countdownStyle: 'classic-grid',
        particleStyle: 'gold-motes',
        enableParallax: true,
      },
      audio: {
        ambientTrackId: 'lic-letters-by-window',
        defaultVolume: 0.45,
        silentByDefault: true,
      },
      participation: {
        allowJoin: true,
        allowWishes: true,
        wishModerationMode: 'auto-filter',
        allowReactions: true,
        allowCountryRepresentation: true,
        showParticipantList: true,
      },
      afterglow: {
        durationHours: 24,
        greetingHeadline: 'Grateful for Every Moment',
        celebrationMessage: 'Thank you for naming the people and moments that defined your year.',
        thankYouMessage: 'Carry this warmth into the New Year countdown.',
        allowMemoryPreservation: true,
        showNextCelebrations: true,
      },
      milestones: ['3d', '1d', '1h', 'arrival'],
      milestoneMessages: [],
      encouragementCategory: 'gratitude',
      metrics: emptyMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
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
    auditLogs: [],
  };
  // Ephemeral in-memory live viewer presence map: eventId -> Map<viewerId, lastSeenMs>
  private readonly livePresence = new Map<string, Map<string, number>>();
  // In-memory active admin sessions: token -> { actorId, actorLabel, expiresAtMs }
  private readonly adminSessions = new Map<
    string,
    { actorId: string; actorLabel: string; expiresAtMs: number }
  >();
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
          auditLogs: parsed.auditLogs || [],
          animationConfig: parsed.animationConfig,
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
    const wishes = (this.db.wishes[event.id] || []).filter(w => w.moderationStatus === 'approved');
    const reactionCount = wishes.reduce(
      (sum, w) => sum + Object.values(w.reactionCounts || {}).reduce((a, b) => a + b, 0),
      0
    );
    return {
      ...event,
      metrics: {
        ...event.metrics,
        verifiedParticipants: members.length,
        activeMembers: members.length,
        liveViewers: this.countLiveViewers(event.id, nowMs),
        wishCount: wishes.length,
        reactionCount,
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

    const search = (query.search || '').trim().toLowerCase();
    const category = query.category && query.category !== 'all' ? query.category : null;
    const region = query.region && query.region !== 'ALL' ? query.region.toUpperCase() : null;
    const kind = query.kind && query.kind !== 'all' ? query.kind : null;
    const dateFilter = query.dateFilter || 'all';
    const sort = query.sort || 'featured';
    const page = Math.max(1, Math.floor(query.page || 1));
    const pageSize = Math.max(1, Math.min(50, Math.floor(query.pageSize || 24)));

    const visible = this.db.events
      .filter(ev => {
        const isOwner = this.isEventOwner(ev, context.participantId, context.ownerTokenMap?.[ev.id]);
        // Enforce strict privacy: private & unlisted events NEVER appear in public search/discovery
        if (ev.privacy !== 'public') {
          if (query.kind === 'personal' && (isOwner || context.isAdmin)) {
            return true;
          }
          return false;
        }
        if (ev.lifecycleStatus !== 'published') {
          return Boolean(context.isAdmin || isOwner);
        }
        return true;
      })
      .map(ev => this.hydrateEventMetrics(ev, nowMs))
      .filter(ev => {
        if (kind && ev.kind !== kind) return false;
        if (category && ev.category !== category) return false;
        if (region) {
          const regions = ev.regions.map(r => r.toUpperCase());
          if (!regions.includes(region) && !regions.includes('GLOBAL')) return false;
        }
        if (search) {
          const haystack = `${ev.title} ${ev.subtitle} ${ev.description} ${ev.locationLabel} ${ev.category} ${ev.ownerDisplayName}`.toLowerCase();
          if (!haystack.includes(search)) return false;
        }
        if (dateFilter !== 'all') {
          const snap = computeCountdownSnapshot(ev, nowMs, context.viewerTimeZone);
          if (dateFilter === 'live') return snap.runtimeStatus === 'live';
          if (dateFilter === 'celebrated') return snap.runtimeStatus === 'celebrated';
          if (dateFilter === 'upcoming') return snap.runtimeStatus === 'upcoming';
          if (dateFilter === 'today') return snap.runtimeStatus === 'upcoming' && snap.remainingMs <= 86400 * 1000;
          if (dateFilter === 'week') return snap.runtimeStatus === 'upcoming' && snap.remainingMs <= 7 * 86400 * 1000;
          if (dateFilter === 'month') return snap.runtimeStatus === 'upcoming' && snap.remainingMs <= 31 * 86400 * 1000;
        }
        return true;
      });

    visible.sort((a, b) => {
      if (sort === 'popular') {
        const scoreB = b.metrics.verifiedParticipants * 5 + b.metrics.wishCount * 2 + b.metrics.shareCount;
        const scoreA = a.metrics.verifiedParticipants * 5 + a.metrics.wishCount * 2 + a.metrics.shareCount;
        if (scoreB !== scoreA) return scoreB - scoreA;
      }
      if (sort === 'newest') {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (sort === 'featured') {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        if (a.featured && b.featured) {
          return (a.featuredOrder ?? 99) - (b.featuredOrder ?? 99);
        }
      }
      const snapA = computeCountdownSnapshot(a, nowMs, context.viewerTimeZone);
      const snapB = computeCountdownSnapshot(b, nowMs, context.viewerTimeZone);
      return (snapA.remainingMs || Number.MAX_SAFE_INTEGER) - (snapB.remainingMs || Number.MAX_SAFE_INTEGER);
    });

    const total = visible.length;
    const start = (page - 1) * pageSize;
    return {
      events: visible.slice(start, start + pageSize),
      total,
      page,
      pageSize,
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

  private isEventOwner(event: CountdownEvent, participantId?: string, ownerSecret?: string): boolean {
    if (ownerSecret && this.db.ownerSecrets[event.id]) {
      const expected = Buffer.from(this.db.ownerSecrets[event.id], 'hex');
      const actual = Buffer.from(sha256(ownerSecret), 'hex');
      if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
        return true;
      }
    }
    return Boolean(participantId && event.ownerId === participantId && event.kind === 'personal');
  }

  private hasValidInvite(eventId: string, inviteToken?: string): boolean {
    if (!inviteToken) return false;
    const inv = this.db.invitations[inviteToken];
    if (!inv || inv.eventId !== eventId || inv.revoked) return false;
    if (Date.parse(inv.expiresAt) < Date.now()) return false;
    if (typeof inv.maxUses === 'number' && inv.uses >= inv.maxUses) return false;
    return true;
  }

  canAccessEvent(
    event: CountdownEvent,
    context: {
      participantId?: string;
      ownerSecret?: string;
      inviteToken?: string;
      isAdmin?: boolean;
    }
  ): boolean {
    if (context.isAdmin) return true;
    if (this.isEventOwner(event, context.participantId, context.ownerSecret)) return true;
    if (event.lifecycleStatus !== 'published') return false;
    if (event.privacy === 'public' || event.privacy === 'unlisted') return true;
    // Private event requires membership or valid invite token
    if (context.participantId && this.db.members[event.id]?.[context.participantId]) return true;
    return this.hasValidInvite(event.id, context.inviteToken);
  }

  async getEventDetail(
    eventId: string,
    context: {
      participantId?: string;
      ownerSecret?: string;
      inviteToken?: string;
      isAdmin?: boolean;
    } = {}
  ): Promise<{
    event: CountdownEvent;
    joined: boolean;
    myMembership: CountdownMemberRecord | null;
    isOwner: boolean;
    countryBreakdown: { countryCode: string; count: number }[];
    recentParticipants: { displayName: string; countryCode?: string; joinedAt: string }[];
  } | null> {
    await this.init();
    if (!isValidSafeCountdownId(eventId)) return null;
    const found = this.db.events.find(e => e.id === eventId || e.slug === eventId);
    if (!found) return null;
    if (!this.canAccessEvent(found, context)) {
      const err = new Error('This countdown is private. Ask the host for an invitation link.');
      (err as { statusCode?: number }).statusCode = 403;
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

    const wallClockInput =
      payload.wallClock && typeof payload.wallClock === 'object'
        ? (payload.wallClock as CountdownEvent['wallClock'])
        : undefined;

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
      targetUtc: new Date(parsedTarget).toISOString(),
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
        ? (payload.milestones.filter((m): m is CountdownEvent['milestones'][number] => typeof m === 'string').slice(0, 10))
        : [...DEFAULT_MILESTONES],
      milestoneMessages: Array.isArray(payload.milestoneMessages)
        ? payload.milestoneMessages.slice(0, 10).map((m: Record<string, unknown>) => ({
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

    this.db.events.unshift(event);
    this.db.ownerSecrets[id] = sha256(ownerSecret);

    // Creator automatically joins their own personal countdown once (idempotent)
    if (kind === 'personal') {
      this.db.members[id] = {
        [context.participantId]: {
          eventId: id,
          participantId: context.participantId,
          displayName: event.ownerDisplayName,
          showDisplayName: true,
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
    if (typeof patch.targetUtc === 'string') {
      const ts = Date.parse(patch.targetUtc);
      if (!Number.isFinite(ts)) throw new Error('Invalid target date.');
      next.targetUtc = new Date(ts).toISOString();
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
    if (context.isAdmin && typeof patch.featured === 'boolean') {
      next.featured = patch.featured;
    }

    next.updatedAt = new Date().toISOString();
    this.db.events[idx] = next;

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
      notificationsEnabled?: boolean;
      inviteToken?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
    }
  ): Promise<{ event: CountdownEvent; membership: CountdownMemberRecord; alreadyJoined: boolean }> {
    await this.init();
    if (!isValidSafeCountdownId(params.participantId)) {
      throw new Error('Invalid participant identifier.');
    }
    const event = this.db.events.find(e => e.id === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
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
    const nowIso = new Date().toISOString();
    const safeName = sanitizePlainText(params.displayName, 60) || 'Community Member';
    const safeCountry =
      typeof params.countryCode === 'string' && /^[A-Z]{2}$/.test(params.countryCode.trim().toUpperCase())
        ? params.countryCode.trim().toUpperCase()
        : undefined;

    if (existing) {
      // Idempotent join: update display preferences without duplicating membership or incrementing count!
      const updated: CountdownMemberRecord = {
        ...existing,
        displayName: safeName,
        showDisplayName: params.showDisplayName ?? existing.showDisplayName,
        countryCode: safeCountry ?? existing.countryCode,
        notificationsEnabled: params.notificationsEnabled ?? existing.notificationsEnabled,
        updatedAt: nowIso,
      };
      this.db.members[eventId][params.participantId] = updated;
      await this.persist();
      return { event: this.hydrateEventMetrics(event), membership: updated, alreadyJoined: true };
    }

    // Consume invite use if joining via invite token
    if (params.inviteToken && this.hasValidInvite(eventId, params.inviteToken)) {
      this.db.invitations[params.inviteToken].uses += 1;
    }

    const membership: CountdownMemberRecord = {
      eventId,
      participantId: params.participantId,
      displayName: safeName,
      showDisplayName: params.showDisplayName !== false,
      countryCode: safeCountry,
      notificationsEnabled: params.notificationsEnabled !== false,
      joinedAt: nowIso,
      updatedAt: nowIso,
    };
    this.db.members[eventId][params.participantId] = membership;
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
    let map = this.livePresence.get(eventId);
    if (!map) {
      map = new Map();
      this.livePresence.set(eventId, map);
    }
    map.set(viewerId, Date.now());
    return this.countLiveViewers(eventId);
  }

  // ---------------------------------------------------------------------------
  // Wish Wall (Sanitization, Moderation, Reactions, Reporting & Pagination)
  // ---------------------------------------------------------------------------

  async listWishes(
    eventId: string,
    options: { page?: number; pageSize?: number; participantId?: string; includePending?: boolean } = {}
  ): Promise<{ wishes: CountdownWish[]; total: number; page: number; pageSize: number }> {
    await this.init();
    const all = this.db.wishes[eventId] || [];
    const visible = all.filter(w =>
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
      inviteToken?: string;
      ownerSecret?: string;
      isAdmin?: boolean;
    }
  ): Promise<CountdownWish> {
    await this.init();
    const event = this.db.events.find(e => e.id === eventId);
    if (!event) {
      const err = new Error('Countdown not found.');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (!event.participation.allowWishes) {
      const err = new Error('The wish wall is closed for this event.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }
    if (!this.canAccessEvent(event, params)) {
      const err = new Error('Invitation required to post a wish on this private countdown.');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const raw = typeof params.message === 'string' ? params.message.trim() : '';
    if (BLOCKED_WISH_PATTERNS.some(rx => rx.test(raw))) {
      throw new Error('Wishes cannot include scripts, links, or promotional spam.');
    }
    const cleanMessage = sanitizePlainText(raw, 280);
    if (cleanMessage.length < 3) {
      throw new Error('Please write at least 3 characters for your wish.');
    }
    const authorName = sanitizePlainText(params.authorName, 60) || 'A Well-Wisher';
    const countryCode =
      typeof params.countryCode === 'string' && /^[A-Z]{2}$/.test(params.countryCode.trim().toUpperCase())
        ? params.countryCode.trim().toUpperCase()
        : undefined;

    const wish: CountdownWish = {
      id: `wish-${crypto.randomBytes(6).toString('hex')}`,
      eventId,
      authorId: params.participantId,
      authorName,
      countryCode,
      message: cleanMessage,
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
}
