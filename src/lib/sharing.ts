import type { CircleContribution, SharedSpace } from '../data/seed';

export type PublicExperiencePayload = {
  kind: 'public-experience';
  version: 1;
  title: string;
  recipient: string;
  message: string;
  experienceType: string;
  theme: string;
  publishedAt: string;
  backgroundTrackId?: string;
  backgroundTrackSource?: 'hardcoded' | 'online';
  backgroundTrackTitle?: string;
  backgroundTrackUrl?: string;
  backgroundTrackProvider?: 'openverse' | 'wikimedia';
  backgroundTrackAttribution?: string;
  backgroundTrackVolume?: number;
  backgroundTrackFade?: boolean;
  backgroundTrackAutoplay?: boolean;
  soundEffectId?: string;
  soundEffectTitle?: string;
  soundEffectVolume?: number;
};

export type PublicWrappedPayload = {
  kind: 'public-wrapped';
  version: 1;
  year: number;
  title: string;
  ownerName: string;
  recipient: string;
  experienceType: string;
  templateId: string;
  theme: 'midnight' | 'warm' | 'celebration';
  intro: string;
  highlights: string;
  achievements: string;
  lessons: string;
  gratitude: string;
  wishes: string;
  people: string[];
  publishedAt: string;
};

export type CircleInvitePayload = {
  kind: 'circle-invite';
  version: 1;
  circleId: string;
  name: string;
  description: string;
  theme: string;
  ownerName: string;
  role: 'contributor' | 'viewer';
  issuedAt: string;
  signature?: string;
  signer?: { algorithm: 'ECDSA-P256'; publicKey: JsonWebKey; fingerprint: string };
};

const MAX_TOKEN_LENGTH = 18_000;

function encodeBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): string {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - normalised.length % 4) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildFragmentLink<T extends Record<string, unknown>>(key: 'share' | 'invite', payload: T): string {
  const token = encodeBase64Url(JSON.stringify(payload));
  if (token.length > MAX_TOKEN_LENGTH) throw new Error('This share is too large for a link. Remove lengthy text and try again.');
  return `${window.location.origin}${window.location.pathname}#${key}=${token}`;
}

export function readFragmentPayload<T>(key: 'share' | 'invite'): T | null {
  try {
    const match = window.location.hash.match(new RegExp(`^#${key}=([A-Za-z0-9_-]+)$`));
    if (!match || match[1].length > MAX_TOKEN_LENGTH) return null;
    return JSON.parse(decodeBase64Url(match[1])) as T;
  } catch {
    return null;
  }
}

export function isSafePublicAudioUrl(url: unknown): boolean {
  if (typeof url !== 'string' || !url.trim() || url.length > 1000) return false;
  try {
    const parsed = new URL(url);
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

export function isValidPublicExperience(value: unknown): value is PublicExperiencePayload {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  const baseValid = item.kind === 'public-experience' && item.version === 1
    && typeof item.title === 'string' && item.title.length <= 180
    && typeof item.recipient === 'string' && item.recipient.length <= 120
    && typeof item.message === 'string' && item.message.length <= 6000
    && typeof item.experienceType === 'string' && item.experienceType.length <= 60
    && typeof item.theme === 'string' && ['evergreen', 'champagne', 'cranberry', 'midnight', 'linen', 'terracotta'].includes(item.theme);
  if (!baseValid) return false;

  if (item.backgroundTrackId !== undefined && (typeof item.backgroundTrackId !== 'string' || item.backgroundTrackId.length > 160)) return false;
  if (item.backgroundTrackSource !== undefined && item.backgroundTrackSource !== 'hardcoded' && item.backgroundTrackSource !== 'online') return false;
  if (item.backgroundTrackTitle !== undefined && (typeof item.backgroundTrackTitle !== 'string' || item.backgroundTrackTitle.length > 160)) return false;
  if (item.backgroundTrackUrl !== undefined && !isSafePublicAudioUrl(item.backgroundTrackUrl)) return false;
  if (item.backgroundTrackProvider !== undefined && item.backgroundTrackProvider !== 'openverse' && item.backgroundTrackProvider !== 'wikimedia') return false;
  if (item.backgroundTrackAttribution !== undefined && (typeof item.backgroundTrackAttribution !== 'string' || item.backgroundTrackAttribution.length > 320)) return false;
  if (item.backgroundTrackVolume !== undefined && (typeof item.backgroundTrackVolume !== 'number' || !Number.isFinite(item.backgroundTrackVolume) || item.backgroundTrackVolume < 0.05 || item.backgroundTrackVolume > 1)) return false;
  if (item.backgroundTrackFade !== undefined && typeof item.backgroundTrackFade !== 'boolean') return false;
  if (item.backgroundTrackAutoplay !== undefined && typeof item.backgroundTrackAutoplay !== 'boolean') return false;
  if (item.soundEffectId !== undefined && (typeof item.soundEffectId !== 'string' || item.soundEffectId.length > 120)) return false;
  if (item.soundEffectTitle !== undefined && (typeof item.soundEffectTitle !== 'string' || item.soundEffectTitle.length > 140)) return false;
  if (item.soundEffectVolume !== undefined && (typeof item.soundEffectVolume !== 'number' || !Number.isFinite(item.soundEffectVolume) || item.soundEffectVolume < 0.05 || item.soundEffectVolume > 1)) return false;
  return true;
}

export function isValidPublicWrapped(value: unknown): value is PublicWrappedPayload {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return item.kind === 'public-wrapped' && item.version === 1
    && Number.isInteger(item.year) && Number(item.year) >= 1900 && Number(item.year) <= 2200
    && typeof item.title === 'string' && item.title.length <= 180
    && typeof item.ownerName === 'string' && item.ownerName.length <= 100
    && typeof item.recipient === 'string' && item.recipient.length <= 120
    && typeof item.experienceType === 'string' && ['personal', 'creator', 'family', 'friends', 'relationship', 'appreciation', 'community'].includes(item.experienceType)
    && typeof item.templateId === 'string' && item.templateId.length <= 100
    && typeof item.theme === 'string' && ['midnight', 'warm', 'celebration'].includes(item.theme)
    && typeof item.intro === 'string' && item.intro.length <= 1500
    && typeof item.highlights === 'string' && item.highlights.length <= 1800
    && typeof item.achievements === 'string' && item.achievements.length <= 1200
    && typeof item.lessons === 'string' && item.lessons.length <= 1200
    && typeof item.gratitude === 'string' && item.gratitude.length <= 1200
    && typeof item.wishes === 'string' && item.wishes.length <= 1000
    && Array.isArray(item.people) && item.people.length <= 20 && item.people.every(person => typeof person === 'string' && person.length <= 80)
    && typeof item.publishedAt === 'string' && item.publishedAt.length <= 40;
}

export function isValidCircleInvite(value: unknown): value is CircleInvitePayload {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return item.kind === 'circle-invite' && item.version === 1
    && typeof item.circleId === 'string' && item.circleId.length <= 100
    && typeof item.name === 'string' && item.name.length <= 120
    && typeof item.description === 'string' && item.description.length <= 500
    && (item.role === 'contributor' || item.role === 'viewer')
    && typeof item.ownerName === 'string' && item.ownerName.length <= 80
    && typeof item.theme === 'string' && ['evergreen', 'champagne', 'cranberry', 'midnight', 'linen', 'terracotta'].includes(item.theme)
    && (item.signature === undefined || typeof item.signature === 'string')
    && (item.signer === undefined || (typeof item.signer === 'object' && item.signer !== null));
}

export type ContributionPack = {
  format: 'a-year-of-us-contribution-pack';
  version: 1;
  spaceId: string;
  spaceName: string;
  member: { id: string; name: string; role: 'contributor' | 'viewer' };
  exportedAt: string;
  contributions: CircleContribution[];
};

export function makeContributionPack(space: SharedSpace, memberName: string): ContributionPack {
  return {
    format: 'a-year-of-us-contribution-pack', version: 1,
    spaceId: space.id, spaceName: space.name,
    member: { id: space.localMemberId, name: memberName, role: space.role === 'viewer' ? 'viewer' : 'contributor' },
    exportedAt: new Date().toISOString(),
    contributions: space.contributions.filter(item => item.memberId === space.localMemberId),
  };
}


export type SpaceSnapshotPack = {
  format: 'a-year-of-us-space-snapshot';
  version: 1;
  space: Pick<SharedSpace, 'id' | 'circleId' | 'name' | 'description' | 'theme' | 'ownerName' | 'members' | 'contributions' | 'createdAt' | 'updatedAt'>;
  exportedAt: string;
};

export function makeSpaceSnapshotPack(space: SharedSpace): SpaceSnapshotPack {
  return {
    format: 'a-year-of-us-space-snapshot', version: 1,
    space: {
      id: space.id, circleId: space.circleId, name: space.name,
      description: space.description, theme: space.theme, ownerName: space.ownerName,
      members: space.members, contributions: space.contributions,
      createdAt: space.createdAt, updatedAt: space.updatedAt,
    },
    exportedAt: new Date().toISOString(),
  };
}
