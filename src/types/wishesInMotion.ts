export type WishTemplateStyle =
  | 'golden-wish'
  | 'love-letter'
  | 'star-message'
  | 'modern-glass'
  | 'memory-message'
  | 'celebration-message'
  | 'anonymous-wish'
  | 'voice-greeting';

export type WishSourceType = 'official' | 'personal' | 'community' | 'circle';

export type WishVisibility = 'private' | 'unlisted' | 'public-community';

export type WishRelationship =
  | 'Partner'
  | 'Family'
  | 'Close Friend'
  | 'Friend'
  | 'Colleague'
  | 'Mentor'
  | 'Community'
  | 'Community Member'
  | 'Secret Admirer';

export interface MotionWishSlide {
  id: string;
  eventId: string;
  source: WishSourceType;
  templateStyle: WishTemplateStyle;
  visibility: WishVisibility;
  authorId: string;
  authorName: string;
  isAnonymous?: boolean;
  relationship?: WishRelationship;
  countryCode?: string;
  recipientId?: string;
  recipientName?: string;
  title?: string;
  message: string;
  sections?: string[];
  closingNote?: string;
  photoUrl?: string;
  photoCaption?: string;
  voiceUrl?: string;
  voiceDurationSec?: number;
  soundThemeId?: string;
  reactionCounts?: Record<string, number>;
  reactedByMe?: string[];
  moderationStatus: 'approved' | 'pending' | 'hidden' | 'removed';
  createdAt: string;
  deliveredAt?: string;
  isOfficial?: boolean;
  isClosingSlide?: boolean;
  savedToKeepsakes?: boolean;
  savedKeepsake?: boolean;
}

export interface WishesInMotionConfig {
  slideDurationSec: number; // 5 to 10
  autoDuration: boolean;
  reducedMotion: boolean;
  includeCommunity: boolean;
  filter: 'all' | 'personal' | 'community' | 'official';
  soundEnabled: boolean;
  soundVolume: number;
  soundtrackId?: string;
}

export interface SendWishPayload {
  eventId: string;
  authorName: string;
  isAnonymous: boolean;
  message: string;
  templateStyle: WishTemplateStyle;
  visibility: WishVisibility;
  relationship?: WishRelationship;
  recipientId?: string;
  recipientName?: string;
  countryCode?: string;
  photoUrl?: string;
  photoCaption?: string;
  voiceUrl?: string;
  voiceDurationSec?: number;
  soundThemeId?: string;
  inviteToken?: string;
  groupId?: string;
}
