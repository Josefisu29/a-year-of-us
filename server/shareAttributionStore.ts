import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export type ShareDestinationType =
  | 'home'
  | 'explore'
  | 'inbox'
  | 'memories'
  | 'events'
  | 'countdown'
  | 'celebration'
  | 'hosted'
  | 'rsvp'
  | 'circle'
  | 'campaign'
  | 'album'
  | 'guestbook'
  | 'profile'
  | 'wrapped';

export type AttributionModel = 'first-touch' | 'last-touch';

export type ShareEventType =
  | 'generated'
  | 'initiated'
  | 'copied'
  | 'native_completed'
  | 'opened'
  | 'attributed'
  | 'registered'
  | 'converted';

export type ShareLinkStatus = 'active' | 'revoked' | 'expired';

export type ShareErrorReason =
  | 'invalid_id'
  | 'not_found'
  | 'invalid_signature'
  | 'expired'
  | 'revoked'
  | 'self_referral'
  | 'invalid_destination';

export interface ShareDestination {
  type: ShareDestinationType;
  resourceId?: string;
  campaignId?: string;
  inviteToken?: string;
}

export interface ShareLinkRecord {
  shareId: string;
  ownerTokenHash: string;
  referrerAlias: string; // Opaque server-derived public alias (never UID/email)
  referrerParticipantIdHash?: string; // One-way SHA-256 hash for self-referral detection
  displayName?: string; // Included only when showReferrerName === true
  showReferrerName: boolean;
  destination: ShareDestination;
  title?: string;
  canonicalPath: string;
  tokenHash: string;
  status: ShareLinkStatus;
  attributionModel: AttributionModel;
  ttlDays: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  revokedAt?: string;
  metrics: {
    generated: number;
    initiated: number;
    copied: number;
    nativeCompleted: number;
    opened: number;
    attributed: number;
    registered: number;
    converted: number;
  };
}

export interface ShareAttributionRecord {
  id: string;
  shareId: string;
  referrerAlias: string;
  visitorHash: string;
  destinationType: ShareDestinationType;
  resourceId?: string;
  campaignId?: string;
  attributionModel: AttributionModel;
  firstTouchedAt: string;
  lastTouchedAt: string;
  expiresAt: string;
  status: 'active' | 'registered' | 'converted';
  registeredAt?: string;
  convertedAt?: string;
}

export interface ShareIssueLogEntry {
  id: string;
  reason: ShareErrorReason;
  shareId?: string;
  destinationType?: string;
  occurredAt: string;
}

interface ShareStoreFile {
  version: 1;
  links: Record<string, ShareLinkRecord>;
  attributions: Record<string, ShareAttributionRecord>; // keyed by visitorHash::scopeKey
  dedupeEvents: string[]; // bounded ring of `${shareId}:${eventType}:${visitorHash}`
  issues: ShareIssueLogEntry[]; // bounded ring of invalid/expired/tampered events
}

const ALLOWED_DEST_TYPES = new Set<ShareDestinationType>([
  'home',
  'explore',
  'inbox',
  'memories',
  'events',
  'countdown',
  'celebration',
  'hosted',
  'rsvp',
  'circle',
  'campaign',
  'album',
  'guestbook',
  'profile',
  'wrapped',
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,128}$/;
const SAFE_SHARE_ID_RE = /^sh_[a-zA-Z0-9_-]{8,32}$/;
const MAX_DEDUPE_ENTRIES = 10_000;
const MAX_ISSUE_ENTRIES = 500;
const DEFAULT_TTL_DAYS = 30;
const MIN_TTL_DAYS = 1;
const MAX_TTL_DAYS = 365;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeDisplayName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/[<>"'`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  // Refuse accidental email or phone exposure in public display names
  if (!cleaned || cleaned.includes('@') || /\+?\d[\d\s\-()]{6,}\d/.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

function sanitizeTitle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned || undefined;
}

export function buildCanonicalPathFromDestination(dest: ShareDestination): string | null {
  if (!ALLOWED_DEST_TYPES.has(dest.type)) return null;
  if (dest.type === 'home') return '/';
  if (dest.type === 'explore') return '/#explore';
  if (dest.type === 'inbox') return '/#inbox';
  if (dest.type === 'memories') return '/#memories';
  if (dest.type === 'events') return '/#events';

  const id = (dest.resourceId || '').trim();
  if (!id || !SAFE_ID_RE.test(id)) return null;

  switch (dest.type) {
    case 'countdown': {
      const invite = (dest.inviteToken || '').trim();
      const safeInvite = invite && SAFE_ID_RE.test(invite) ? `&invite=${encodeURIComponent(invite)}` : '';
      return `/#countdown=${encodeURIComponent(id)}${safeInvite}`;
    }
    case 'celebration': {
      const invite = (dest.inviteToken || '').trim();
      const safeInvite = invite && SAFE_ID_RE.test(invite) ? `&invite=${encodeURIComponent(invite)}` : '';
      return `/#countdown=${encodeURIComponent(id)}&view=celebration${safeInvite}`;
    }
    case 'hosted':
      return `/#hosted=${encodeURIComponent(id)}`;
    case 'rsvp':
      return `/#rsvp=${encodeURIComponent(id)}`;
    case 'circle':
      return `/#live-circle=${encodeURIComponent(id)}`;
    case 'campaign':
      return `/#campaign=${encodeURIComponent(id)}`;
    case 'album':
      return `/#album=${encodeURIComponent(id)}`;
    case 'guestbook':
      return `/#guestbook=${encodeURIComponent(id)}`;
    case 'profile':
      return `/#profile=${encodeURIComponent(id)}`;
    case 'wrapped':
      return `/#share=${encodeURIComponent(id)}`;
    default:
      return null;
  }
}

export function isSafeConfiguredOrigin(candidate: string): string | null {
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export class ShareAttributionStore {
  private readonly dir: string;
  private readonly filePath: string;
  private readonly signingKey: Buffer;
  private state: ShareStoreFile = {
    version: 1,
    links: {},
    attributions: {},
    dedupeEvents: [],
    issues: [],
  };
  private initialized = false;
  private writeQueue: Promise<void> = Promise.resolve();
  private readonly defaultAttributionModel: AttributionModel;

  constructor(options?: {
    storageDir?: string;
    signingSecret?: string;
    defaultAttributionModel?: AttributionModel;
  }) {
    this.dir = path.resolve(options?.storageDir || process.env.SHARE_STORE_DIR || path.join(process.cwd(), '.ayou-data'));
    this.filePath = path.join(this.dir, 'shares.json');
    const envSecret = options?.signingSecret ?? process.env.SHARE_SIGNING_SECRET;
    this.signingKey =
      envSecret && envSecret.trim().length >= 16
        ? crypto.createHash('sha256').update(envSecret.trim()).digest()
        : crypto.randomBytes(32);
    this.defaultAttributionModel = options?.defaultAttributionModel ?? 'first-touch';
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await fs.mkdir(this.dir, { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ShareStoreFile>;
      this.state = {
        version: 1,
        links: parsed.links && typeof parsed.links === 'object' ? parsed.links : {},
        attributions: parsed.attributions && typeof parsed.attributions === 'object' ? parsed.attributions : {},
        dedupeEvents: Array.isArray(parsed.dedupeEvents) ? parsed.dedupeEvents.slice(-MAX_DEDUPE_ENTRIES) : [],
        issues: Array.isArray(parsed.issues) ? parsed.issues.slice(-MAX_ISSUE_ENTRIES) : [],
      };
    } catch {
      await this.flush();
    }
    this.initialized = true;
  }

  private async flush(): Promise<void> {
    const payload = JSON.stringify(this.state, null, 2);
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const run = async () => {
      await fs.mkdir(this.dir, { recursive: true });
      await fs.writeFile(tmpPath, payload, 'utf8');
      await fs.rename(tmpPath, this.filePath);
    };
    this.writeQueue = this.writeQueue.then(run, run);
    await this.writeQueue;
  }

  private signShareId(shareId: string): string {
    return crypto
      .createHmac('sha256', this.signingKey)
      .update(`ayou-share-v1:${shareId}`)
      .digest('base64url')
      .slice(0, 16);
  }

  private deriveReferrerAlias(referrerKey: string): string {
    const digest = crypto
      .createHmac('sha256', this.signingKey)
      .update(`ayou-ref-alias:${referrerKey}`)
      .digest('base64url')
      .slice(0, 10);
    return `ref_${digest}`;
  }

  private hashParticipant(participantId: string): string {
    return sha256Hex(`ayou-participant:${participantId.trim()}`);
  }

  private hashVisitor(visitorId: string): string {
    return sha256Hex(`ayou-visitor:${visitorId.trim()}`);
  }

  private logIssue(reason: ShareErrorReason, shareId?: string, destinationType?: string): void {
    this.state.issues.push({
      id: `iss_${crypto.randomBytes(5).toString('hex')}`,
      reason,
      shareId: shareId ? shareId.slice(0, 48) : undefined,
      destinationType: destinationType ? destinationType.slice(0, 32) : undefined,
      occurredAt: new Date().toISOString(),
    });
    if (this.state.issues.length > MAX_ISSUE_ENTRIES) {
      this.state.issues = this.state.issues.slice(-MAX_ISSUE_ENTRIES);
    }
  }

  private hasDedupeKey(key: string): boolean {
    return this.state.dedupeEvents.includes(key);
  }

  private addDedupeKey(key: string): void {
    this.state.dedupeEvents.push(key);
    if (this.state.dedupeEvents.length > MAX_DEDUPE_ENTRIES) {
      this.state.dedupeEvents = this.state.dedupeEvents.slice(-MAX_DEDUPE_ENTRIES);
    }
  }

  parseRefToken(refToken: string): { shareId: string; signature: string } | null {
    const trimmed = String(refToken || '').trim();
    const parts = trimmed.split('.');
    if (parts.length !== 2) return null;
    const [shareId, signature] = parts;
    if (!SAFE_SHARE_ID_RE.test(shareId) || !/^[a-zA-Z0-9_-]{12,32}$/.test(signature)) {
      return null;
    }
    return { shareId, signature };
  }

  resolveEffectiveStatus(record: ShareLinkRecord, nowMs = Date.now()): ShareLinkStatus {
    if (record.status === 'revoked') return 'revoked';
    if (new Date(record.expiresAt).getTime() <= nowMs) return 'expired';
    return 'active';
  }

  async createShareLink(params: {
    destination: ShareDestination;
    referrerKey?: string; // server-verified participantId or guest key (never placed in URL)
    showReferrerName?: boolean;
    displayName?: string;
    title?: string;
    ttlDays?: number;
    attributionModel?: AttributionModel;
    origin: string;
    nowMs?: number;
  }): Promise<{
    shareId: string;
    refToken: string;
    ownerToken: string;
    canonicalUrl: string;
    canonicalPath: string;
    status: ShareLinkStatus;
    expiresAt: string;
    attributionLabel: string;
  }> {
    await this.init();
    const canonicalPath = buildCanonicalPathFromDestination(params.destination);
    if (!canonicalPath) {
      this.logIssue('invalid_destination', undefined, params.destination?.type);
      await this.flush();
      throw new Error('Unsupported or invalid share destination.');
    }

    const safeOrigin = isSafeConfiguredOrigin(params.origin);
    if (!safeOrigin) {
      throw new Error('Invalid configured application origin.');
    }

    const nowMs = params.nowMs ?? Date.now();
    const ttlDays = Math.min(
      MAX_TTL_DAYS,
      Math.max(MIN_TTL_DAYS, Math.floor(params.ttlDays ?? DEFAULT_TTL_DAYS))
    );
    const shareId = `sh_${crypto.randomBytes(9).toString('base64url')}`;
    const signature = this.signShareId(shareId);
    const refToken = `${shareId}.${signature}`;
    const ownerToken = `so_${crypto.randomBytes(18).toString('base64url')}`;
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ttlDays * 24 * 60 * 60 * 1000).toISOString();

    const showReferrerName = Boolean(params.showReferrerName);
    const safeDisplayName = showReferrerName ? sanitizeDisplayName(params.displayName) : undefined;
    const rawRefKey = (params.referrerKey || '').trim();
    const referrerAlias = rawRefKey
      ? this.deriveReferrerAlias(rawRefKey)
      : `guest_${crypto.randomBytes(5).toString('base64url')}`;
    const attributionModel: AttributionModel =
      params.attributionModel === 'last-touch' || params.attributionModel === 'first-touch'
        ? params.attributionModel
        : this.defaultAttributionModel;

    const record: ShareLinkRecord = {
      shareId,
      ownerTokenHash: sha256Hex(ownerToken),
      referrerAlias,
      referrerParticipantIdHash: rawRefKey ? this.hashParticipant(rawRefKey) : undefined,
      displayName: safeDisplayName,
      showReferrerName: Boolean(safeDisplayName),
      destination: {
        type: params.destination.type,
        ...(params.destination.resourceId ? { resourceId: params.destination.resourceId.trim() } : {}),
        ...(params.destination.campaignId && SAFE_ID_RE.test(params.destination.campaignId.trim())
          ? { campaignId: params.destination.campaignId.trim() }
          : {}),
        ...(params.destination.inviteToken && SAFE_ID_RE.test(params.destination.inviteToken.trim())
          ? { inviteToken: params.destination.inviteToken.trim() }
          : {}),
      },
      title: sanitizeTitle(params.title),
      canonicalPath,
      tokenHash: sha256Hex(refToken),
      status: 'active',
      attributionModel,
      ttlDays,
      createdAt,
      updatedAt: createdAt,
      expiresAt,
      metrics: {
        generated: 1,
        initiated: 0,
        copied: 0,
        nativeCompleted: 0,
        opened: 0,
        attributed: 0,
        registered: 0,
        converted: 0,
      },
    };

    this.state.links[shareId] = record;
    await this.flush();

    const sep = canonicalPath.includes('#') ? '&' : '#';
    const canonicalUrl = `${safeOrigin}${canonicalPath}${sep}ref=${encodeURIComponent(refToken)}`;
    const attributionLabel = safeDisplayName
      ? `Shared with you by ${safeDisplayName}.`
      : 'Someone shared this with you.';

    return {
      shareId,
      refToken,
      ownerToken,
      canonicalUrl,
      canonicalPath,
      status: 'active',
      expiresAt,
      attributionLabel,
    };
  }

  async getShareLink(shareId: string): Promise<ShareLinkRecord | null> {
    await this.init();
    const link = this.state.links[shareId];
    return link ? { ...link } : null;
  }

  async resolveAndAttributeShare(params: {
    refToken: string;
    visitorId?: string;
    nowMs?: number;
  }): Promise<
    | {
        ok: true;
        shareId: string;
        destination: ShareDestination;
        canonicalPath: string;
        attributionLabel: string;
        referrerDisplayName?: string;
        attributed: boolean;
        duplicate?: boolean;
        selfReferral?: boolean;
        attributionModel: AttributionModel;
        expiresAt: string;
      }
    | {
        ok: false;
        reason: ShareErrorReason;
        message: string;
      }
  > {
    await this.init();
    const parsed = this.parseRefToken(params.refToken);
    if (!parsed) {
      this.logIssue('invalid_id');
      await this.flush();
      return { ok: false, reason: 'invalid_id', message: 'Invalid share reference format.' };
    }

    const expectedSig = this.signShareId(parsed.shareId);
    if (!timingSafeEquals(parsed.signature, expectedSig)) {
      this.logIssue('invalid_signature', parsed.shareId);
      await this.flush();
      return {
        ok: false,
        reason: 'invalid_signature',
        message: 'This share reference failed integrity verification.',
      };
    }

    const record = this.state.links[parsed.shareId];
    if (!record) {
      this.logIssue('not_found', parsed.shareId);
      await this.flush();
      return { ok: false, reason: 'not_found', message: 'This shared link could not be found.' };
    }

    const nowMs = params.nowMs ?? Date.now();
    const effectiveStatus = this.resolveEffectiveStatus(record, nowMs);
    if (effectiveStatus === 'revoked') {
      this.logIssue('revoked', record.shareId, record.destination.type);
      await this.flush();
      return {
        ok: false,
        reason: 'revoked',
        message: 'This shared link has been revoked by its creator.',
      };
    }
    if (effectiveStatus === 'expired') {
      this.logIssue('expired', record.shareId, record.destination.type);
      await this.flush();
      return {
        ok: false,
        reason: 'expired',
        message: 'This shared link has expired.',
      };
    }

    const visitorRaw = (params.visitorId || '').trim();
    const visitorHash = visitorRaw ? this.hashVisitor(visitorRaw) : '';
    const isSelf = Boolean(
      visitorRaw &&
        record.referrerParticipantIdHash &&
        timingSafeEquals(this.hashParticipant(visitorRaw), record.referrerParticipantIdHash)
    );

    const openDedupeKey = visitorHash ? `${record.shareId}:opened:${visitorHash}` : '';
    let duplicate = false;
    if (openDedupeKey && this.hasDedupeKey(openDedupeKey)) {
      duplicate = true;
    } else {
      record.metrics.opened += 1;
      if (openDedupeKey) this.addDedupeKey(openDedupeKey);
    }

    let attributed = false;
    if (isSelf) {
      this.logIssue('self_referral', record.shareId, record.destination.type);
    } else if (visitorHash) {
      const scopeKey = `${record.destination.type}:${record.destination.resourceId || 'root'}`;
      const attrKey = `${visitorHash}::${scopeKey}`;
      const existing = this.state.attributions[attrKey];
      const existingActive = existing && new Date(existing.expiresAt).getTime() > nowMs;
      const nowIso = new Date(nowMs).toISOString();

      if (!existingActive) {
        this.state.attributions[attrKey] = {
          id: `attr_${crypto.randomBytes(6).toString('hex')}`,
          shareId: record.shareId,
          referrerAlias: record.referrerAlias,
          visitorHash,
          destinationType: record.destination.type,
          resourceId: record.destination.resourceId,
          campaignId: record.destination.campaignId,
          attributionModel: record.attributionModel,
          firstTouchedAt: nowIso,
          lastTouchedAt: nowIso,
          expiresAt: new Date(nowMs + record.ttlDays * 24 * 60 * 60 * 1000).toISOString(),
          status: 'active',
        };
        record.metrics.attributed += 1;
        attributed = true;
      } else if (record.attributionModel === 'last-touch' && existing.shareId !== record.shareId) {
        existing.shareId = record.shareId;
        existing.referrerAlias = record.referrerAlias;
        existing.lastTouchedAt = nowIso;
        existing.expiresAt = new Date(nowMs + record.ttlDays * 24 * 60 * 60 * 1000).toISOString();
        record.metrics.attributed += 1;
        attributed = true;
      } else {
        existing.lastTouchedAt = nowIso;
        attributed = existing.shareId === record.shareId;
      }
    }

    record.updatedAt = new Date(nowMs).toISOString();
    await this.flush();

    const safeName = record.showReferrerName ? record.displayName : undefined;
    return {
      ok: true,
      shareId: record.shareId,
      destination: record.destination,
      canonicalPath: record.canonicalPath,
      attributionLabel: safeName ? `Shared with you by ${safeName}.` : 'Someone shared this with you.',
      ...(safeName ? { referrerDisplayName: safeName } : {}),
      attributed,
      ...(duplicate ? { duplicate: true } : {}),
      ...(isSelf ? { selfReferral: true } : {}),
      attributionModel: record.attributionModel,
      expiresAt: record.expiresAt,
    };
  }

  async recordShareEvent(params: {
    refToken: string;
    eventType: Exclude<ShareEventType, 'generated' | 'opened' | 'attributed'>;
    visitorId?: string;
    nowMs?: number;
  }): Promise<{ ok: boolean; duplicate?: boolean; reason?: ShareErrorReason }> {
    await this.init();
    const parsed = this.parseRefToken(params.refToken);
    if (!parsed) {
      this.logIssue('invalid_id');
      await this.flush();
      return { ok: false, reason: 'invalid_id' };
    }
    if (!timingSafeEquals(parsed.signature, this.signShareId(parsed.shareId))) {
      this.logIssue('invalid_signature', parsed.shareId);
      await this.flush();
      return { ok: false, reason: 'invalid_signature' };
    }
    const record = this.state.links[parsed.shareId];
    if (!record) {
      this.logIssue('not_found', parsed.shareId);
      await this.flush();
      return { ok: false, reason: 'not_found' };
    }
    const nowMs = params.nowMs ?? Date.now();
    const status = this.resolveEffectiveStatus(record, nowMs);
    if (status !== 'active') {
      this.logIssue(status, record.shareId, record.destination.type);
      await this.flush();
      return { ok: false, reason: status };
    }

    const visitorRaw = (params.visitorId || '').trim();
    const visitorHash = visitorRaw ? this.hashVisitor(visitorRaw) : '';
    const isSelf = Boolean(
      visitorRaw &&
        record.referrerParticipantIdHash &&
        timingSafeEquals(this.hashParticipant(visitorRaw), record.referrerParticipantIdHash) &&
        (params.eventType === 'registered' || params.eventType === 'converted')
    );
    if (isSelf) {
      this.logIssue('self_referral', record.shareId, record.destination.type);
      await this.flush();
      return { ok: false, reason: 'self_referral' };
    }

    const dedupeKey =
      visitorHash && (params.eventType === 'registered' || params.eventType === 'converted')
        ? `${record.shareId}:${params.eventType}:${visitorHash}`
        : '';
    if (dedupeKey && this.hasDedupeKey(dedupeKey)) {
      return { ok: true, duplicate: true };
    }

    switch (params.eventType) {
      case 'initiated':
        record.metrics.initiated += 1;
        break;
      case 'copied':
        record.metrics.copied += 1;
        break;
      case 'native_completed':
        record.metrics.nativeCompleted += 1;
        break;
      case 'registered':
        record.metrics.registered += 1;
        break;
      case 'converted':
        record.metrics.converted += 1;
        break;
      default:
        return { ok: false, reason: 'invalid_destination' };
    }

    if (dedupeKey) this.addDedupeKey(dedupeKey);

    if (visitorHash && (params.eventType === 'registered' || params.eventType === 'converted')) {
      const scopeKey = `${record.destination.type}:${record.destination.resourceId || 'root'}`;
      const attr = this.state.attributions[`${visitorHash}::${scopeKey}`];
      if (attr && new Date(attr.expiresAt).getTime() > nowMs) {
        const nowIso = new Date(nowMs).toISOString();
        if (params.eventType === 'registered') {
          attr.status = attr.status === 'converted' ? 'converted' : 'registered';
          attr.registeredAt = attr.registeredAt || nowIso;
        } else {
          attr.status = 'converted';
          attr.convertedAt = attr.convertedAt || nowIso;
        }
      }
    }

    record.updatedAt = new Date(nowMs).toISOString();
    await this.flush();
    return { ok: true };
  }

  async revokeShareLink(
    shareId: string,
    auth: { ownerToken?: string; isAdmin?: boolean }
  ): Promise<boolean> {
    await this.init();
    const record = this.state.links[shareId];
    if (!record) return false;
    const ownerOk = Boolean(
      auth.ownerToken && timingSafeEquals(sha256Hex(auth.ownerToken.trim()), record.ownerTokenHash)
    );
    if (!ownerOk && !auth.isAdmin) {
      throw new Error('Unauthorized');
    }
    const nowIso = new Date().toISOString();
    record.status = 'revoked';
    record.revokedAt = nowIso;
    record.updatedAt = nowIso;
    await this.flush();
    return true;
  }

  async getAdminAnalytics(nowMs = Date.now()) {
    await this.init();
    const links = Object.values(this.state.links);
    const totals = {
      totalLinks: links.length,
      activeLinks: 0,
      expiredLinks: 0,
      revokedLinks: 0,
      generated: 0,
      initiated: 0,
      copied: 0,
      nativeCompleted: 0,
      opened: 0,
      attributed: 0,
      registered: 0,
      converted: 0,
      invalidAttempts: 0,
      tamperedAttempts: 0,
      selfReferralBlocks: 0,
    };

    const byDestination = new Map<
      string,
      {
        destinationType: ShareDestinationType;
        resourceId?: string;
        title?: string;
        links: number;
        opened: number;
        attributed: number;
        registered: number;
        converted: number;
      }
    >();

    const byReferrer = new Map<
      string,
      {
        referrerAlias: string;
        links: number;
        opened: number;
        attributed: number;
        registered: number;
        converted: number;
      }
    >();

    for (const link of links) {
      const st = this.resolveEffectiveStatus(link, nowMs);
      if (st === 'active') totals.activeLinks += 1;
      else if (st === 'expired') totals.expiredLinks += 1;
      else totals.revokedLinks += 1;

      totals.generated += link.metrics.generated;
      totals.initiated += link.metrics.initiated;
      totals.copied += link.metrics.copied;
      totals.nativeCompleted += link.metrics.nativeCompleted;
      totals.opened += link.metrics.opened;
      totals.attributed += link.metrics.attributed;
      totals.registered += link.metrics.registered;
      totals.converted += link.metrics.converted;

      const destKey = `${link.destination.type}:${link.destination.resourceId || 'root'}`;
      const existingDest = byDestination.get(destKey) || {
        destinationType: link.destination.type,
        resourceId: link.destination.resourceId,
        title: link.title,
        links: 0,
        opened: 0,
        attributed: 0,
        registered: 0,
        converted: 0,
      };
      existingDest.links += 1;
      existingDest.opened += link.metrics.opened;
      existingDest.attributed += link.metrics.attributed;
      existingDest.registered += link.metrics.registered;
      existingDest.converted += link.metrics.converted;
      if (!existingDest.title && link.title) existingDest.title = link.title;
      byDestination.set(destKey, existingDest);

      const refRow = byReferrer.get(link.referrerAlias) || {
        referrerAlias: link.referrerAlias,
        links: 0,
        opened: 0,
        attributed: 0,
        registered: 0,
        converted: 0,
      };
      refRow.links += 1;
      refRow.opened += link.metrics.opened;
      refRow.attributed += link.metrics.attributed;
      refRow.registered += link.metrics.registered;
      refRow.converted += link.metrics.converted;
      byReferrer.set(link.referrerAlias, refRow);
    }

    for (const issue of this.state.issues) {
      if (issue.reason === 'invalid_signature') totals.tamperedAttempts += 1;
      else if (issue.reason === 'self_referral') totals.selfReferralBlocks += 1;
      else if (issue.reason === 'invalid_id' || issue.reason === 'not_found' || issue.reason === 'invalid_destination') {
        totals.invalidAttempts += 1;
      }
    }

    return {
      totals,
      topDestinations: Array.from(byDestination.values())
        .sort((a, b) => b.opened + b.attributed - (a.opened + a.attributed))
        .slice(0, 12),
      topReferrers: Array.from(byReferrer.values())
        .sort((a, b) => b.attributed + b.converted - (a.attributed + a.converted))
        .slice(0, 12),
      recentIssues: this.state.issues.slice(-20).reverse(),
    };
  }
}
