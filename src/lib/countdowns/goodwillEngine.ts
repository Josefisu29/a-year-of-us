import type {
  CelebrationDeliveryMessageSnapshot,
  CelebrationOccasionType,
  CountdownEvent,
  GoodwillMessageBranding,
  GoodwillMessageConfig,
  GoodwillTemplateId,
  PreparedPersonalGoodwill,
  ReminderTemplateEntry,
  ReminderTemplateMap,
  ScheduledNotificationMilestone,
} from '../../types/countdown';
import { getZonedParts, isValidIanaTimeZone } from './countdownEngine';

export interface GoodwillTemplateDefinition {
  id: GoodwillTemplateId;
  label: string;
  occasion: CelebrationOccasionType;
  heading: string;
  greetingLine: string;
  bodyParagraphs: string[];
  signature: string;
}

export const GOODWILL_TEMPLATES: Record<GoodwillTemplateId, GoodwillTemplateDefinition> = {
  'new-year-warm': {
    id: 'new-year-warm',
    label: 'New Year — Warm & Reflective',
    occasion: 'new-year',
    heading: 'Welcome to {{year}}',
    greetingLine: 'Happy New Year, {{participantName}}!',
    bodyParagraphs: [
      'As midnight arrives in {{timeZone}}, take a quiet breath and honour everything that carried you here—the quiet victories, the lessons earned, and the people who stood beside you.',
      'May {{year}} bring deep peace, steady health, courageous beginnings, and ordinary days that feel unexpectedly bright.',
      'Thank you for welcoming this new chapter together with {{brandName}}.',
    ],
    signature: 'With warmth, {{brandName}}',
  },
  'new-year-community': {
    id: 'new-year-community',
    label: 'New Year — Community Celebration',
    occasion: 'new-year',
    heading: 'A New Chapter Begins Together',
    greetingLine: 'Cheers to {{year}}, {{participantName}}!',
    bodyParagraphs: [
      'Across continents and timezones, our circle is stepping into {{year}} one midnight at a time—and right now, the spotlight is yours.',
      'Here is to shared laughter, bold dreams brought to life, meaningful friendships, and moments worth counting down together.',
      'Your wishes and this greeting remain saved in your Celebration Inbox whenever you wish to revisit them.',
    ],
    signature: 'Celebrating with you, {{brandName}}',
  },
  'new-year-executive': {
    id: 'new-year-executive',
    label: 'New Year — Organization / Brand Goodwill',
    occasion: 'new-year',
    heading: 'Season’s Goodwill & Best Wishes for {{year}}',
    greetingLine: 'Warmest New Year greetings, {{participantName}}',
    bodyParagraphs: [
      'On behalf of everyone at {{brandName}}, thank you for being part of our journey over the past year.',
      'We wish you and your loved ones prosperity, renewed energy, good health, and rewarding milestones throughout {{year}}.',
      'We look forward to celebrating many more achievements together in the year ahead.',
    ],
    signature: 'Sincerely, {{brandName}} Leadership',
  },
  'birthday-heartfelt': {
    id: 'birthday-heartfelt',
    label: 'Birthday — Heartfelt Keepsake',
    occasion: 'birthday',
    heading: 'Celebrating You Today',
    greetingLine: 'Happy Birthday, {{participantName}}!',
    bodyParagraphs: [
      'Today marks another trip around the sun—and a chance to pause and celebrate the warmth and light you bring to everyone around you.',
      'May this new year of life overflow with joy, adventure, calm mornings, and unforgettable memories.',
    ],
    signature: 'With love, {{brandName}}',
  },
  'anniversary-keepsake': {
    id: 'anniversary-keepsake',
    label: 'Anniversary — Timeless Tribute',
    occasion: 'anniversary',
    heading: 'Honouring Every Season',
    greetingLine: 'Happy Anniversary, {{participantName}}!',
    bodyParagraphs: [
      'Every milestone we count together is a reminder of how much steadiness, care, and shared laughter matter.',
      'May the years ahead grow even richer in kindness, discovery, and gratitude.',
    ],
    signature: 'Always cheering for you, {{brandName}}',
  },
  'graduation-proud': {
    id: 'graduation-proud',
    label: 'Graduation — Proud Milestone',
    occasion: 'graduation',
    heading: 'You Made It',
    greetingLine: 'Congratulations, {{participantName}}!',
    bodyParagraphs: [
      'Every late evening, quiet persistence, and leap of curiosity brought you right to this threshold.',
      'Step forward with confidence—your dedication has built something lasting, and this is only the beginning.',
    ],
    signature: 'So proud of you, {{brandName}}',
  },
  'cultural-blessing': {
    id: 'cultural-blessing',
    label: 'Cultural / Seasonal Blessing',
    occasion: 'cultural',
    heading: '{{eventTitle}} Has Arrived',
    greetingLine: 'Warmest blessings, {{participantName}}',
    bodyParagraphs: [
      'May this sacred and joyful occasion fill your home with peace, abundance, gratitude, and closeness.',
      'Thank you for sharing this tradition and celebrating together with {{brandName}}.',
    ],
    signature: 'With gratitude, {{brandName}}',
  },
  'personal-milestone': {
    id: 'personal-milestone',
    label: 'Personal Milestone & Achievement',
    occasion: 'achievement',
    heading: 'The Moment Has Arrived',
    greetingLine: 'Well done, {{participantName}}!',
    bodyParagraphs: [
      'What once felt distant on the horizon is now here. Pause to appreciate every step that led to {{eventTitle}}.',
      'May this milestone inspire your next bold chapter.',
    ],
    signature: 'Warmly, {{brandName}}',
  },
};

export const DEFAULT_REMINDER_TEMPLATES: Record<ScheduledNotificationMilestone, ReminderTemplateEntry> = {
  confirmation: {
    headline: 'You are counted in for {{eventTitle}}',
    body: 'We will remind you at key moments leading up to {{arrivalDate}} ({{timeZone}}) and deliver your keepsake greeting at arrival.',
  },
  '1d': {
    headline: '24 hours until {{eventTitle}}',
    body: 'One final day to go in {{timeZone}}. Leave a wish on the wall and invite the people you want beside you.',
  },
  '1h': {
    headline: 'One hour until {{eventTitle}}',
    body: 'The final hour has begun in {{timeZone}}. Step onto the live stage whenever you are ready.',
  },
  '10m': {
    headline: '10 minutes remaining',
    body: 'Almost time for {{eventTitle}}! Gather close and open the live countdown stage.',
  },
  '1m': {
    headline: 'Final minute until {{eventTitle}}',
    body: 'Get ready—just 60 seconds left until your moment arrives in {{timeZone}}.',
  },
  arrival: {
    headline: '{{greetingHeadline}}',
    body: 'Your celebration message for {{eventTitle}} has arrived and is saved permanently in your Celebration Inbox.',
  },
};

export function sanitizeGoodwillText(input: unknown, maxLen = 1200): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript:/gi, '')
    .trim()
    .slice(0, maxLen);
}

export function inferOccasionType(event: Pick<CountdownEvent, 'id' | 'title' | 'category' | 'slug'>): CelebrationOccasionType {
  const hay = `${event.id} ${event.slug} ${event.title}`.toLowerCase();
  if (hay.includes('new-year') || hay.includes('new year')) return 'new-year';
  if (hay.includes('birthday')) return 'birthday';
  if (hay.includes('anniversary')) return 'anniversary';
  if (hay.includes('wedding')) return 'wedding';
  if (hay.includes('graduat')) return 'graduation';
  if (event.category === 'cultural' || event.category === 'religious') return 'cultural';
  if (event.category === 'worldwide' || event.category === 'national' || event.category === 'seasonal') return 'holiday';
  if (event.category === 'personal') return 'milestone';
  return 'general';
}

export function getDefaultGoodwillConfig(event: CountdownEvent): GoodwillMessageConfig {
  const occasion = inferOccasionType(event);
  const templateId: GoodwillTemplateId =
    occasion === 'new-year'
      ? 'new-year-warm'
      : occasion === 'birthday'
        ? 'birthday-heartfelt'
        : occasion === 'anniversary'
          ? 'anniversary-keepsake'
          : occasion === 'graduation'
            ? 'graduation-proud'
            : occasion === 'cultural'
              ? 'cultural-blessing'
              : 'personal-milestone';
  const tpl = GOODWILL_TEMPLATES[templateId];
  const brandName = event.ownerDisplayName || 'A Year of Us';

  return {
    enabled: true,
    activeSource: 'official-approved',
    approvalStatus: 'approved',
    selectedTemplateId: templateId,
    heading: tpl.heading,
    greetingLine: tpl.greetingLine,
    bodyParagraphs:
      event.afterglow?.celebrationMessage && event.afterglow.celebrationMessage.trim().length > 20
        ? [
            event.afterglow.celebrationMessage.trim(),
            ...(event.afterglow.thankYouMessage?.trim() ? [event.afterglow.thankYouMessage.trim()] : []),
          ]
        : [...tpl.bodyParagraphs],
    branding: {
      brandName,
      brandSubtitle: occasion === 'new-year' ? 'Moments We Count Together' : event.category.toUpperCase(),
      signature: tpl.signature,
      accentColor: event.visual?.accentColor || '#e2bc72',
      badgeText: occasion === 'new-year' ? 'Official 2027 Goodwill' : 'Official Keepsake',
    },
    allowAiPersonalization: true,
    aiPromptContext: '',
    reminderTemplates: { ...DEFAULT_REMINDER_TEMPLATES },
    versionNumber: 1,
    versions: [],
    updatedAt: event.updatedAt || new Date().toISOString(),
    updatedBy: event.ownerId || 'system-ayearofus',
  };
}

export interface GoodwillInterpolationVars {
  participantName: string;
  eventTitle: string;
  year: string;
  brandName: string;
  timeZone: string;
  arrivalDate: string;
  greetingHeadline: string;
}

export function interpolateGoodwillTemplate(text: string, vars: GoodwillInterpolationVars): string {
  const safe = sanitizeGoodwillText(text, 2000);
  const replacements: Record<string, string> = {
    participantName: sanitizeGoodwillText(vars.participantName || 'Friend', 60) || 'Friend',
    eventTitle: sanitizeGoodwillText(vars.eventTitle || 'Celebration', 120) || 'Celebration',
    year: sanitizeGoodwillText(vars.year || '2027', 8) || '2027',
    brandName: sanitizeGoodwillText(vars.brandName || 'A Year of Us', 80) || 'A Year of Us',
    timeZone: sanitizeGoodwillText(vars.timeZone || 'UTC', 64) || 'UTC',
    arrivalDate: sanitizeGoodwillText(vars.arrivalDate || '', 80),
    greetingHeadline: sanitizeGoodwillText(vars.greetingHeadline || 'The moment has arrived!', 120),
  };
  return safe.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(replacements, key) ? replacements[key] : ''
  );
}

export function formatArrivalDateLabel(arrivalUtcMs: number, timeZone: string): string {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  if (!Number.isFinite(arrivalUtcMs)) return '';
  try {
    return new Intl.DateTimeFormat('en', {
      timeZone: safeTz,
      weekday: 'short',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(arrivalUtcMs));
  } catch {
    return new Date(arrivalUtcMs).toUTCString();
  }
}

function buildVars(params: {
  event: CountdownEvent;
  participantName: string;
  participantTimeZone: string;
  arrivalUtcMs: number;
  branding: GoodwillMessageBranding;
}): GoodwillInterpolationVars {
  const { event, participantName, participantTimeZone, arrivalUtcMs, branding } = params;
  const safeTz = isValidIanaTimeZone(participantTimeZone) ? participantTimeZone : 'UTC';
  const yearNum = Number.isFinite(arrivalUtcMs)
    ? getZonedParts(arrivalUtcMs, safeTz).year
    : event.wallClock?.year || 2027;
  return {
    participantName: participantName?.trim() || 'Friend',
    eventTitle: event.title,
    year: String(yearNum),
    brandName: branding.brandName || event.ownerDisplayName || 'A Year of Us',
    timeZone: safeTz,
    arrivalDate: formatArrivalDateLabel(arrivalUtcMs, safeTz),
    greetingHeadline: event.afterglow?.greetingHeadline || `Happy ${event.title}!`,
  };
}

/**
 * Resolves the exact goodwill message snapshot for a participant at arrival.
 * Guaranteed non-blocking and deterministic: NEVER calls AI at midnight.
 * Priority:
 *  1. Pre-generated AI personalised message (if enabled, valid, and matching occurrence)
 *  2. Admin-approved Official Goodwill message
 *  3. Selected Prepared Template
 *  4. Safe built-in fallback template
 */
export function resolveGoodwillMessageSnapshot(params: {
  event: CountdownEvent;
  participantName: string;
  participantTimeZone: string;
  arrivalUtcMs: number;
  occurrenceKey: string;
  preparedPersonal?: PreparedPersonalGoodwill | null;
  nowIso?: string;
}): CelebrationDeliveryMessageSnapshot {
  const {
    event,
    participantName,
    participantTimeZone,
    arrivalUtcMs,
    occurrenceKey,
    preparedPersonal,
    nowIso = new Date().toISOString(),
  } = params;

  const config = event.goodwillConfig || getDefaultGoodwillConfig(event);
  const branding: GoodwillMessageBranding = {
    brandName: sanitizeGoodwillText(config.branding?.brandName || event.ownerDisplayName || 'A Year of Us', 80) || 'A Year of Us',
    brandSubtitle: sanitizeGoodwillText(config.branding?.brandSubtitle || 'Moments We Count Together', 100),
    signature: sanitizeGoodwillText(config.branding?.signature || `With warmth, ${config.branding?.brandName || 'A Year of Us'}`, 120),
    accentColor: config.branding?.accentColor || event.visual?.accentColor || '#e2bc72',
    badgeText: sanitizeGoodwillText(config.branding?.badgeText || 'Official Goodwill', 40),
  };
  const vars = buildVars({ event, participantName, participantTimeZone, arrivalUtcMs, branding });
  const interpolatedBranding: GoodwillMessageBranding = {
    ...branding,
    signature: branding.signature ? interpolateGoodwillTemplate(branding.signature, vars) : undefined,
  };

  // 1. Pre-generated AI message (only if explicitly selected or enabled & matching occurrence)
  if (
    preparedPersonal &&
    preparedPersonal.occurrenceKey === occurrenceKey &&
    preparedPersonal.bodyParagraphs.length > 0 &&
    (config.activeSource === 'ai-prepared' || config.allowAiPersonalization)
  ) {
    return {
      heading: interpolateGoodwillTemplate(preparedPersonal.heading, vars),
      greetingLine: interpolateGoodwillTemplate(preparedPersonal.greetingLine, vars),
      bodyParagraphs: preparedPersonal.bodyParagraphs
        .map(p => interpolateGoodwillTemplate(p, vars))
        .filter(Boolean),
      branding: interpolatedBranding,
      source: 'ai-prepared',
      versionNumber: preparedPersonal.versionNumber || config.versionNumber || 1,
      fallbackUsed: false,
      resolvedAt: nowIso,
    };
  }

  // 2. Official admin-approved message
  if (
    config.activeSource === 'official-approved' &&
    config.approvalStatus === 'approved' &&
    config.bodyParagraphs.length > 0
  ) {
    return {
      heading: interpolateGoodwillTemplate(config.heading || vars.greetingHeadline, vars),
      greetingLine: interpolateGoodwillTemplate(config.greetingLine || `Happy ${vars.eventTitle}, ${vars.participantName}!`, vars),
      bodyParagraphs: config.bodyParagraphs
        .map(p => interpolateGoodwillTemplate(p, vars))
        .filter(Boolean),
      branding: interpolatedBranding,
      source: 'official-approved',
      versionNumber: config.versionNumber || 1,
      fallbackUsed: false,
      resolvedAt: nowIso,
    };
  }

  // 3. Prepared template (also serves as guaranteed fallback if AI or official message is draft/missing)
  const tpl = GOODWILL_TEMPLATES[config.selectedTemplateId] || GOODWILL_TEMPLATES['new-year-warm'];
  const fallbackUsed = config.activeSource !== 'prepared-template';

  return {
    heading: interpolateGoodwillTemplate(tpl.heading, vars),
    greetingLine: interpolateGoodwillTemplate(tpl.greetingLine, vars),
    bodyParagraphs: tpl.bodyParagraphs.map(p => interpolateGoodwillTemplate(p, vars)).filter(Boolean),
    branding: interpolatedBranding,
    source: 'prepared-template',
    versionNumber: config.versionNumber || 1,
    fallbackUsed,
    resolvedAt: nowIso,
  };
}

export function resolveReminderCopy(params: {
  event: CountdownEvent;
  milestone: ScheduledNotificationMilestone;
  participantName: string;
  participantTimeZone: string;
  arrivalUtcMs: number;
}): { headline: string; body: string } {
  const { event, milestone, participantName, participantTimeZone, arrivalUtcMs } = params;
  const config = event.goodwillConfig;
  const branding: GoodwillMessageBranding = config?.branding || {
    brandName: event.ownerDisplayName || 'A Year of Us',
  };
  const vars = buildVars({ event, participantName, participantTimeZone, arrivalUtcMs, branding });
  const customMap: ReminderTemplateMap | undefined = config?.reminderTemplates;
  const entry = customMap?.[milestone] || DEFAULT_REMINDER_TEMPLATES[milestone];

  return {
    headline: interpolateGoodwillTemplate(entry.headline, vars) || DEFAULT_REMINDER_TEMPLATES[milestone].headline,
    body: interpolateGoodwillTemplate(entry.body, vars),
  };
}
