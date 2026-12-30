import type {
  CountdownCategory,
  CountdownEvent,
  CountdownListQuery,
  CountdownMetrics,
} from '../../types/countdown';
import { computeCountdownSnapshot, DEFAULT_MILESTONES } from './countdownEngine';

export function createEmptyCountdownMetrics(): CountdownMetrics {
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

export function buildInitialGeneralEvents(nowIso = '2026-01-01T00:00:00.000Z'): CountdownEvent[] {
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
      wishPrompt: 'Share a hope, promise, or thank-you for 2027…',
      story: {
        purpose: 'Global New Year Gathering',
        intro: 'Every timezone, one shared horizon as midnight travels around the world.',
        welcomeMessage:
          'Before midnight reaches your skyline, pause with friends and family to reflect on what carried you through the year.',
        journeyMessages: [
          'Across the world, lanterns, bells, and warm tables are getting ready for the final evening.',
          'Write down one intention you want to remember when the new year settles in.',
        ],
        encouragementMessages: [
          'The final hours are here—gather close, call someone you love, and step onto the stage together.',
        ],
        finalAnticipationMessage:
          'Moments away from midnight. Breathe in the stillness before the first chime of 2027.',
        completionStory:
          'Happy New Year 2027! Across every continent and timezone, a fresh chapter has begun. May the year ahead bring deep peace, courageous beginnings, steady health, and unforgettable memories with the people who mean the most to you.',
        postEventMessage:
          'The first hours of 2027 are unfolding. Read the wishes left by others around the world and save your favourite reflections into your Memory Library.',
        approvalStatus: 'approved',
        translations: {
          es: {
            locale: 'es',
            label: 'Español',
            welcomeMessage: 'Antes de la medianoche, comparte tu deseo para el nuevo año junto a quienes más quieres.',
            finalAnticipationMessage: 'Faltan pocos minutos para la medianoche. Prepárate para recibir el 2027 juntos.',
            completionStory: '¡Feliz Año Nuevo 2027! Que este nuevo capítulo traiga paz, alegría y recuerdos inolvidables.',
            postEventMessage: 'Guarda tus recuerdos y deseos favoritos de esta celebración.',
          },
          fr: {
            locale: 'fr',
            label: 'Français',
            welcomeMessage: 'Avant minuit, partagez un vœu pour la nouvelle année avec vos proches.',
            finalAnticipationMessage: 'Plus que quelques minutes avant minuit. Accueillons 2027 ensemble.',
            completionStory: 'Bonne Année 2027 ! Que ce nouveau chapitre vous apporte paix, lumière et moments précieux.',
            postEventMessage: 'Conservez vos plus beaux souvenirs et messages de cette soirée.',
          },
        },
        versions: [],
        updatedAt: nowIso,
        updatedBy: 'A Year of Us Editorial',
      },
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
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
      metrics: createEmptyCountdownMetrics(),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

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

function coerceIsoTimestamp(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

function defaultThemeForCategory(category: CountdownCategory): CountdownEvent['visual']['themeId'] {
  switch (category) {
    case 'national':
      return 'independence';
    case 'cultural':
      return 'cultural';
    case 'seasonal':
      return 'seasonal';
    case 'worldwide':
      return 'new-year';
    default:
      return 'personal-evergreen';
  }
}

/**
 * Normalizes a partial API or Firestore countdown document into a complete, crash-safe CountdownEvent.
 */
export function normalizeCountdownEvent(raw: unknown, fallbackId?: string): CountdownEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : fallbackId || '';
  const title = typeof r.title === 'string' ? r.title.trim() : '';
  const targetUtc = typeof r.targetUtc === 'string' && r.targetUtc.trim() ? r.targetUtc.trim() : '';
  if (!id || !title || !targetUtc) return null;

  const nowIso = new Date().toISOString();
  const rawCategory = typeof r.category === 'string' ? r.category : 'personal';
  const category: CountdownCategory = VALID_CATEGORIES.has(rawCategory as CountdownCategory)
    ? (rawCategory as CountdownCategory)
    : 'personal';
  const kind: CountdownEvent['kind'] = r.kind === 'general' ? 'general' : 'personal';
  const privacy: CountdownEvent['privacy'] =
    r.privacy === 'private' || r.privacy === 'unlisted' || r.privacy === 'public'
      ? r.privacy
      : 'private';
  const lifecycleStatus: CountdownEvent['lifecycleStatus'] =
    r.lifecycleStatus === 'draft' || r.lifecycleStatus === 'archived' || r.lifecycleStatus === 'published'
      ? r.lifecycleStatus
      : 'published';
  const timingMode: CountdownEvent['timingMode'] =
    r.timingMode === 'fixed-global' ||
    r.timingMode === 'local-time' ||
    r.timingMode === 'selected-location' ||
    r.timingMode === 'multi-day' ||
    r.timingMode === 'recurring'
      ? r.timingMode
      : 'selected-location';

  const rawVisual = (r.visual && typeof r.visual === 'object' ? r.visual : {}) as Record<string, unknown>;
  const defaultTheme = defaultThemeForCategory(category);
  const rawAudio = (r.audio && typeof r.audio === 'object' ? r.audio : {}) as Record<string, unknown>;
  const rawPart = (r.participation && typeof r.participation === 'object' ? r.participation : {}) as Record<
    string,
    unknown
  >;
  const rawAfter = (r.afterglow && typeof r.afterglow === 'object' ? r.afterglow : {}) as Record<string, unknown>;
  const rawMetrics = (r.metrics && typeof r.metrics === 'object' ? r.metrics : {}) as Record<string, unknown>;

  const safeNum = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

  return {
    id,
    slug: typeof r.slug === 'string' && r.slug.trim() ? r.slug.trim() : id,
    kind,
    title,
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : '',
    description: typeof r.description === 'string' ? r.description : typeof r.subtitle === 'string' ? r.subtitle : '',
    category,
    regions: Array.isArray(r.regions) && r.regions.length > 0
      ? r.regions.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : ['GLOBAL'],
    countryCode: typeof r.countryCode === 'string' ? r.countryCode : undefined,
    locationLabel: typeof r.locationLabel === 'string' && r.locationLabel.trim() ? r.locationLabel : 'Global',
    timingMode,
    targetUtc,
    endUtc: typeof r.endUtc === 'string' ? r.endUtc : undefined,
    wallClock:
      r.wallClock && typeof r.wallClock === 'object'
        ? (r.wallClock as CountdownEvent['wallClock'])
        : undefined,
    timeZone: typeof r.timeZone === 'string' && r.timeZone.trim() ? r.timeZone : 'UTC',
    allowTimezoneSwitch: typeof r.allowTimezoneSwitch === 'boolean' ? r.allowTimezoneSwitch : true,
    recurrence: r.recurrence === 'annual' ? 'annual' : 'none',
    privacy,
    lifecycleStatus,
    featured: Boolean(r.featured),
    featuredOrder: typeof r.featuredOrder === 'number' ? r.featuredOrder : undefined,
    ownerId: typeof r.ownerId === 'string' ? r.ownerId : 'system-ayearofus',
    ownerDisplayName:
      typeof r.ownerDisplayName === 'string' && r.ownerDisplayName.trim()
        ? r.ownerDisplayName
        : 'A Year of Us Community',
    personalMessage: typeof r.personalMessage === 'string' ? r.personalMessage : undefined,
    wishPrompt: typeof r.wishPrompt === 'string' ? r.wishPrompt : undefined,
    passcodeProtected: Boolean(r.passcodeProtected),
    preferredPresetId: typeof r.preferredPresetId === 'string' ? r.preferredPresetId : undefined,
    preferredAnimationId: typeof r.preferredAnimationId === 'string' ? r.preferredAnimationId : undefined,
    story: r.story && typeof r.story === 'object' ? (r.story as CountdownEvent['story']) : undefined,
    visual: {
      themeId:
        typeof rawVisual.themeId === 'string'
          ? (rawVisual.themeId as CountdownEvent['visual']['themeId'])
          : defaultTheme,
      artworkPreset:
        typeof rawVisual.artworkPreset === 'string'
          ? (rawVisual.artworkPreset as CountdownEvent['visual']['artworkPreset'])
          : undefined,
      coverImageUrl: typeof rawVisual.coverImageUrl === 'string' ? rawVisual.coverImageUrl : undefined,
      backgroundVideoUrl:
        typeof rawVisual.backgroundVideoUrl === 'string' ? rawVisual.backgroundVideoUrl : undefined,
      accentColor: typeof rawVisual.accentColor === 'string' ? rawVisual.accentColor : undefined,
      typography:
        rawVisual.typography === 'modern-sans' || rawVisual.typography === 'monumental'
          ? rawVisual.typography
          : 'editorial-serif',
      countdownStyle:
        rawVisual.countdownStyle === 'cinematic-split' || rawVisual.countdownStyle === 'minimal-line'
          ? rawVisual.countdownStyle
          : 'classic-grid',
      particleStyle:
        typeof rawVisual.particleStyle === 'string'
          ? (rawVisual.particleStyle as CountdownEvent['visual']['particleStyle'])
          : 'gold-motes',
      enableParallax: typeof rawVisual.enableParallax === 'boolean' ? rawVisual.enableParallax : true,
    },
    audio: {
      ambientTrackId: typeof rawAudio.ambientTrackId === 'string' ? rawAudio.ambientTrackId : undefined,
      finalCountdownTrackId:
        typeof rawAudio.finalCountdownTrackId === 'string' ? rawAudio.finalCountdownTrackId : undefined,
      celebrationTrackId:
        typeof rawAudio.celebrationTrackId === 'string' ? rawAudio.celebrationTrackId : undefined,
      arrivalSfxId: typeof rawAudio.arrivalSfxId === 'string' ? rawAudio.arrivalSfxId : undefined,
      defaultVolume:
        typeof rawAudio.defaultVolume === 'number' && Number.isFinite(rawAudio.defaultVolume)
          ? rawAudio.defaultVolume
          : 0.45,
      silentByDefault: typeof rawAudio.silentByDefault === 'boolean' ? rawAudio.silentByDefault : true,
    },
    participation: {
      allowJoin: typeof rawPart.allowJoin === 'boolean' ? rawPart.allowJoin : true,
      allowWishes: typeof rawPart.allowWishes === 'boolean' ? rawPart.allowWishes : true,
      wishModerationMode: rawPart.wishModerationMode === 'pre-moderated' ? 'pre-moderated' : 'auto-filter',
      allowReactions: typeof rawPart.allowReactions === 'boolean' ? rawPart.allowReactions : true,
      allowCountryRepresentation:
        typeof rawPart.allowCountryRepresentation === 'boolean' ? rawPart.allowCountryRepresentation : true,
      showParticipantList:
        typeof rawPart.showParticipantList === 'boolean' ? rawPart.showParticipantList : true,
    },
    afterglow: {
      durationHours:
        typeof rawAfter.durationHours === 'number' && Number.isFinite(rawAfter.durationHours)
          ? rawAfter.durationHours
          : 48,
      greetingHeadline:
        typeof rawAfter.greetingHeadline === 'string' && rawAfter.greetingHeadline
          ? rawAfter.greetingHeadline
          : title,
      celebrationMessage: typeof rawAfter.celebrationMessage === 'string' ? rawAfter.celebrationMessage : '',
      thankYouMessage: typeof rawAfter.thankYouMessage === 'string' ? rawAfter.thankYouMessage : '',
      allowMemoryPreservation:
        typeof rawAfter.allowMemoryPreservation === 'boolean' ? rawAfter.allowMemoryPreservation : true,
      showNextCelebrations:
        typeof rawAfter.showNextCelebrations === 'boolean' ? rawAfter.showNextCelebrations : true,
    },
    milestones: Array.isArray(r.milestones)
      ? (r.milestones as CountdownEvent['milestones'])
      : [...DEFAULT_MILESTONES],
    milestoneMessages: Array.isArray(r.milestoneMessages)
      ? (r.milestoneMessages as CountdownEvent['milestoneMessages'])
      : [],
    encouragementCategory:
      typeof r.encouragementCategory === 'string'
        ? (r.encouragementCategory as CountdownEvent['encouragementCategory'])
        : 'celebration',
    metrics: {
      verifiedParticipants: safeNum(rawMetrics.verifiedParticipants),
      activeMembers: safeNum(rawMetrics.activeMembers),
      liveViewers: safeNum(rawMetrics.liveViewers),
      wishCount: safeNum(rawMetrics.wishCount),
      reactionCount: safeNum(rawMetrics.reactionCount),
      shareCount: safeNum(rawMetrics.shareCount),
      impressions: safeNum(rawMetrics.impressions),
      visits: safeNum(rawMetrics.visits),
      stageVisits: safeNum(rawMetrics.stageVisits),
      completions: safeNum(rawMetrics.completions),
    },
    createdAt: coerceIsoTimestamp(r.createdAt, nowIso),
    updatedAt: coerceIsoTimestamp(r.updatedAt, nowIso),
  };
}

/**
 * Shared public-enforcing filter, sort, and pagination engine for countdown catalogs.
 */
export function queryCountdownEvents(
  sourceEvents: CountdownEvent[],
  query: CountdownListQuery = {},
  options: {
    nowMs?: number;
    viewerTimeZone?: string;
    allowNonPublic?: (ev: CountdownEvent) => boolean;
  } = {}
): {
  events: CountdownEvent[];
  total: number;
  page: number;
  pageSize: number;
} {
  const nowMs = options.nowMs ?? Date.now();
  const search = (query.search || '').trim().toLowerCase();
  const category = query.category && query.category !== 'all' ? query.category : null;
  const region = query.region && query.region !== 'ALL' ? query.region.toUpperCase() : null;
  const kind = query.kind && query.kind !== 'all' ? query.kind : null;
  const dateFilter = query.dateFilter || 'all';
  const sort = query.sort || 'featured';
  const page = Math.max(1, Math.floor(query.page || 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(query.pageSize || 24)));

  const filtered = sourceEvents.filter(ev => {
    // Enforce public visibility by default unless caller explicitly authorizes non-public visibility
    if (ev.privacy !== 'public' || ev.lifecycleStatus !== 'published') {
      if (!options.allowNonPublic || !options.allowNonPublic(ev)) {
        return false;
      }
    }
    if (kind && ev.kind !== kind) return false;
    if (category && ev.category !== category) return false;
    if (region) {
      const regions = (ev.regions || ['GLOBAL']).map(r => r.toUpperCase());
      if (!regions.includes(region) && !regions.includes('GLOBAL')) return false;
    }
    if (search) {
      const haystack = `${ev.title} ${ev.subtitle || ''} ${ev.description || ''} ${ev.locationLabel || ''} ${ev.category} ${ev.ownerDisplayName || ''}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    if (dateFilter !== 'all') {
      const snap = computeCountdownSnapshot(ev, nowMs, options.viewerTimeZone);
      if (dateFilter === 'live') return snap.runtimeStatus === 'live';
      if (dateFilter === 'celebrated') return snap.runtimeStatus === 'celebrated';
      if (dateFilter === 'upcoming') return snap.runtimeStatus === 'upcoming';
      if (dateFilter === 'today') return snap.runtimeStatus === 'upcoming' && snap.remainingMs <= 86400 * 1000;
      if (dateFilter === 'week') return snap.runtimeStatus === 'upcoming' && snap.remainingMs <= 7 * 86400 * 1000;
      if (dateFilter === 'month') return snap.runtimeStatus === 'upcoming' && snap.remainingMs <= 31 * 86400 * 1000;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === 'popular') {
      const scoreB =
        (b.metrics?.verifiedParticipants || 0) * 5 +
        (b.metrics?.wishCount || 0) * 2 +
        (b.metrics?.shareCount || 0);
      const scoreA =
        (a.metrics?.verifiedParticipants || 0) * 5 +
        (a.metrics?.wishCount || 0) * 2 +
        (a.metrics?.shareCount || 0);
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
    const snapA = computeCountdownSnapshot(a, nowMs, options.viewerTimeZone);
    const snapB = computeCountdownSnapshot(b, nowMs, options.viewerTimeZone);
    return (snapA.remainingMs || Number.MAX_SAFE_INTEGER) - (snapB.remainingMs || Number.MAX_SAFE_INTEGER);
  });

  const total = sorted.length;
  const start = (page - 1) * pageSize;
  return {
    events: sorted.slice(start, start + pageSize),
    total,
    page,
    pageSize,
  };
}
