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

export function isValidPublicExperience(value: unknown): value is PublicExperiencePayload {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return item.kind === 'public-experience' && item.version === 1
    && typeof item.title === 'string' && item.title.length <= 180
    && typeof item.recipient === 'string' && item.recipient.length <= 120
    && typeof item.message === 'string' && item.message.length <= 6000
    && typeof item.experienceType === 'string' && item.experienceType.length <= 60
    && typeof item.theme === 'string' && ['evergreen', 'champagne', 'cranberry', 'midnight', 'linen', 'terracotta'].includes(item.theme)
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
