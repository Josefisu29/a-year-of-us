import type {
  MotionWishSlide,
  WishRelationship,
  WishTemplateStyle,
} from '../../types/wishesInMotion';

export const MIN_SLIDE_DURATION_SEC = 5;
export const MAX_SLIDE_DURATION_SEC = 10;
export const DEFAULT_SLIDE_DURATION_SEC = 7;

/**
 * Estimates reading duration for a message text in seconds,
 * clamped strictly to [5, 10] seconds.
 */
export function estimateReadingDurationSec(
  text: string,
  minSec = MIN_SLIDE_DURATION_SEC,
  maxSec = MAX_SLIDE_DURATION_SEC
): number {
  const clean = (text || '').trim();
  if (!clean) return minSec;
  const words = clean.split(/\s+/).filter(Boolean).length;
  // Average reading speed: 140 words/min => ~2.33 words/sec, plus 2.5s base apprehension time
  const calculated = Math.round(words / 2.33 + 2.5);
  return Math.max(minSec, Math.min(maxSec, calculated));
}

/**
 * Splits an excessively long message into readable slide sections
 * while preserving sentence boundaries and paragraphs.
 */
export function splitMessageIntoSections(message: string, maxCharsPerSection = 240): string[] {
  const clean = (message || '').trim();
  if (!clean) return [];

  // Attempt paragraph break first if user formatted multiple paragraphs
  const paragraphs = clean.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  if (paragraphs.length > 1 && paragraphs.every(p => p.length <= maxCharsPerSection * 1.5)) {
    return paragraphs;
  }

  if (clean.length <= maxCharsPerSection) {
    return [clean];
  }

  // Sentence-level splitting
  const sentencePattern = /([^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$)/g;
  const rawSentences = clean.match(sentencePattern) || [clean];
  const sections: string[] = [];
  let current = '';

  for (const raw of rawSentences) {
    const s = raw.trim();
    if (!s) continue;
    if (!current) {
      current = s;
    } else if ((current + ' ' + s).length <= maxCharsPerSection) {
      current += ' ' + s;
    } else {
      sections.push(current);
      current = s;
    }
  }

  if (current) {
    sections.push(current);
  }

  return sections.length > 0 ? sections : [clean];
}

const CLOSE_RELATIONSHIPS = new Set<WishRelationship>([
  'Partner',
  'Family',
  'Close Friend',
]);

/**
 * Builds official introductory and concluding editorial slides
 * for the celebration.
 */
export function buildOfficialEditorialSlides(
  eventId: string,
  eventTitle = 'New Year 2027',
  year = 2027
): { intro: MotionWishSlide; outro: MotionWishSlide } {
  const now = new Date().toISOString();
  const intro: MotionWishSlide = {
    id: `official-intro-${eventId}`,
    eventId,
    source: 'official',
    templateStyle: 'golden-wish',
    visibility: 'public-community',
    authorId: 'official-brand',
    authorName: 'A Year of Us',
    title: `Welcome to ${eventTitle || `New Year ${year}`}`,
    message:
      `As the midnight horizon opens across every timezone, take a breath and honour everything that carried you here. Here is to quiet courage, the people who stayed close, and ordinary mornings that feel unexpectedly bright.`,
    closingNote: `Official New Year Blessing · A Year of Us`,
    moderationStatus: 'approved',
    isOfficial: true,
    createdAt: now,
  };

  const outro: MotionWishSlide = {
    id: `official-outro-${eventId}`,
    eventId,
    source: 'official',
    templateStyle: 'star-message',
    visibility: 'public-community',
    authorId: 'official-brand',
    authorName: 'A Year of Us',
    title: `Here’s to Our Year Together`,
    message:
      `Every wish shared tonight stays kept for you. Step into ${year} knowing that every person remembered and every kindness offered makes our world a little warmer. Happy New Year!`,
    closingNote: `Saved to your Keepsakes & Celebration Inbox`,
    moderationStatus: 'approved',
    isOfficial: true,
    isClosingSlide: true,
    createdAt: now,
  };

  return { intro, outro };
}

/**
 * Orders wishes according to the strict 5-stage cinematic sequence:
 * 1. Official New Year message
 * 2. Personal messages from people close to recipient
 * 3. Other personal greetings
 * 4. Approved community wishes (if opted-in)
 * 5. Closing celebration message
 *
 * Enforces recipient privacy isolation: private wishes for another recipient are strictly omitted.
 */
export function orderWishesQueue(params: {
  wishes: MotionWishSlide[];
  participantId?: string;
  officialIntro?: MotionWishSlide;
  officialOutro?: MotionWishSlide;
  includeCommunity?: boolean;
  filter?: 'all' | 'personal' | 'community' | 'official';
}): MotionWishSlide[] {
  const {
    wishes,
    participantId,
    officialIntro,
    officialOutro,
    includeCommunity = true,
    filter = 'all',
  } = params;

  // 1. Recipient Privacy Isolation
  const visible = wishes.filter(w => {
    if (w.moderationStatus === 'removed' || w.moderationStatus === 'hidden') return false;
    if (w.visibility === 'private') {
      // Must be addressed to this participant or authored by this participant
      if (!participantId) return false;
      return w.recipientId === participantId || w.authorId === participantId;
    }
    return true;
  });

  // Separate buckets
  const personalClose: MotionWishSlide[] = [];
  const personalOther: MotionWishSlide[] = [];
  const community: MotionWishSlide[] = [];

  for (const w of visible) {
    if (w.isOfficial) continue;
    if (w.source === 'personal' || (participantId && w.recipientId === participantId)) {
      if (w.relationship && CLOSE_RELATIONSHIPS.has(w.relationship)) {
        personalClose.push(w);
      } else {
        personalOther.push(w);
      }
    } else {
      if (w.moderationStatus === 'approved') {
        community.push(w);
      }
    }
  }

  // Sort within buckets: newest first or preserved order
  const dateSorter = (a: MotionWishSlide, b: MotionWishSlide) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  personalClose.sort(dateSorter);
  personalOther.sort(dateSorter);
  community.sort(dateSorter);

  // Apply collection filtering
  if (filter === 'official') {
    const list: MotionWishSlide[] = [];
    if (officialIntro) list.push(officialIntro);
    if (officialOutro) list.push(officialOutro);
    return list;
  }

  if (filter === 'personal') {
    return [...personalClose, ...personalOther];
  }

  if (filter === 'community') {
    return community;
  }

  // 'all': The complete 5-stage orchestrated sequence
  const queue: MotionWishSlide[] = [];
  if (officialIntro) {
    queue.push(officialIntro);
  }
  queue.push(...personalClose);
  queue.push(...personalOther);

  if (includeCommunity) {
    queue.push(...community);
  }

  if (officialOutro) {
    queue.push(officialOutro);
  }

  return queue;
}

export function formatSlideStyleLabel(style: WishTemplateStyle): string {
  switch (style) {
    case 'golden-wish':
      return 'Golden Wish';
    case 'love-letter':
      return 'Love Letter';
    case 'star-message':
      return 'Star Message';
    case 'modern-glass':
      return 'Modern Glass';
    case 'memory-message':
      return 'Memory Keepsake';
    case 'celebration-message':
      return 'Celebration Glow';
    case 'anonymous-wish':
      return 'Anonymous Wish';
    case 'voice-greeting':
      return 'Voice Greeting';
    default:
      return 'Celebration Slide';
  }
}
