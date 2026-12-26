import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export type HostedLinkStatus =
  | 'draft'
  | 'published'
  | 'active'
  | 'password-protected'
  | 'expired'
  | 'revoked'
  | 'deleted';

export type HostedStorageMode = 'guest-cloud' | 'registered-cloud';

export type HostedMediaEntry = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'audio';
  checksum: string;
  caption?: string;
  uploadedAt: string;
};

export type HostedPayload = {
  kind: 'hosted-wrapped' | 'hosted-campaign-recipient' | 'hosted-experience';
  version: number;
  title: string;
  ownerName: string;
  recipient?: string;
  year?: number;
  theme: string;
  templateId?: string;
  outputFormat?: string;
  story: Record<string, unknown>;
  scenes?: Array<Record<string, unknown>>;
  mediaIds: string[];
};

export type HostedLinkRecord = {
  shareId: string;
  ownerTokenHash: string;
  ownerId?: string;
  storageMode: HostedStorageMode;
  status: HostedLinkStatus;
  title: string;
  recipient?: string;
  campaignId?: string;
  campaignRecipientId?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  revokedAt?: string;
  passwordHash?: string;
  passwordVersion: number;
  payload: HostedPayload;
  media: HostedMediaEntry[];
  consentAcceptedAt: string;
};

export type PublicHostedMeta = {
  shareId: string;
  status: HostedLinkStatus;
  storageMode: HostedStorageMode;
  passwordProtected: boolean;
  title: string;
  ownerName: string;
  recipient?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  revokedAt?: string;
};

export type CloudMediaRecord = {
  id: string;
  ownerId: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'audio' | 'file';
  checksum: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type CloudProjectRecord = {
  id: string;
  ownerId: string;
  version: number;
  updatedAt: string;
  data: Record<string, unknown>;
  deleted?: boolean;
};

export type CloudConflictSnapshot = {
  conflictId: string;
  projectId: string;
  ownerId: string;
  detectedAt: string;
  clientBaseVersion: number;
  serverVersion: number;
  clientData: Record<string, unknown>;
  serverData: Record<string, unknown>;
};

export type UploadSession = {
  uploadId: string;
  ownerId: string;
  mediaId: string;
  name: string;
  mimeType: string;
  expectedSize: number;
  expectedChecksum?: string;
  receivedBytes: number;
  createdAt: string;
};

type RateLimitBucket = {
  failures: number;
  lockedUntil: number;
  lastAttempt: number;
};

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

const ALLOWED_MIMES: Record<string, 'image' | 'video' | 'audio'> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'image/avif': 'image',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
  'video/ogg': 'video',
  'audio/mpeg': 'audio',
  'audio/wav': 'audio',
  'audio/webm': 'audio',
  'audio/ogg': 'audio',
  'audio/mp4': 'audio',
};

export function isValidSafeId(id: string): boolean {
  return typeof id === 'string' && SAFE_ID_RE.test(id);
}

export function sha256Hex(input: Buffer | string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeTokenEquals(rawToken: string, storedSha256Hex: string): boolean {
  if (!rawToken || !storedSha256Hex) return false;
  try {
    const a = Buffer.from(sha256Hex(rawToken), 'hex');
    const b = Buffer.from(storedSha256Hex, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function validateServerMediaSignature(buffer: Buffer, mimeType: string): boolean {
  const mime = mimeType.toLowerCase().split(';', 1)[0].trim();
  const ascii = (start: number, end: number) => buffer.subarray(start, end).toString('ascii');
  const startsWith = (...bytes: number[]) =>
    buffer.length >= bytes.length && bytes.every((b, idx) => buffer[idx] === b);

  if (mime === 'image/jpeg') return startsWith(0xff, 0xd8, 0xff);
  if (mime === 'image/png') return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mime === 'image/webp') return buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (mime === 'image/gif') return buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(ascii(0, 6));
  if (mime === 'image/avif') return buffer.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis', 'mif1', 'msf1'].includes(ascii(8, 12));
  if (mime === 'video/mp4' || mime === 'audio/mp4') return buffer.length >= 12 && ascii(4, 8) === 'ftyp';
  if (mime === 'video/quicktime') return buffer.length >= 12 && ascii(4, 8) === 'ftyp' && ascii(8, 12) === 'qt  ';
  if (mime === 'video/webm' || mime === 'audio/webm') return startsWith(0x1a, 0x45, 0xdf, 0xa3);
  if (mime === 'video/ogg' || mime === 'audio/ogg') return buffer.length >= 4 && ascii(0, 4) === 'OggS';
  if (mime === 'audio/wav') return buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE';
  if (mime === 'audio/mpeg') {
    return (buffer.length >= 3 && ascii(0, 3) === 'ID3') || (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  }
  return false;
}

export class HostedStore {
  private readonly baseDir: string;
  private readonly linksDir: string;
  private readonly linkMediaDir: string;
  private readonly cloudDir: string;
  private readonly uploadTempDir: string;
  private readonly tokenSecret: Buffer;
  private readonly rateLimits = new Map<string, RateLimitBucket>();
  private readonly uploadSessions = new Map<string, UploadSession>();

  public readonly maxImageBytes: number;
  public readonly maxVideoBytes: number;
  public readonly maxAudioBytes: number;
  public readonly defaultGuestRetentionDays: number;
  public readonly maxGuestRetentionDays: number;
  public readonly guestQuotaBytes: number;
  public readonly cloudUserQuotaBytes: number;

  constructor(options?: {
    baseDir?: string;
    tokenSecret?: string;
    maxImageMb?: number;
    maxVideoMb?: number;
    defaultGuestRetentionDays?: number;
    maxGuestRetentionDays?: number;
    guestQuotaMb?: number;
    cloudUserQuotaMb?: number;
  }) {
    this.baseDir = path.resolve(options?.baseDir || process.env.HOSTED_STORAGE_DIR || '.data/hosted');
    this.linksDir = path.join(this.baseDir, 'links');
    this.linkMediaDir = path.join(this.baseDir, 'link-media');
    this.cloudDir = path.join(this.baseDir, 'cloud');
    this.uploadTempDir = path.join(this.baseDir, 'uploads');

    const envSecret = options?.tokenSecret || process.env.HOSTED_SESSION_SECRET;
    this.tokenSecret = envSecret && envSecret.length >= 16
      ? crypto.createHash('sha256').update(envSecret).digest()
      : crypto.randomBytes(32);

    this.maxImageBytes = Math.max(1, Number(options?.maxImageMb ?? process.env.HOSTED_MAX_IMAGE_MB ?? 25)) * 1024 * 1024;
    this.maxVideoBytes = Math.max(1, Number(options?.maxVideoMb ?? process.env.HOSTED_MAX_VIDEO_MB ?? 100)) * 1024 * 1024;
    this.maxAudioBytes = 25 * 1024 * 1024;
    this.defaultGuestRetentionDays = Math.max(1, Number(options?.defaultGuestRetentionDays ?? process.env.GUEST_DEFAULT_RETENTION_DAYS ?? 14));
    this.maxGuestRetentionDays = Math.max(1, Number(options?.maxGuestRetentionDays ?? process.env.GUEST_MAX_RETENTION_DAYS ?? 30));
    this.guestQuotaBytes = Math.max(10, Number(options?.guestQuotaMb ?? process.env.GUEST_QUOTA_MB ?? 250)) * 1024 * 1024;
    this.cloudUserQuotaBytes = Math.max(25, Number(options?.cloudUserQuotaMb ?? process.env.CLOUD_USER_QUOTA_MB ?? 1024)) * 1024 * 1024;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.linksDir, { recursive: true });
    await fs.mkdir(this.linkMediaDir, { recursive: true });
    await fs.mkdir(this.cloudDir, { recursive: true });
    await fs.mkdir(this.uploadTempDir, { recursive: true });
  }

  private safeJoin(root: string, ...segments: string[]): string {
    const resolvedRoot = path.resolve(root);
    const resolvedTarget = path.resolve(resolvedRoot, ...segments);
    if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
      throw new Error('Invalid storage path.');
    }
    return resolvedTarget;
  }

  private linkMetaPath(shareId: string): string {
    if (!isValidSafeId(shareId)) throw new Error('Invalid share identifier.');
    return this.safeJoin(this.linksDir, `${shareId}.json`);
  }

  private linkMediaPath(shareId: string, mediaId: string): string {
    if (!isValidSafeId(shareId) || !isValidSafeId(mediaId)) throw new Error('Invalid media identifier.');
    return this.safeJoin(this.linkMediaDir, shareId, mediaId);
  }

  private cloudOwnerDir(ownerId: string): string {
    if (!isValidSafeId(ownerId)) throw new Error('Invalid owner identifier.');
    return this.safeJoin(this.cloudDir, ownerId);
  }

  // ---------------------------------------------------------------------------
  // Access Token Signing & Verification (for Password-Protected Hosted Links)
  // ---------------------------------------------------------------------------

  mintHostedAccessToken(shareId: string, passwordVersion: number, ttlSeconds = 3600): string {
    const payload = Buffer.from(
      JSON.stringify({
        sid: shareId,
        pv: passwordVersion,
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', this.tokenSecret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  verifyHostedAccessToken(token: string, expectedShareId: string, expectedPasswordVersion: number): boolean {
    if (!token || typeof token !== 'string') return false;
    const dot = token.indexOf('.');
    if (dot <= 0) return false;
    const payload = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    if (!payload || !sig) return false;
    const expectedSig = crypto.createHmac('sha256', this.tokenSecret).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        sid?: string;
        pv?: number;
        exp?: number;
      };
      if (parsed.sid !== expectedShareId) return false;
      if (parsed.pv !== expectedPasswordVersion) return false;
      if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return false;
      return true;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Password Unlock Rate Limiting
  // ---------------------------------------------------------------------------

  checkPasswordRateLimit(clientIp: string, shareId: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec?: number } {
    const key = `${clientIp}:${shareId}`;
    const bucket = this.rateLimits.get(key);
    if (!bucket) return { allowed: true };
    if (bucket.lockedUntil > nowMs) {
      return { allowed: false, retryAfterSec: Math.ceil((bucket.lockedUntil - nowMs) / 1000) };
    }
    if (nowMs - bucket.lastAttempt > 15 * 60 * 1000) {
      this.rateLimits.delete(key);
    }
    return { allowed: true };
  }

  recordPasswordAttempt(clientIp: string, shareId: string, success: boolean, nowMs = Date.now()): void {
    const key = `${clientIp}:${shareId}`;
    if (success) {
      this.rateLimits.delete(key);
      return;
    }
    const existing = this.rateLimits.get(key) || { failures: 0, lockedUntil: 0, lastAttempt: nowMs };
    const failures = existing.failures + 1;
    let lockMs = 0;
    if (failures >= 10) lockMs = 10 * 60 * 1000;
    else if (failures >= 7) lockMs = 2 * 60 * 1000;
    else if (failures >= 5) lockMs = 30 * 1000;
    this.rateLimits.set(key, {
      failures,
      lockedUntil: lockMs > 0 ? nowMs + lockMs : 0,
      lastAttempt: nowMs,
    });
  }

  // ---------------------------------------------------------------------------
  // Hosted Link Lifecycle (Guest Cloud + Registered Hosted Links)
  // ---------------------------------------------------------------------------

  resolveEffectiveStatus(record: HostedLinkRecord, nowMs = Date.now()): HostedLinkStatus {
    if (record.status === 'deleted') return 'deleted';
    if (record.status === 'revoked') return 'revoked';
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= nowMs) return 'expired';
    if (record.passwordHash) return 'password-protected';
    return record.status === 'draft' ? 'draft' : 'active';
  }

  toPublicMeta(record: HostedLinkRecord, nowMs = Date.now()): PublicHostedMeta {
    const effective = this.resolveEffectiveStatus(record, nowMs);
    return {
      shareId: record.shareId,
      status: effective,
      storageMode: record.storageMode,
      passwordProtected: Boolean(record.passwordHash),
      title: effective === 'revoked' || effective === 'expired' || effective === 'deleted' ? 'Shared experience unavailable' : record.title,
      ownerName: effective === 'revoked' || effective === 'expired' || effective === 'deleted' ? '' : record.payload.ownerName,
      recipient: effective === 'revoked' || effective === 'expired' || effective === 'deleted' ? undefined : record.recipient,
      version: record.version,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      expiresAt: record.expiresAt,
      revokedAt: record.revokedAt,
    };
  }

  async createHostedLink(params: {
    storageMode: HostedStorageMode;
    ownerId?: string;
    payload: HostedPayload;
    retentionDays?: number;
    password?: string;
    campaignId?: string;
    campaignRecipientId?: string;
    consentAccepted: boolean;
  }): Promise<{ record: HostedLinkRecord; ownerToken: string }> {
    await this.init();
    if (!params.consentAccepted) {
      throw new Error('Explicit user consent is required before uploading or publishing hosted content.');
    }
    if (params.password !== undefined && params.password !== '' && params.password.length < 6) {
      throw new Error('Passwords must be at least 6 characters long.');
    }

    const shareId = crypto.randomBytes(16).toString('base64url');
    const ownerToken = crypto.randomBytes(24).toString('base64url');
    const now = new Date();
    const nowIso = now.toISOString();

    let expiresAt: string | undefined;
    if (params.storageMode === 'guest-cloud' || (params.retentionDays && params.retentionDays > 0)) {
      const requested = params.retentionDays ?? this.defaultGuestRetentionDays;
      const clampedDays = Math.min(Math.max(1, Math.floor(requested)), params.storageMode === 'guest-cloud' ? this.maxGuestRetentionDays : 365);
      expiresAt = new Date(now.getTime() + clampedDays * 24 * 60 * 60 * 1000).toISOString();
    }

    const passwordHash = params.password && params.password.length >= 6 ? hashPassword(params.password) : undefined;

    const record: HostedLinkRecord = {
      shareId,
      ownerTokenHash: sha256Hex(ownerToken),
      ownerId: params.ownerId && isValidSafeId(params.ownerId) ? params.ownerId : undefined,
      storageMode: params.storageMode,
      status: passwordHash ? 'password-protected' : 'active',
      title: String(params.payload.title || 'Shared Story').slice(0, 180),
      recipient: params.payload.recipient ? String(params.payload.recipient).slice(0, 120) : undefined,
      campaignId: params.campaignId,
      campaignRecipientId: params.campaignRecipientId,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt,
      passwordHash,
      passwordVersion: 1,
      payload: {
        ...params.payload,
        version: 1,
        mediaIds: Array.isArray(params.payload.mediaIds) ? params.payload.mediaIds.slice(0, 100) : [],
      },
      media: [],
      consentAcceptedAt: nowIso,
    };

    await fs.writeFile(this.linkMetaPath(shareId), JSON.stringify(record, null, 2), 'utf8');
    return { record, ownerToken };
  }

  async getHostedLink(shareId: string): Promise<HostedLinkRecord | null> {
    if (!isValidSafeId(shareId)) return null;
    try {
      const raw = await fs.readFile(this.linkMetaPath(shareId), 'utf8');
      return JSON.parse(raw) as HostedLinkRecord;
    } catch {
      return null;
    }
  }

  private async saveHostedLink(record: HostedLinkRecord): Promise<void> {
    await fs.writeFile(this.linkMetaPath(record.shareId), JSON.stringify(record, null, 2), 'utf8');
  }

  async uploadHostedMedia(params: {
    shareId: string;
    ownerToken: string;
    mediaId: string;
    name: string;
    mimeType: string;
    caption?: string;
    buffer: Buffer;
  }): Promise<HostedMediaEntry> {
    const record = await this.getHostedLink(params.shareId);
    if (!record) throw new Error('Hosted link not found.');
    if (!timingSafeTokenEquals(params.ownerToken, record.ownerTokenHash)) {
      throw new Error('Unauthorized hosted link upload.');
    }
    const status = this.resolveEffectiveStatus(record);
    if (status === 'revoked' || status === 'deleted' || status === 'expired') {
      throw new Error('Cannot upload media to an inactive hosted link.');
    }

    const mime = params.mimeType.toLowerCase().split(';', 1)[0].trim();
    const kind = ALLOWED_MIMES[mime];
    if (!kind) throw new Error('Unsupported media format for hosted upload.');

    const sizeLimit = kind === 'video' ? this.maxVideoBytes : kind === 'audio' ? this.maxAudioBytes : this.maxImageBytes;
    if (params.buffer.length === 0 || params.buffer.length > sizeLimit) {
      throw new Error(`File exceeds the ${Math.round(sizeLimit / 1024 / 1024)} MB hosted upload limit.`);
    }

    if (!validateServerMediaSignature(params.buffer, mime)) {
      throw new Error('File signature does not match the declared media type.');
    }

    const currentTotal = record.media.reduce((sum, item) => sum + item.size, 0);
    const quota = record.storageMode === 'guest-cloud' ? this.guestQuotaBytes : this.cloudUserQuotaBytes;
    if (currentTotal + params.buffer.length > quota) {
      throw new Error(`Hosted storage limit of ${Math.round(quota / 1024 / 1024)} MB reached.`);
    }

    const cleanMediaId = isValidSafeId(params.mediaId) ? params.mediaId : `hm-${crypto.randomBytes(8).toString('base64url')}`;
    const checksum = sha256Hex(params.buffer);

    const mediaDir = this.safeJoin(this.linkMediaDir, params.shareId);
    await fs.mkdir(mediaDir, { recursive: true });
    await fs.writeFile(this.linkMediaPath(params.shareId, cleanMediaId), params.buffer);

    const entry: HostedMediaEntry = {
      id: cleanMediaId,
      name: String(params.name || 'media').slice(0, 180),
      mimeType: mime,
      size: params.buffer.length,
      kind,
      checksum,
      caption: params.caption ? String(params.caption).slice(0, 500) : undefined,
      uploadedAt: new Date().toISOString(),
    };

    record.media = [...record.media.filter(item => item.id !== cleanMediaId), entry];
    if (!record.payload.mediaIds.includes(cleanMediaId)) {
      record.payload.mediaIds.push(cleanMediaId);
    }
    record.updatedAt = new Date().toISOString();
    await this.saveHostedLink(record);
    return entry;
  }

  async readHostedMedia(shareId: string, mediaId: string, accessToken?: string): Promise<{ entry: HostedMediaEntry; buffer: Buffer } | { error: string; statusCode: number }> {
    const record = await this.getHostedLink(shareId);
    if (!record) return { error: 'This shared experience could not be found.', statusCode: 404 };
    const effective = this.resolveEffectiveStatus(record);
    if (effective === 'revoked' || effective === 'deleted') {
      return { error: 'This shared experience has been revoked by its creator.', statusCode: 410 };
    }
    if (effective === 'expired') {
      return { error: 'This temporary shared link has expired.', statusCode: 410 };
    }
    if (record.passwordHash) {
      if (!accessToken || !this.verifyHostedAccessToken(accessToken, shareId, record.passwordVersion)) {
        return { error: 'Password unlock required to access hosted media.', statusCode: 401 };
      }
    }
    const entry = record.media.find(item => item.id === mediaId);
    if (!entry) return { error: 'Requested media file is not part of this shared experience.', statusCode: 404 };
    try {
      const buffer = await fs.readFile(this.linkMediaPath(shareId, mediaId));
      return { entry, buffer };
    } catch {
      return { error: 'Hosted media file is unavailable.', statusCode: 404 };
    }
  }

  async unlockHostedLink(shareId: string, password: string, clientIp: string): Promise<{ ok: true; accessToken: string; expiresInSec: number } | { ok: false; statusCode: number; error: string; retryAfterSec?: number }> {
    const limit = this.checkPasswordRateLimit(clientIp, shareId);
    if (!limit.allowed) {
      return {
        ok: false,
        statusCode: 429,
        error: `Too many password attempts. Please wait ${limit.retryAfterSec} seconds before trying again.`,
        retryAfterSec: limit.retryAfterSec,
      };
    }

    const record = await this.getHostedLink(shareId);
    if (!record) {
      this.recordPasswordAttempt(clientIp, shareId, false);
      return { ok: false, statusCode: 401, error: 'Incorrect password or unavailable link.' };
    }
    const effective = this.resolveEffectiveStatus(record);
    if (effective === 'revoked' || effective === 'deleted') {
      return { ok: false, statusCode: 410, error: 'This shared link has been revoked by its creator.' };
    }
    if (effective === 'expired') {
      return { ok: false, statusCode: 410, error: 'This shared link has expired.' };
    }
    if (!record.passwordHash) {
      const accessToken = this.mintHostedAccessToken(shareId, record.passwordVersion);
      return { ok: true, accessToken, expiresInSec: 3600 };
    }
    const valid = typeof password === 'string' && verifyPassword(password, record.passwordHash);
    this.recordPasswordAttempt(clientIp, shareId, valid);
    if (!valid) {
      return { ok: false, statusCode: 401, error: 'Incorrect password. Please try again.' };
    }
    const accessToken = this.mintHostedAccessToken(shareId, record.passwordVersion);
    return { ok: true, accessToken, expiresInSec: 3600 };
  }

  async revokeHostedLink(shareId: string, ownerToken: string): Promise<HostedLinkRecord> {
    const record = await this.getHostedLink(shareId);
    if (!record) throw new Error('Hosted link not found.');
    if (!timingSafeTokenEquals(ownerToken, record.ownerTokenHash)) {
      throw new Error('Unauthorized: invalid owner management token.');
    }
    record.status = 'revoked';
    record.revokedAt = new Date().toISOString();
    record.updatedAt = record.revokedAt;
    record.passwordVersion += 1;
    await this.saveHostedLink(record);
    return record;
  }

  async deleteHostedLink(shareId: string, ownerToken: string): Promise<void> {
    const record = await this.getHostedLink(shareId);
    if (!record) throw new Error('Hosted link not found.');
    if (!timingSafeTokenEquals(ownerToken, record.ownerTokenHash)) {
      throw new Error('Unauthorized: invalid owner management token.');
    }
    record.status = 'deleted';
    record.revokedAt = new Date().toISOString();
    record.updatedAt = record.revokedAt;
    record.passwordVersion += 1;
    record.media = [];
    record.payload = {
      kind: record.payload.kind,
      version: record.version,
      title: '',
      ownerName: '',
      theme: 'midnight',
      story: {},
      mediaIds: [],
    };
    await this.saveHostedLink(record);
    const mediaDir = this.safeJoin(this.linkMediaDir, shareId);
    await fs.rm(mediaDir, { recursive: true, force: true }).catch(() => {});
  }

  async updateHostedLinkPassword(shareId: string, ownerToken: string, newPassword: string | null): Promise<HostedLinkRecord> {
    const record = await this.getHostedLink(shareId);
    if (!record) throw new Error('Hosted link not found.');
    if (!timingSafeTokenEquals(ownerToken, record.ownerTokenHash)) {
      throw new Error('Unauthorized: invalid owner management token.');
    }
    if (record.status === 'deleted') throw new Error('Deleted links cannot be modified.');
    if (newPassword === null || newPassword === '') {
      record.passwordHash = undefined;
      if (record.status === 'password-protected') record.status = 'active';
    } else {
      if (newPassword.length < 6) throw new Error('Password must be at least 6 characters.');
      record.passwordHash = hashPassword(newPassword);
      if (record.status !== 'revoked') record.status = 'password-protected';
    }
    record.passwordVersion += 1;
    record.updatedAt = new Date().toISOString();
    await this.saveHostedLink(record);
    return record;
  }

  async republishHostedLink(shareId: string, ownerToken: string, updatedPayload?: HostedPayload, retentionDays?: number): Promise<HostedLinkRecord> {
    const record = await this.getHostedLink(shareId);
    if (!record) throw new Error('Hosted link not found.');
    if (!timingSafeTokenEquals(ownerToken, record.ownerTokenHash)) {
      throw new Error('Unauthorized: invalid owner management token.');
    }
    if (record.status === 'deleted') throw new Error('Deleted links cannot be republished. Publish a new link instead.');
    if (updatedPayload) {
      record.payload = {
        ...updatedPayload,
        version: record.version + 1,
        mediaIds: Array.isArray(updatedPayload.mediaIds) ? updatedPayload.mediaIds.slice(0, 100) : record.payload.mediaIds,
      };
      record.title = String(updatedPayload.title || record.title).slice(0, 180);
      record.recipient = updatedPayload.recipient ? String(updatedPayload.recipient).slice(0, 120) : record.recipient;
    }
    if (retentionDays && retentionDays > 0) {
      const clamped = Math.min(Math.max(1, Math.floor(retentionDays)), record.storageMode === 'guest-cloud' ? this.maxGuestRetentionDays : 365);
      record.expiresAt = new Date(Date.now() + clamped * 24 * 60 * 60 * 1000).toISOString();
    }
    record.version += 1;
    record.revokedAt = undefined;
    record.status = record.passwordHash ? 'password-protected' : 'active';
    record.updatedAt = new Date().toISOString();
    await this.saveHostedLink(record);
    return record;
  }

  async sweepExpiredGuestLinks(nowMs = Date.now()): Promise<number> {
    await this.init();
    const files = await fs.readdir(this.linksDir).catch(() => []);
    let purged = 0;
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const shareId = file.slice(0, -5);
      const record = await this.getHostedLink(shareId);
      if (!record) continue;
      if (record.storageMode === 'guest-cloud' && record.expiresAt && new Date(record.expiresAt).getTime() <= nowMs && record.status !== 'expired' && record.status !== 'deleted') {
        record.status = 'expired';
        record.media = [];
        record.updatedAt = new Date(nowMs).toISOString();
        await this.saveHostedLink(record);
        const mediaDir = this.safeJoin(this.linkMediaDir, shareId);
        await fs.rm(mediaDir, { recursive: true, force: true }).catch(() => {});
        purged += 1;
      }
    }
    return purged;
  }

  // ---------------------------------------------------------------------------
  // Registered User Cloud Media & Project Synchronisation (/api/cloud/*)
  // ---------------------------------------------------------------------------

  private async ensureOwnerSecret(ownerId: string, providedSecret: string): Promise<void> {
    if (!isValidSafeId(ownerId)) throw new Error('Invalid account identifier.');
    if (!providedSecret || providedSecret.length < 16) throw new Error('Missing cloud sync credentials.');
    const ownerDir = this.cloudOwnerDir(ownerId);
    await fs.mkdir(path.join(ownerDir, 'media'), { recursive: true });
    await fs.mkdir(path.join(ownerDir, 'projects'), { recursive: true });
    await fs.mkdir(path.join(ownerDir, 'conflicts'), { recursive: true });
    const authFile = this.safeJoin(ownerDir, 'owner-auth.json');
    try {
      const existing = JSON.parse(await fs.readFile(authFile, 'utf8')) as { secretHash: string };
      if (!timingSafeTokenEquals(providedSecret, existing.secretHash)) {
        throw new Error('Cloud sync authorization failed for this account.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('authorization failed')) throw err;
      await fs.writeFile(authFile, JSON.stringify({ secretHash: sha256Hex(providedSecret), createdAt: new Date().toISOString() }), 'utf8');
    }
  }

  private async readMediaManifest(ownerId: string): Promise<Record<string, CloudMediaRecord>> {
    const file = this.safeJoin(this.cloudOwnerDir(ownerId), 'media-index.json');
    try {
      return JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, CloudMediaRecord>;
    } catch {
      return {};
    }
  }

  private async writeMediaManifest(ownerId: string, manifest: Record<string, CloudMediaRecord>): Promise<void> {
    const file = this.safeJoin(this.cloudOwnerDir(ownerId), 'media-index.json');
    await fs.writeFile(file, JSON.stringify(manifest, null, 2), 'utf8');
  }

  async getCloudUsage(ownerId: string, secret: string): Promise<{
    usedBytes: number;
    quotaBytes: number;
    mediaCount: number;
    projectCount: number;
    conflictCount: number;
    media: CloudMediaRecord[];
  }> {
    await this.ensureOwnerSecret(ownerId, secret);
    const manifest = await this.readMediaManifest(ownerId);
    const activeMedia = Object.values(manifest).filter(item => !item.deletedAt);
    const usedBytes = activeMedia.reduce((sum, item) => sum + item.size, 0);
    const projects = await this.listCloudProjects(ownerId, secret);
    const conflicts = await this.listCloudConflicts(ownerId, secret);
    return {
      usedBytes,
      quotaBytes: this.cloudUserQuotaBytes,
      mediaCount: activeMedia.length,
      projectCount: projects.length,
      conflictCount: conflicts.length,
      media: activeMedia,
    };
  }

  async uploadCloudMedia(params: {
    ownerId: string;
    secret: string;
    mediaId: string;
    name: string;
    mimeType: string;
    expectedChecksum?: string;
    buffer: Buffer;
  }): Promise<{ record: CloudMediaRecord; deduplicated: boolean }> {
    await this.ensureOwnerSecret(params.ownerId, params.secret);
    if (!isValidSafeId(params.mediaId)) throw new Error('Invalid media identifier.');
    const mime = params.mimeType.toLowerCase().split(';', 1)[0].trim();
    const matchedKind: 'image' | 'video' | 'audio' | undefined = ALLOWED_MIMES[mime];
    const kind: CloudMediaRecord['kind'] = matchedKind ?? 'file';
    if (matchedKind && !validateServerMediaSignature(params.buffer, mime)) {
      throw new Error('File content does not match its declared media format.');
    }
    const maxBytes = kind === 'video' ? this.maxVideoBytes : this.maxImageBytes;
    if (params.buffer.length === 0 || params.buffer.length > maxBytes) {
      throw new Error(`File exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB per-file cloud limit.`);
    }

    const checksum = sha256Hex(params.buffer);
    if (params.expectedChecksum && params.expectedChecksum !== checksum) {
      throw new Error('File integrity check failed (SHA-256 mismatch). Please retry the upload.');
    }

    const manifest = await this.readMediaManifest(params.ownerId);
    const duplicate = Object.values(manifest).find(item => !item.deletedAt && item.checksum === checksum && item.id !== params.mediaId);
    if (duplicate) {
      const existingPath = this.safeJoin(this.cloudOwnerDir(params.ownerId), 'media', duplicate.id);
      const targetPath = this.safeJoin(this.cloudOwnerDir(params.ownerId), 'media', params.mediaId);
      await fs.copyFile(existingPath, targetPath);
      const nowIso = new Date().toISOString();
      const record: CloudMediaRecord = {
        id: params.mediaId,
        ownerId: params.ownerId,
        name: String(params.name || duplicate.name).slice(0, 180),
        mimeType: mime,
        size: params.buffer.length,
        kind,
        checksum,
        version: (manifest[params.mediaId]?.version || 0) + 1,
        createdAt: manifest[params.mediaId]?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      manifest[params.mediaId] = record;
      await this.writeMediaManifest(params.ownerId, manifest);
      return { record, deduplicated: true };
    }

    const activeBytes = Object.values(manifest)
      .filter(item => !item.deletedAt && item.id !== params.mediaId)
      .reduce((sum, item) => sum + item.size, 0);
    if (activeBytes + params.buffer.length > this.cloudUserQuotaBytes) {
      throw new Error(`Cloud storage quota (${Math.round(this.cloudUserQuotaBytes / 1024 / 1024)} MB) exceeded.`);
    }

    const targetPath = this.safeJoin(this.cloudOwnerDir(params.ownerId), 'media', params.mediaId);
    await fs.writeFile(targetPath, params.buffer);
    const nowIso = new Date().toISOString();
    const record: CloudMediaRecord = {
      id: params.mediaId,
      ownerId: params.ownerId,
      name: String(params.name || 'media').slice(0, 180),
      mimeType: mime,
      size: params.buffer.length,
      kind,
      checksum,
      version: (manifest[params.mediaId]?.version || 0) + 1,
      createdAt: manifest[params.mediaId]?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    manifest[params.mediaId] = record;
    await this.writeMediaManifest(params.ownerId, manifest);
    return { record, deduplicated: false };
  }

  async initResumableUpload(params: {
    ownerId: string;
    secret: string;
    mediaId: string;
    name: string;
    mimeType: string;
    expectedSize: number;
    expectedChecksum?: string;
  }): Promise<UploadSession> {
    await this.ensureOwnerSecret(params.ownerId, params.secret);
    if (!isValidSafeId(params.mediaId)) throw new Error('Invalid media identifier.');
    const uploadId = `up-${crypto.randomBytes(12).toString('base64url')}`;
    const session: UploadSession = {
      uploadId,
      ownerId: params.ownerId,
      mediaId: params.mediaId,
      name: String(params.name || 'media').slice(0, 180),
      mimeType: params.mimeType.toLowerCase().split(';', 1)[0].trim(),
      expectedSize: Math.max(1, Math.floor(params.expectedSize)),
      expectedChecksum: params.expectedChecksum,
      receivedBytes: 0,
      createdAt: new Date().toISOString(),
    };
    await this.init();
    await fs.writeFile(this.safeJoin(this.uploadTempDir, uploadId), Buffer.alloc(0));
    this.uploadSessions.set(uploadId, session);
    return session;
  }

  async appendResumableChunk(params: {
    uploadId: string;
    ownerId: string;
    secret: string;
    offset: number;
    chunk: Buffer;
  }): Promise<{ receivedBytes: number; expectedSize: number }> {
    await this.ensureOwnerSecret(params.ownerId, params.secret);
    const session = this.uploadSessions.get(params.uploadId);
    if (!session || session.ownerId !== params.ownerId) throw new Error('Upload session not found.');
    if (params.offset !== session.receivedBytes) {
      throw new Error(`Upload offset mismatch. Expected ${session.receivedBytes}, received ${params.offset}.`);
    }
    const tempPath = this.safeJoin(this.uploadTempDir, params.uploadId);
    await fs.appendFile(tempPath, params.chunk);
    session.receivedBytes += params.chunk.length;
    return { receivedBytes: session.receivedBytes, expectedSize: session.expectedSize };
  }

  async completeResumableUpload(params: {
    uploadId: string;
    ownerId: string;
    secret: string;
  }): Promise<{ record: CloudMediaRecord; deduplicated: boolean }> {
    await this.ensureOwnerSecret(params.ownerId, params.secret);
    const session = this.uploadSessions.get(params.uploadId);
    if (!session || session.ownerId !== params.ownerId) throw new Error('Upload session not found.');
    const tempPath = this.safeJoin(this.uploadTempDir, params.uploadId);
    const buffer = await fs.readFile(tempPath);
    try {
      const result = await this.uploadCloudMedia({
        ownerId: session.ownerId,
        secret: params.secret,
        mediaId: session.mediaId,
        name: session.name,
        mimeType: session.mimeType,
        expectedChecksum: session.expectedChecksum,
        buffer,
      });
      return result;
    } finally {
      this.uploadSessions.delete(params.uploadId);
      await fs.rm(tempPath, { force: true }).catch(() => {});
    }
  }

  async downloadCloudMedia(ownerId: string, secret: string, mediaId: string): Promise<{ record: CloudMediaRecord; buffer: Buffer } | null> {
    await this.ensureOwnerSecret(ownerId, secret);
    if (!isValidSafeId(mediaId)) return null;
    const manifest = await this.readMediaManifest(ownerId);
    const record = manifest[mediaId];
    if (!record || record.deletedAt) return null;
    try {
      const buffer = await fs.readFile(this.safeJoin(this.cloudOwnerDir(ownerId), 'media', mediaId));
      return { record, buffer };
    } catch {
      return null;
    }
  }

  async deleteCloudMedia(ownerId: string, secret: string, mediaId: string): Promise<boolean> {
    await this.ensureOwnerSecret(ownerId, secret);
    if (!isValidSafeId(mediaId)) return false;
    const manifest = await this.readMediaManifest(ownerId);
    const existing = manifest[mediaId];
    if (!existing) return false;
    existing.deletedAt = new Date().toISOString();
    existing.updatedAt = existing.deletedAt;
    await this.writeMediaManifest(ownerId, manifest);
    await fs.rm(this.safeJoin(this.cloudOwnerDir(ownerId), 'media', mediaId), { force: true }).catch(() => {});
    return true;
  }

  async listCloudProjects(ownerId: string, secret: string): Promise<CloudProjectRecord[]> {
    await this.ensureOwnerSecret(ownerId, secret);
    const dir = this.safeJoin(this.cloudOwnerDir(ownerId), 'projects');
    const files = await fs.readdir(dir).catch(() => []);
    const list: CloudProjectRecord[] = [];
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(await fs.readFile(this.safeJoin(dir, file), 'utf8')) as CloudProjectRecord;
        if (!parsed.deleted) list.push(parsed);
      } catch {
        // ignore corrupted file
      }
    }
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async syncCloudProject(params: {
    ownerId: string;
    secret: string;
    projectId: string;
    baseVersion: number;
    data: Record<string, unknown>;
    forceOverwrite?: boolean;
  }): Promise<{ status: 'synced'; record: CloudProjectRecord } | { status: 'conflict'; conflict: CloudConflictSnapshot; serverRecord: CloudProjectRecord }> {
    await this.ensureOwnerSecret(params.ownerId, params.secret);
    if (!isValidSafeId(params.projectId)) throw new Error('Invalid project identifier.');
    const file = this.safeJoin(this.cloudOwnerDir(params.ownerId), 'projects', `${params.projectId}.json`);
    let existing: CloudProjectRecord | null = null;
    try {
      existing = JSON.parse(await fs.readFile(file, 'utf8')) as CloudProjectRecord;
    } catch {
      existing = null;
    }

    if (existing && !existing.deleted && !params.forceOverwrite && params.baseVersion < existing.version) {
      const conflict: CloudConflictSnapshot = {
        conflictId: `conf-${crypto.randomBytes(8).toString('base64url')}`,
        projectId: params.projectId,
        ownerId: params.ownerId,
        detectedAt: new Date().toISOString(),
        clientBaseVersion: params.baseVersion,
        serverVersion: existing.version,
        clientData: params.data,
        serverData: existing.data,
      };
      await fs.writeFile(
        this.safeJoin(this.cloudOwnerDir(params.ownerId), 'conflicts', `${conflict.conflictId}.json`),
        JSON.stringify(conflict, null, 2),
        'utf8'
      );
      return { status: 'conflict', conflict, serverRecord: existing };
    }

    const nextRecord: CloudProjectRecord = {
      id: params.projectId,
      ownerId: params.ownerId,
      version: (existing?.version || 0) + 1,
      updatedAt: new Date().toISOString(),
      data: params.data,
      deleted: false,
    };
    await fs.writeFile(file, JSON.stringify(nextRecord, null, 2), 'utf8');
    return { status: 'synced', record: nextRecord };
  }

  async listCloudConflicts(ownerId: string, secret: string): Promise<CloudConflictSnapshot[]> {
    await this.ensureOwnerSecret(ownerId, secret);
    const dir = this.safeJoin(this.cloudOwnerDir(ownerId), 'conflicts');
    const files = await fs.readdir(dir).catch(() => []);
    const out: CloudConflictSnapshot[] = [];
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      try {
        out.push(JSON.parse(await fs.readFile(this.safeJoin(dir, file), 'utf8')) as CloudConflictSnapshot);
      } catch {
        // skip
      }
    }
    return out.sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  }

  async resolveCloudConflict(ownerId: string, secret: string, conflictId: string): Promise<boolean> {
    await this.ensureOwnerSecret(ownerId, secret);
    if (!isValidSafeId(conflictId)) return false;
    const file = this.safeJoin(this.cloudOwnerDir(ownerId), 'conflicts', `${conflictId}.json`);
    await fs.rm(file, { force: true });
    return true;
  }
}
