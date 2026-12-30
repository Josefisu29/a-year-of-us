export type CountdownTimingMode =
  | 'fixed-global'
  | 'local-time'
  | 'selected-location'
  | 'multi-day'
  | 'recurring';

export type CountdownCategory =
  | 'worldwide'
  | 'national'
  | 'cultural'
  | 'religious'
  | 'seasonal'
  | 'personal'
  | 'community'
  | 'entertainment'
  | 'user-public';

export type CountdownPrivacy = 'private' | 'unlisted' | 'public';

export type CountdownLifecycleStatus = 'draft' | 'published' | 'archived';

export type CountdownRuntimeStatus = 'upcoming' | 'live' | 'celebrated' | 'archived';

export type CountdownStage =
  | 'distant'
  | 'approaching'
  | 'final-day'
  | 'final-hour'
  | 'final-ten-minutes'
  | 'final-minute'
  | 'final-ten-seconds'
  | 'arrival'
  | 'live'
  | 'afterglow'
  | 'completed';

export type CelebrationMode =
  | 'immersive'
  | 'classic'
  | 'minimal'
  | 'together'
  | 'ambient'
  | 'fullscreen';

export type CountdownThemeId =
  | 'new-year'
  | 'christmas'
  | 'valentines'
  | 'independence'
  | 'cultural'
  | 'seasonal'
  | 'personal-gold'
  | 'personal-evergreen'
  | 'personal-midnight'
  | 'personal-rose'
  | 'dawn-lilac';

export type CountdownParticleStyle =
  | 'none'
  | 'fireworks'
  | 'snowfall'
  | 'petals'
  | 'lanterns'
  | 'gold-motes';

export type CountdownArtworkPreset =
  | 'new-year-midnight'
  | 'christmas-hearth'
  | 'valentines-petals'
  | 'independence-heritage'
  | 'cultural-lanterns'
  | 'seasonal-solstice'
  | 'personal-botanical'
  | 'personal-champagne';

export type MilestoneKey =
  | '30d'
  | '14d'
  | '7d'
  | '3d'
  | '1d'
  | '12h'
  | '6h'
  | '1h'
  | '30m'
  | '10m'
  | '1m'
  | 'arrival'
  | 'post-event';

export type EncouragementCategory =
  | 'hope'
  | 'gratitude'
  | 'encouragement'
  | 'excitement'
  | 'reflection'
  | 'celebration'
  | 'love'
  | 'friendship'
  | 'new-beginnings';

export interface CountdownMetrics {
  verifiedParticipants: number;
  activeMembers: number;
  liveViewers: number;
  wishCount: number;
  reactionCount: number;
  shareCount: number;
  impressions: number;
  visits: number;
  stageVisits: number;
  completions: number;
}

export interface CountdownMilestoneMessage {
  milestone: MilestoneKey;
  headline: string;
  body: string;
}

export interface CountdownVisualConfig {
  themeId: CountdownThemeId;
  artworkPreset?: CountdownArtworkPreset;
  coverImageUrl?: string;
  backgroundVideoUrl?: string;
  accentColor?: string;
  typography: 'editorial-serif' | 'modern-sans' | 'monumental';
  countdownStyle: 'classic-grid' | 'cinematic-split' | 'minimal-line';
  particleStyle: CountdownParticleStyle;
  enableParallax: boolean;
}

export interface CountdownAudioConfig {
  ambientTrackId?: string;
  finalCountdownTrackId?: string;
  celebrationTrackId?: string;
  arrivalSfxId?: string;
  defaultVolume: number;
  silentByDefault: boolean;
}

export interface CountdownParticipationConfig {
  allowJoin: boolean;
  allowWishes: boolean;
  wishModerationMode: 'auto-filter' | 'pre-moderated';
  allowReactions: boolean;
  allowCountryRepresentation: boolean;
  showParticipantList: boolean;
}

export interface CountdownAfterglowConfig {
  durationHours: number;
  greetingHeadline: string;
  celebrationMessage: string;
  thankYouMessage: string;
  allowMemoryPreservation: boolean;
  showNextCelebrations: boolean;
}

export interface CountdownStoryTranslation {
  locale: string;
  label: string;
  welcomeMessage?: string;
  finalAnticipationMessage?: string;
  completionStory?: string;
  postEventMessage?: string;
}

export interface CountdownStoryVersion {
  versionId: string;
  savedAt: string;
  savedBy: string;
  note?: string;
  purpose: string;
  intro: string;
  welcomeMessage: string;
  journeyMessages: string[];
  encouragementMessages: string[];
  finalAnticipationMessage: string;
  completionStory: string;
  postEventMessage: string;
}

export interface CountdownStoryProfile {
  purpose: string;
  intro: string;
  welcomeMessage: string;
  journeyMessages: string[];
  encouragementMessages: string[];
  finalAnticipationMessage: string;
  completionStory: string;
  postEventMessage: string;
  approvalStatus: 'draft' | 'approved';
  scheduledReleaseIso?: string;
  translations?: Record<string, CountdownStoryTranslation>;
  versions?: CountdownStoryVersion[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface CountdownGroup {
  id: string;
  eventId: string;
  name: string;
  description?: string;
  ownerId: string;
  ownerDisplayName: string;
  joinCode: string;
  memberCount: number;
  createdAt: string;
}

export interface CountdownEvent {
  id: string;
  slug: string;
  kind: 'general' | 'personal';
  title: string;
  subtitle: string;
  description: string;
  category: CountdownCategory;
  regions: string[]; // e.g., ['GLOBAL'], ['NG'], ['GB', 'US']
  countryCode?: string;
  locationLabel: string;
  timingMode: CountdownTimingMode;
  /** Canonical ISO UTC timestamp for fixed-global / multi-day start */
  targetUtc: string;
  /** Optional ISO UTC timestamp for multi-day end */
  endUtc?: string;
  /** Wall-clock anchor for local-time / selected-location / recurring modes */
  wallClock?: {
    month: number; // 1..12
    day: number; // 1..31
    hour: number; // 0..23
    minute: number; // 0..59
    second?: number;
    year?: number; // omitted or starting year for recurring
  };
  /** Valid IANA timezone identifier (e.g., 'Africa/Lagos', 'UTC', 'America/New_York') */
  timeZone: string;
  allowTimezoneSwitch?: boolean;
  recurrence: 'none' | 'annual';
  privacy: CountdownPrivacy;
  lifecycleStatus: CountdownLifecycleStatus;
  featured: boolean;
  featuredOrder?: number;
  ownerId: string;
  ownerDisplayName: string;
  personalMessage?: string;
  wishPrompt?: string;
  passcodeProtected?: boolean;
  preferredPresetId?: string;
  preferredAnimationId?: string;
  story?: CountdownStoryProfile;
  visual: CountdownVisualConfig;
  audio: CountdownAudioConfig;
  participation: CountdownParticipationConfig;
  afterglow: CountdownAfterglowConfig;
  milestones: MilestoneKey[];
  milestoneMessages: CountdownMilestoneMessage[];
  encouragementCategory: EncouragementCategory;
  metrics: CountdownMetrics;
  createdAt: string;
  updatedAt: string;
}

export interface CountdownMemberRecord {
  eventId: string;
  participantId: string;
  displayName: string;
  showDisplayName: boolean;
  countryCode?: string;
  notificationsEnabled: boolean;
  joinedAt: string;
  updatedAt: string;
}

export interface CountdownWish {
  id: string;
  eventId: string;
  authorId: string;
  authorName: string;
  countryCode?: string;
  message: string;
  groupScope?: 'global' | 'group';
  groupId?: string;
  moderationStatus: 'approved' | 'pending' | 'hidden' | 'removed';
  reactionCounts: Record<string, number>;
  reactedByMe?: string[];
  reportCount: number;
  createdAt: string;
}

export interface CountdownWishReport {
  id: string;
  eventId: string;
  wishId: string;
  reporterId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface CountdownInvitation {
  token: string;
  eventId: string;
  createdBy: string;
  label: string;
  role: 'participant' | 'guest';
  maxUses?: number;
  uses: number;
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
}

export interface CountdownAuditLogEntry {
  id: string;
  actorId: string;
  actorLabel: string;
  action: string;
  targetType: 'event' | 'wish' | 'report' | 'invitation' | 'admin' | 'group' | 'story' | 'catalog';
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface CountdownNotificationPrefs {
  enabled: boolean;
  channels: {
    inApp: boolean;
    browserPush: boolean;
  };
  quietHoursEnabled: boolean;
  quietHoursStart: number; // 0..23 in user's timezone
  quietHoursEnd: number; // 0..23 in user's timezone
  frequency: 'all' | 'key-only' | 'arrival-only';
  personalizedMessages: boolean;
  timeZone: string;
  eventOverrides: Record<
    string,
    {
      enabled: boolean;
      milestones?: MilestoneKey[];
    }
  >;
}

export interface CountdownNotificationRecord {
  id: string;
  deliveryKey: string; // idempotent key: `${eventId}:${milestone}:${occurrenceKey}`
  eventId: string;
  eventTitle: string;
  milestone: MilestoneKey;
  headline: string;
  body: string;
  category: EncouragementCategory;
  channel: 'in-app' | 'browser-push';
  status: 'delivered' | 'deferred-quiet-hours' | 'failed';
  attempts: number;
  read: boolean;
  createdAt: string;
}

export interface CountdownSnapshot {
  eventId: string;
  isInvalidDate: boolean;
  stage: CountdownStage;
  runtimeStatus: CountdownRuntimeStatus;
  effectiveTimeZone: string;
  targetInstantMs: number;
  endInstantMs: number;
  afterglowEndsMs: number;
  nowMs: number;
  remainingMs: number;
  totalSecondsRemaining: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  progressPercent: number;
  occurrenceKey: string;
  targetDateFormatted: string;
  targetTimeFormatted: string;
}

export interface CountdownListQuery {
  search?: string;
  category?: CountdownCategory | 'all';
  region?: string;
  dateFilter?: 'all' | 'today' | 'week' | 'month' | 'upcoming' | 'live' | 'celebrated';
  sort?: 'featured' | 'upcoming' | 'popular' | 'newest';
  kind?: 'all' | 'general' | 'personal';
  page?: number;
  pageSize?: number;
}
