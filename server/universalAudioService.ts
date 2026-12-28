import crypto from 'node:crypto';
import type {
  AcquisitionConfirmationPayload,
  LicenceCode,
  ProviderAvailabilityState,
  UniversalAudioCandidate,
  UniversalProviderId,
  UniversalProviderSearchBucket,
  UniversalProviderStatus,
  UniversalSearchCategory,
  UniversalSearchResponse,
  YouTubeDiscoveryEntry,
} from '../src/types/universalAudio.ts';
import {
  buildAudioLicenceFromPolicy,
  evaluateLicencePolicy,
  normalizeLicenceCode,
} from '../src/lib/sound/licencePolicyEngine.ts';
import {
  SlidingWindowRateLimiter,
  buildYouTubeDirectSearchUrl,
  sanitizeMusicQuery,
  type MusicDiscoveryService,
} from './musicDiscoveryService.ts';
import type { ExtractAudioFormat, FfmpegAudioExtractor } from './ffmpegAudioExtractor.ts';

type FetchLike = typeof fetch;

interface CacheItem<T> {
  value: T;
  expiresAt: number;
}

const MAX_ACQUIRE_BYTES = 25 * 1024 * 1024; // 25 MB hard cap
const MAX_REDIRECT_HOPS = 2;
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const USER_AGENT = 'AYearOfUs-SoundStudio/3.4 (https://ayearofus.app; legal-open-audio)';

const BLOCKED_DOMAINS = [
  'savefrom.net',
  'youtube.com',
  'youtu.be',
  'googlevideo.com',
  'ytimg.com',
  'y2mate.com',
  'ssyoutube.com',
];

const PROVIDER_DOWNLOAD_HOST_ALLOWLIST: Record<
  Extract<UniversalProviderId, 'openverse' | 'wikimedia' | 'freesound'>,
  string[]
> = {
  openverse: [
    'upload.wikimedia.org',
    'cdn.freesound.org',
    'freesound.org',
    'archive.org',
    'musopen.org',
    'jamendo.com',
    'ccmixter.org',
  ],
  wikimedia: ['upload.wikimedia.org'],
  freesound: ['cdn.freesound.org', 'freesound.org'],
};

const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'webm', 'opus']);

export function stripHtmlTags(input: unknown): string {
  return String(input || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }

  // Block raw IPv4 literals (including loopback 127/8, RFC1918, link-local 169.254/16, CGNAT 100.64/10)
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return true;
  }

  // Block raw IPv6 literals
  if (host.includes(':')) {
    return true;
  }

  // Explicitly prohibit SaveFrom.net and YouTube extraction domains
  for (const blocked of BLOCKED_DOMAINS) {
    if (host === blocked || host.endsWith(`.${blocked}`)) {
      return true;
    }
  }

  return false;
}

export function validateExternalHttpsUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    if (isPrivateOrBlockedHost(parsed.hostname)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function isHostInAllowlist(hostname: string, allowlist: string[]): boolean {
  const h = hostname.trim().toLowerCase();
  return allowlist.some(allowed => h === allowed || h.endsWith(`.${allowed}`));
}

export function validateAuthorisedDownloadUrl(
  rawUrl: string | undefined | null,
  provider: Extract<UniversalProviderId, 'openverse' | 'wikimedia' | 'freesound'>
): { ok: true; url: string } | { ok: false; reason: string } {
  const safeUrl = validateExternalHttpsUrl(rawUrl);
  if (!safeUrl) {
    return {
      ok: false,
      reason: 'Download URL failed HTTPS and host safety validation (blocked protocol, private address, or prohibited domain).',
    };
  }
  const parsed = new URL(safeUrl);
  const allowlist = PROVIDER_DOWNLOAD_HOST_ALLOWLIST[provider];
  if (!isHostInAllowlist(parsed.hostname, allowlist)) {
    return {
      ok: false,
      reason: `Host "${parsed.hostname}" is not in the authorised direct-download allowlist for ${provider}. Open the original source page to download manually.`,
    };
  }
  return { ok: true, url: safeUrl };
}

/**
 * Verifies binary audio headers so HTML pages, scripts, SVGs, or executables
 * can never be accepted as acquired audio files.
 */
export function hasValidAudioMagicBytes(buffer: Buffer): { valid: boolean; detectedMime: string } {
  if (!buffer || buffer.length < 12) {
    return { valid: false, detectedMime: '' };
  }
  // Reject obvious HTML/XML/SVG/text documents
  const headAscii = buffer.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (
    headAscii.startsWith('<!doctype') ||
    headAscii.startsWith('<html') ||
    headAscii.startsWith('<svg') ||
    headAscii.startsWith('<?xml') ||
    headAscii.startsWith('{')
  ) {
    return { valid: false, detectedMime: '' };
  }

  // WAV: RIFF....WAVE
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { valid: true, detectedMime: 'audio/wav' };
  }

  // OGG / Opus / Vorbis: OggS
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { valid: true, detectedMime: 'audio/ogg' };
  }

  // FLAC: fLaC
  if (buffer.subarray(0, 4).toString('ascii') === 'fLaC') {
    return { valid: true, detectedMime: 'audio/flac' };
  }

  // MP3 with ID3v2 header
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return { valid: true, detectedMime: 'audio/mpeg' };
  }

  // MP3 / AAC ADTS frame sync (0xFF followed by 0xE0..0xFF)
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    const isAdtsAac = (buffer[1] & 0xf6) === 0xf0;
    return { valid: true, detectedMime: isAdtsAac ? 'audio/aac' : 'audio/mpeg' };
  }

  // MP4 / M4A container: ....ftyp
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { valid: true, detectedMime: 'audio/mp4' };
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { valid: true, detectedMime: 'audio/webm' };
  }

  return { valid: false, detectedMime: '' };
}

function inferFormatFromMimeOrUrl(mime?: string, url?: string): { format: string; mimeType: string } {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  if (m === 'audio/mpeg' || m === 'audio/mp3' || m === 'audio/mp32' || m === 'audio/mp31') {
    return { format: 'MP3', mimeType: 'audio/mpeg' };
  }
  if (m === 'audio/ogg' || m === 'application/ogg' || m === 'audio/oga' || m === 'audio/opus') {
    return { format: 'OGG', mimeType: 'audio/ogg' };
  }
  if (m === 'audio/wav' || m === 'audio/x-wav' || m === 'audio/wave') return { format: 'WAV', mimeType: 'audio/wav' };
  if (m === 'audio/flac' || m === 'audio/x-flac') return { format: 'FLAC', mimeType: 'audio/flac' };
  if (m === 'audio/mp4' || m === 'audio/x-m4a' || m === 'audio/m4a') return { format: 'M4A', mimeType: 'audio/mp4' };
  if (m === 'audio/webm') return { format: 'WEBM', mimeType: 'audio/webm' };
  if (m === 'audio/aac') return { format: 'AAC', mimeType: 'audio/aac' };

  const cleanPath = (url || '').split('?')[0].toLowerCase();
  const ext = cleanPath.split('.').pop() || '';
  if (ext === 'mp3' || ext === 'mp32' || ext === 'mp31') return { format: 'MP3', mimeType: 'audio/mpeg' };
  if (ext === 'ogg' || ext === 'oga' || ext === 'opus') return { format: 'OGG', mimeType: 'audio/ogg' };
  if (ext === 'wav') return { format: 'WAV', mimeType: 'audio/wav' };
  if (ext === 'flac') return { format: 'FLAC', mimeType: 'audio/flac' };
  if (ext === 'm4a') return { format: 'M4A', mimeType: 'audio/mp4' };
  if (ext === 'webm') return { format: 'WEBM', mimeType: 'audio/webm' };
  if (ext === 'aac') return { format: 'AAC', mimeType: 'audio/aac' };
  return { format: 'AUDIO', mimeType: m || 'audio/mpeg' };
}

function inferCategory(
  title: string,
  tags: string[],
  providerCategory?: string,
  durationSec?: number
): UniversalAudioCandidate['category'] {
  const blob = `${title} ${tags.join(' ')} ${providerCategory || ''}`.toLowerCase();
  if (/\b(narration|voice|speech|spoken|podcast|interview|vocal)\b/.test(blob)) return 'voice-narration';
  if (/\b(ambient|rain|forest|ocean|wind|nature|atmosphere|drone|background)\b/.test(blob)) return 'ambient';
  if (
    providerCategory === 'sound_effect' ||
    /\b(sfx|sound effect|whoosh|chime|shutter|bell|applause|click|pop|explosion|door|footstep|foley)\b/.test(blob) ||
    (typeof durationSec === 'number' && durationSec > 0 && durationSec <= 8 && !/\b(music|song|piano|guitar|beat)\b/.test(blob))
  ) {
    return 'sound-effects';
  }
  if (/\b(instrumental|piano|acoustic|guitar|strings|orchestral|beat|synth|kalimba|lofi|lo-fi|score)\b/.test(blob)) {
    return 'instrumentals';
  }
  return 'music';
}

function sanitizeSafeFileName(title: string, format: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'acquired-audio';
  const ext = format.toLowerCase();
  const safeExt = AUDIO_EXTENSIONS.has(ext) ? ext : 'mp3';
  return `${base}.${safeExt}`;
}

function mapLicenceFilterToOpenverse(licenceFilter?: string): string | undefined {
  switch ((licenceFilter || '').toUpperCase()) {
    case 'CC0': return 'cc0';
    case 'PD': return 'pdm';
    case 'CC-BY': return 'by';
    case 'CC-BY-SA': return 'by-sa';
    case 'CC-BY-NC': return 'by-nc';
    case 'CC-BY-ND': return 'by-nd';
    default: return undefined;
  }
}

// ============================================================================
// 1. Openverse Audio API Provider (Primary)
// Official Docs: https://api.openverse.org/v1/
// ============================================================================

export class OpenverseAudioProvider {
  readonly id = 'openverse' as const;
  readonly name = 'Openverse Audio';
  readonly docsUrl = 'https://api.openverse.org/v1/';
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private lastState: ProviderAvailabilityState = 'available';
  private lastStateUntil = 0;

  constructor(options?: { fetchImpl?: FetchLike; baseUrl?: string }) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.baseUrl = (options?.baseUrl || 'https://api.openverse.org/v1').replace(/\/$/, '');
  }

  getAvailabilityState(now = Date.now()): ProviderAvailabilityState {
    if (this.lastState !== 'available' && now < this.lastStateUntil) return this.lastState;
    return 'available';
  }

  getStatus(): UniversalProviderStatus {
    const availabilityState = this.getAvailabilityState();
    return {
      id: 'openverse',
      name: this.name,
      enabled: true,
      configured: true,
      availabilityState,
      commercialPermitted: true,
      directDownloadSupported: true,
      requiresAttributionByDefault: true,
      statusNote:
        availabilityState === 'rate_limited'
          ? 'Openverse anonymous rate limit temporarily reached. Wikimedia Commons and local libraries continue working.'
          : availabilityState === 'temporarily_unavailable'
            ? 'Openverse API is temporarily unreachable. Wikimedia Commons and local libraries continue working.'
            : 'Primary no-key open-licence audio search via official Openverse API v1. Individual licences are independently verified before acquisition.',
      docsUrl: this.docsUrl,
    };
  }

  private mapRawItem(raw: Record<string, unknown>, rank: number, fetchedAt: string): UniversalAudioCandidate | null {
    const providerItemId = String(raw.id || '').trim();
    if (!providerItemId) return null;

    const title = stripHtmlTags(raw.title) || 'Untitled Openverse Audio';
    const creator = stripHtmlTags(raw.creator) || 'Unknown creator';
    const creatorUrl = validateExternalHttpsUrl(typeof raw.creator_url === 'string' ? raw.creator_url : undefined);
    const sourcePageUrl =
      validateExternalHttpsUrl(typeof raw.foreign_landing_url === 'string' ? raw.foreign_landing_url : undefined) ||
      `https://openverse.org/audio/${encodeURIComponent(providerItemId)}`;
    const artworkUrl = validateExternalHttpsUrl(typeof raw.thumbnail === 'string' ? raw.thumbnail : undefined);
    const rawAudioUrl = validateExternalHttpsUrl(typeof raw.url === 'string' ? raw.url : undefined);
    const durationMs = Number(raw.duration || 0);
    const durationSec = durationMs > 1000 ? Math.round((durationMs / 1000) * 10) / 10 : Math.max(0, Math.round(durationMs * 10) / 10);
    const { format, mimeType } = inferFormatFromMimeOrUrl(
      typeof raw.filetype === 'string' ? `audio/${raw.filetype}` : undefined,
      rawAudioUrl
    );
    const tags = Array.isArray(raw.tags)
      ? raw.tags
          .map(t => (typeof t === 'string' ? t : typeof (t as { name?: unknown })?.name === 'string' ? String((t as { name: string }).name) : ''))
          .map(t => t.trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const providerCategory = typeof raw.category === 'string' ? raw.category : undefined;
    const category = inferCategory(title, tags, providerCategory, durationSec);

    const rawLicence = typeof raw.license === 'string' ? raw.license : '';
    const licenceVersion = typeof raw.license_version === 'string' ? raw.license_version : '';
    const rawLicenceUrl = typeof raw.license_url === 'string' ? raw.license_url : '';

    // Never trust Openverse as having verified the licence — run through independent engine!
    const decision = evaluateLicencePolicy({
      rawLicence,
      licenceVersion,
      licenceUrl: rawLicenceUrl,
      title,
      creator,
      sourcePageUrl,
      providerLabel: this.name,
    });

    const dlValidation = rawAudioUrl ? validateAuthorisedDownloadUrl(rawAudioUrl, 'openverse') : { ok: false as const, reason: 'No direct audio URL provided by source.' };
    const directDownloadPermitted = dlValidation.ok && decision.acquisitionPermitted;

    return {
      id: `openverse:${providerItemId}`,
      providerItemId,
      provider: 'openverse',
      providerLabel: this.name,
      providerRank: rank,
      title,
      creator,
      creatorUrl,
      artworkUrl,
      durationSec,
      format,
      mimeType,
      sizeBytes: typeof raw.filesize === 'number' ? raw.filesize : undefined,
      sourcePageUrl,
      previewAvailable: Boolean(rawAudioUrl),
      previewUrl: rawAudioUrl,
      downloadUrl: dlValidation.ok ? dlValidation.url : undefined,
      directDownloadPermitted,
      manualDownloadReason: !dlValidation.ok
        ? dlValidation.reason
        : !decision.acquisitionPermitted
          ? decision.blockingReason
          : undefined,
      licenceCode: decision.licenceCode,
      licenceName: decision.licenceName,
      licenceUrl: decision.licenceUrl,
      attributionRequired: decision.requiresAttribution,
      attributionText: decision.detailedRights.attributionText,
      commercialUse: decision.detailedRights.commercialUse,
      modificationPermitted: decision.detailedRights.editingAndModification,
      syncPermitted: decision.detailedRights.audiovisualSync,
      rightsReviewStatus: decision.reviewStatus,
      rightsSummary: decision.guidance,
      detailedRights: decision.detailedRights,
      licenceDecision: decision,
      category,
      tags,
      description: stripHtmlTags(raw.attribution || raw.description || '') || undefined,
      fetchedAt,
    };
  }

  async search(params: {
    query: string;
    creator?: string;
    licence?: string;
    category?: UniversalSearchCategory;
    limit: number;
    page?: number;
  }): Promise<UniversalProviderSearchBucket> {
    const fetchedAt = new Date().toISOString();
    const page = Math.max(1, Math.min(20, Math.floor(Number(params.page) || 1)));
    const pageSize = Math.max(1, Math.min(20, params.limit));
    const url = new URL(`${this.baseUrl}/audio/`);
    url.searchParams.set('q', params.query);
    url.searchParams.set('page_size', String(pageSize));
    url.searchParams.set('page', String(page));

    if (params.creator?.trim()) {
      url.searchParams.set('creator', params.creator.trim().slice(0, 80));
    }
    const ovLicence = mapLicenceFilterToOpenverse(params.licence);
    if (ovLicence) {
      url.searchParams.set('license', ovLicence);
    } else if (params.category === 'public-domain') {
      url.searchParams.set('license', 'cc0,pdm');
    } else if (params.category === 'creative-commons') {
      url.searchParams.set('license', 'by,by-sa,by-nc');
    }
    if (params.category === 'sound-effects') {
      url.searchParams.set('category', 'sound_effect');
    } else if (params.category === 'music' || params.category === 'instrumentals') {
      url.searchParams.set('category', 'music');
    }

    try {
      const response = await this.fetchImpl(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(9000),
      });

      if (response.status === 429) {
        this.lastState = 'rate_limited';
        this.lastStateUntil = Date.now() + 60 * 1000;
        return {
          provider: 'openverse',
          providerLabel: this.name,
          available: false,
          availabilityState: 'rate_limited',
          cached: false,
          fetchedAt,
          page,
          error: 'Openverse API rate limit temporarily reached. Wikimedia Commons and local audio remain available.',
          rankingNote: 'Openverse relevance ranking',
          items: [],
        };
      }
      if (!response.ok) {
        this.lastState = 'temporarily_unavailable';
        this.lastStateUntil = Date.now() + 45 * 1000;
        return {
          provider: 'openverse',
          providerLabel: this.name,
          available: false,
          availabilityState: 'temporarily_unavailable',
          cached: false,
          fetchedAt,
          page,
          error: `Openverse Audio API returned HTTP ${response.status}. Other providers continue working.`,
          rankingNote: 'Openverse relevance ranking',
          items: [],
        };
      }

      const data = (await response.json()) as {
        result_count?: number;
        page_count?: number;
        results?: Array<Record<string, unknown>>;
      };
      this.lastState = 'available';
      this.lastStateUntil = 0;

      const offsetRank = (page - 1) * pageSize;
      const items = (Array.isArray(data.results) ? data.results : [])
        .map((row, idx) => this.mapRawItem(row, offsetRank + idx + 1, fetchedAt))
        .filter((x): x is UniversalAudioCandidate => Boolean(x));

      const pageCount = typeof data.page_count === 'number' && data.page_count > 0
        ? Math.min(20, data.page_count)
        : undefined;
      const hasNextPage = pageCount ? page < pageCount : items.length === pageSize && page < 20;

      return {
        provider: 'openverse',
        providerLabel: this.name,
        available: true,
        availabilityState: 'available',
        cached: false,
        fetchedAt,
        totalEstimate: typeof data.result_count === 'number' ? data.result_count : items.length,
        page,
        pageCount,
        hasNextPage,
        rankingNote: 'Ranked by Openverse official relevance (each licence independently evaluated — always recheck original source)',
        items,
      };
    } catch {
      this.lastState = 'temporarily_unavailable';
      this.lastStateUntil = Date.now() + 45 * 1000;
      return {
        provider: 'openverse',
        providerLabel: this.name,
        available: false,
        availabilityState: 'temporarily_unavailable',
        cached: false,
        fetchedAt,
        page,
        error: 'Could not reach Openverse Audio API right now. Wikimedia Commons and local audio remain available.',
        rankingNote: 'Openverse relevance ranking',
        items: [],
      };
    }
  }

  async getItemMetadata(providerItemId: string): Promise<UniversalAudioCandidate | null> {
    const cleanId = providerItemId.trim();
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(cleanId)) return null;
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/audio/${encodeURIComponent(cleanId)}/`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) return null;
      const raw = (await response.json()) as Record<string, unknown>;
      return this.mapRawItem(raw, 1, new Date().toISOString());
    } catch {
      return null;
    }
  }
}

// ============================================================================
// 2. Wikimedia Commons MediaWiki API Provider (Secondary)
// Official Docs: https://www.mediawiki.org/wiki/API:Main_page
// ============================================================================

export class WikimediaCommonsAudioProvider {
  readonly id = 'wikimedia' as const;
  readonly name = 'Wikimedia Commons';
  readonly docsUrl = 'https://commons.wikimedia.org/w/api.php';
  private readonly fetchImpl: FetchLike;
  private readonly apiUrl: string;
  private lastState: ProviderAvailabilityState = 'available';
  private lastStateUntil = 0;

  constructor(options?: { fetchImpl?: FetchLike; apiUrl?: string }) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.apiUrl = options?.apiUrl || 'https://commons.wikimedia.org/w/api.php';
  }

  getAvailabilityState(now = Date.now()): ProviderAvailabilityState {
    if (this.lastState !== 'available' && now < this.lastStateUntil) return this.lastState;
    return 'available';
  }

  getStatus(): UniversalProviderStatus {
    const availabilityState = this.getAvailabilityState();
    return {
      id: 'wikimedia',
      name: this.name,
      enabled: true,
      configured: true,
      availabilityState,
      commercialPermitted: true,
      directDownloadSupported: true,
      requiresAttributionByDefault: true,
      statusNote:
        availabilityState === 'rate_limited'
          ? 'Wikimedia Commons is temporarily rate-limiting requests. Openverse and local libraries continue working.'
          : availabilityState === 'temporarily_unavailable'
            ? 'Wikimedia Commons search is temporarily busy or unreachable. Openverse and local libraries continue working.'
            : 'Secondary no-key open-archive discovery via official MediaWiki API. Uncertain licence metadata is flagged for manual review.',
      docsUrl: this.docsUrl,
    };
  }

  private mapPage(page: Record<string, unknown>, rank: number, fetchedAt: string): UniversalAudioCandidate | null {
    const titleRaw = typeof page.title === 'string' ? page.title : '';
    const imageinfo = Array.isArray(page.imageinfo) ? (page.imageinfo[0] as Record<string, unknown> | undefined) : undefined;
    if (!titleRaw || !imageinfo) return null;

    const mediatype = String(imageinfo.mediatype || '').toUpperCase();
    const mime = String(imageinfo.mime || '').toLowerCase();
    const directUrl = validateExternalHttpsUrl(typeof imageinfo.url === 'string' ? imageinfo.url : undefined);
    const ext = (directUrl || titleRaw).split('?')[0].split('.').pop()?.toLowerCase() || '';

    const isAudio =
      mediatype === 'AUDIO' ||
      mime.startsWith('audio/') ||
      mime === 'application/ogg' ||
      AUDIO_EXTENSIONS.has(ext);
    if (!isAudio || !directUrl) return null;

    const extmeta = (imageinfo.extmetadata && typeof imageinfo.extmetadata === 'object'
      ? imageinfo.extmetadata
      : {}) as Record<string, { value?: string }>;

    const objectName = stripHtmlTags(extmeta.ObjectName?.value);
    const cleanFileTitle = titleRaw.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
    const title = objectName || cleanFileTitle || 'Wikimedia Audio File';
    const creator = stripHtmlTags(extmeta.Artist?.value || extmeta.Credit?.value) || 'Wikimedia Commons contributor';
    const description = stripHtmlTags(extmeta.ImageDescription?.value) || undefined;
    const licenceShort = stripHtmlTags(extmeta.LicenseShortName?.value || extmeta.UsageTerms?.value || '');
    const licenceUrl = validateExternalHttpsUrl(extmeta.LicenseUrl?.value);
    const sourcePageUrl =
      validateExternalHttpsUrl(typeof imageinfo.descriptionurl === 'string' ? imageinfo.descriptionurl : undefined) ||
      `https://commons.wikimedia.org/wiki/${encodeURIComponent(titleRaw.replace(/\s+/g, '_'))}`;

    const durationSec = typeof imageinfo.duration === 'number' && Number.isFinite(imageinfo.duration)
      ? Math.round(imageinfo.duration * 10) / 10
      : 0;
    const sizeBytes = typeof imageinfo.size === 'number' ? imageinfo.size : undefined;
    const { format, mimeType } = inferFormatFromMimeOrUrl(mime, directUrl);

    const baseDecision = evaluateLicencePolicy({
      rawLicence: licenceShort,
      licenceUrl,
      title,
      creator,
      sourcePageUrl,
      providerLabel: this.name,
    });

    // Wikimedia Commons extmetadata can be incomplete or ambiguous; flag uncertain entries explicitly for manual review.
    const uncertainLicence = !licenceShort || baseDecision.licenceCode === 'CUSTOM' || (!licenceUrl && baseDecision.licenceCode !== 'CC0' && baseDecision.licenceCode !== 'PD');
    const decision =
      uncertainLicence && baseDecision.reviewStatus !== 'unverified-blocked' && baseDecision.reviewStatus !== 'no-derivatives-blocked'
        ? {
            ...baseDecision,
            reviewStatus: 'manual-review-required' as const,
            requiresManualReview: true,
            guidance: `${baseDecision.guidance} Verify the original Wikimedia Commons file description page before approving this audio.`,
          }
        : baseDecision;

    const dlValidation = validateAuthorisedDownloadUrl(directUrl, 'wikimedia');
    const directDownloadPermitted = dlValidation.ok && decision.acquisitionPermitted;
    const tags = [ext, licenceShort].filter(Boolean).slice(0, 8);
    const category = inferCategory(`${title} ${description || ''}`, tags, undefined, durationSec);

    return {
      id: `wikimedia:${titleRaw}`,
      providerItemId: titleRaw,
      provider: 'wikimedia',
      providerLabel: this.name,
      providerRank: rank,
      title,
      creator,
      durationSec,
      format,
      mimeType,
      sizeBytes,
      sourcePageUrl,
      previewAvailable: Boolean(directUrl),
      previewUrl: directUrl,
      downloadUrl: dlValidation.ok ? dlValidation.url : undefined,
      directDownloadPermitted,
      manualDownloadReason: !dlValidation.ok
        ? dlValidation.reason
        : !decision.acquisitionPermitted
          ? decision.blockingReason
          : undefined,
      licenceCode: decision.licenceCode,
      licenceName: decision.licenceName,
      licenceUrl: decision.licenceUrl,
      attributionRequired: decision.requiresAttribution,
      attributionText: decision.detailedRights.attributionText,
      commercialUse: decision.detailedRights.commercialUse,
      modificationPermitted: decision.detailedRights.editingAndModification,
      syncPermitted: decision.detailedRights.audiovisualSync,
      rightsReviewStatus: decision.reviewStatus,
      rightsSummary: decision.guidance,
      detailedRights: decision.detailedRights,
      licenceDecision: decision,
      category,
      tags,
      description,
      fetchedAt,
    };
  }

  async search(params: {
    query: string;
    creator?: string;
    licence?: string;
    category?: UniversalSearchCategory;
    limit: number;
  }): Promise<UniversalProviderSearchBucket> {
    const fetchedAt = new Date().toISOString();
    const terms = [params.query];
    if (params.creator?.trim()) terms.push(params.creator.trim());
    // Bias Wikimedia File: namespace query cleanly toward audio files
    const searchExpr = `${terms.join(' ')} filetype:audio`;

    const url = new URL(this.apiUrl);
    url.searchParams.set('action', 'query');
    url.searchParams.set('generator', 'search');
    url.searchParams.set('gsrnamespace', '6');
    url.searchParams.set('gsrsearch', searchExpr);
    url.searchParams.set('gsrlimit', String(Math.max(1, Math.min(20, params.limit))));
    url.searchParams.set('prop', 'imageinfo');
    url.searchParams.set('iiprop', 'url|size|mime|extmetadata|mediatype');
    url.searchParams.set('format', 'json');
    url.searchParams.set('origin', '*');

    try {
      const response = await this.fetchImpl(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(9000),
      });

      if (response.status === 429) {
        this.lastState = 'rate_limited';
        this.lastStateUntil = Date.now() + 60 * 1000;
        return {
          provider: 'wikimedia',
          providerLabel: this.name,
          available: false,
          availabilityState: 'rate_limited',
          cached: false,
          fetchedAt,
          error: 'Wikimedia Commons rate limit reached temporarily. Openverse and local audio remain available.',
          rankingNote: 'MediaWiki search ranking',
          items: [],
        };
      }

      if (!response.ok) {
        this.lastState = 'temporarily_unavailable';
        this.lastStateUntil = Date.now() + 45 * 1000;
        return {
          provider: 'wikimedia',
          providerLabel: this.name,
          available: false,
          availabilityState: 'temporarily_unavailable',
          cached: false,
          fetchedAt,
          error: `Wikimedia Commons API returned HTTP ${response.status}. Other providers continue working.`,
          rankingNote: 'MediaWiki search ranking',
          items: [],
        };
      }

      const data = (await response.json()) as {
        error?: { code?: string; info?: string };
        query?: { pages?: Record<string, Record<string, unknown>> };
      };
      if (data.error) {
        this.lastState = 'temporarily_unavailable';
        this.lastStateUntil = Date.now() + 45 * 1000;
        return {
          provider: 'wikimedia',
          providerLabel: this.name,
          available: false,
          availabilityState: 'temporarily_unavailable',
          cached: false,
          fetchedAt,
          error:
            data.error.code === 'cirrussearch-too-busy-error'
              ? 'Wikimedia Commons search is temporarily busy. Openverse and local audio remain available.'
              : data.error.info || 'Wikimedia Commons search returned an API error.',
          rankingNote: 'MediaWiki search ranking',
          items: [],
        };
      }
      this.lastState = 'available';
      this.lastStateUntil = 0;

      const pages = data.query?.pages ? Object.values(data.query.pages) : [];
      pages.sort((a, b) => Number(a.index || 999) - Number(b.index || 999));

      let items = pages
        .map((p, idx) => this.mapPage(p, idx + 1, fetchedAt))
        .filter((x): x is UniversalAudioCandidate => Boolean(x));

      if (params.licence && params.licence !== 'all') {
        const wanted = normalizeLicenceCode(params.licence, null);
        items = items.filter(i => i.licenceCode === wanted);
      }

      return {
        provider: 'wikimedia',
        providerLabel: this.name,
        available: true,
        availabilityState: 'available',
        cached: false,
        fetchedAt,
        totalEstimate: items.length,
        rankingNote: 'Ranked by MediaWiki search relevance (original file descriptions verified before approval)',
        items,
      };
    } catch {
      this.lastState = 'temporarily_unavailable';
      this.lastStateUntil = Date.now() + 45 * 1000;
      return {
        provider: 'wikimedia',
        providerLabel: this.name,
        available: false,
        availabilityState: 'temporarily_unavailable',
        cached: false,
        fetchedAt,
        error: 'Could not reach Wikimedia Commons API right now. Openverse and local audio remain available.',
        rankingNote: 'MediaWiki search ranking',
        items: [],
      };
    }
  }

  async getItemMetadata(fileTitle: string): Promise<UniversalAudioCandidate | null> {
    const normalized = fileTitle.trim();
    if (!normalized || normalized.length > 260) return null;
    const titleWithPrefix = normalized.startsWith('File:') ? normalized : `File:${normalized}`;
    const url = new URL(this.apiUrl);
    url.searchParams.set('action', 'query');
    url.searchParams.set('titles', titleWithPrefix);
    url.searchParams.set('prop', 'imageinfo');
    url.searchParams.set('iiprop', 'url|size|mime|extmetadata|mediatype');
    url.searchParams.set('format', 'json');

    try {
      const response = await this.fetchImpl(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        query?: { pages?: Record<string, Record<string, unknown>> };
      };
      const firstPage = data.query?.pages ? Object.values(data.query.pages)[0] : undefined;
      if (!firstPage || 'missing' in firstPage) return null;
      return this.mapPage(firstPage, 1, new Date().toISOString());
    } catch {
      return null;
    }
  }
}

// ============================================================================
// 3. Optional Freesound Adapter (Disabled by default in commercial configuration)
// Official Docs: https://freesound.org/docs/api/
// ============================================================================

export class FreesoundAudioProvider {
  readonly id = 'freesound' as const;
  readonly name = 'Freesound';
  readonly docsUrl = 'https://freesound.org/docs/api/';
  private readonly fetchImpl: FetchLike;
  private readonly getApiKey: () => string;
  private readonly isCommercialApproved: () => boolean;
  private readonly getOAuthToken: () => string;

  constructor(options?: {
    fetchImpl?: FetchLike;
    apiKey?: string;
    commercialApproved?: boolean;
    oauthToken?: string;
  }) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.getApiKey = () => (options?.apiKey ?? process.env.FREESOUND_API_KEY ?? '').trim();
    this.isCommercialApproved = () =>
      options?.commercialApproved !== undefined
        ? options.commercialApproved
        : String(process.env.FREESOUND_COMMERCIAL_APPROVED || '').toLowerCase() === 'true';
    this.getOAuthToken = () => (options?.oauthToken ?? process.env.FREESOUND_OAUTH_ACCESS_TOKEN ?? '').trim();
  }

  isEnabled(): boolean {
    // Strictly disabled in default commercial configuration unless BOTH key and commercial approval flag are set
    return Boolean(this.getApiKey()) && this.isCommercialApproved();
  }

  getStatus(): UniversalProviderStatus {
    const hasKey = Boolean(this.getApiKey());
    const approved = this.isCommercialApproved();
    const enabled = hasKey && approved;
    const availabilityState: ProviderAvailabilityState = enabled
      ? 'available'
      : hasKey && !approved
        ? 'requires_authorization'
        : 'disabled';
    return {
      id: 'freesound',
      name: this.name,
      enabled,
      configured: hasKey,
      availabilityState,
      commercialPermitted: approved,
      directDownloadSupported: enabled && Boolean(this.getOAuthToken()),
      requiresAttributionByDefault: true,
      statusNote: enabled
        ? 'Freesound commercial API access is active. Single key rate-limit compliance enforced.'
        : 'Disabled by default in commercial configuration. Freesound free API terms cover non-commercial use only; commercial use requires separate written permission (set FREESOUND_API_KEY and FREESOUND_COMMERCIAL_APPROVED=true).',
      docsUrl: this.docsUrl,
    };
  }

  private mapRawSound(raw: Record<string, unknown>, rank: number, fetchedAt: string): UniversalAudioCandidate | null {
    const soundId = String(raw.id || '').trim();
    if (!soundId) return null;
    const title = stripHtmlTags(raw.name) || 'Untitled Freesound Effect';
    const creator = stripHtmlTags(raw.username) || 'Freesound creator';
    const sourcePageUrl =
      validateExternalHttpsUrl(typeof raw.url === 'string' ? raw.url : undefined) ||
      `https://freesound.org/s/${encodeURIComponent(soundId)}/`;
    const previews = (raw.previews && typeof raw.previews === 'object' ? raw.previews : {}) as Record<string, string>;
    const previewUrl = validateExternalHttpsUrl(previews['preview-hq-mp3'] || previews['preview-lq-mp3']);
    const hasOAuth = Boolean(this.getOAuthToken());
    const oauthDownloadUrl = hasOAuth
      ? `https://freesound.org/apiv2/sounds/${encodeURIComponent(soundId)}/download/`
      : undefined;
    const durationSec = typeof raw.duration === 'number' ? Math.round(raw.duration * 10) / 10 : 0;
    const rawLicenceUrl = typeof raw.license === 'string' ? raw.license : '';
    const decision = evaluateLicencePolicy({
      rawLicence: rawLicenceUrl,
      licenceUrl: rawLicenceUrl,
      title,
      creator,
      sourcePageUrl,
      providerLabel: this.name,
    });
    const tags = Array.isArray(raw.tags) ? raw.tags.map(t => String(t)).slice(0, 12) : [];
    const { format, mimeType } = inferFormatFromMimeOrUrl(
      typeof raw.type === 'string' ? `audio/${raw.type}` : 'audio/mpeg',
      previewUrl
    );
    const directDownloadPermitted = Boolean(oauthDownloadUrl && decision.acquisitionPermitted);

    return {
      id: `freesound:${soundId}`,
      providerItemId: soundId,
      provider: 'freesound',
      providerLabel: this.name,
      providerRank: rank,
      title,
      creator,
      durationSec,
      format,
      mimeType,
      sizeBytes: typeof raw.filesize === 'number' ? raw.filesize : undefined,
      sourcePageUrl,
      previewAvailable: Boolean(previewUrl),
      previewUrl,
      downloadUrl: oauthDownloadUrl,
      directDownloadPermitted,
      manualDownloadReason: !hasOAuth
        ? 'Original Freesound file download requires Freesound OAuth2 authorisation. Open the Freesound page to download manually.'
        : !decision.acquisitionPermitted
          ? decision.blockingReason
          : undefined,
      licenceCode: decision.licenceCode,
      licenceName: decision.licenceName,
      licenceUrl: decision.licenceUrl,
      attributionRequired: decision.requiresAttribution,
      attributionText: decision.detailedRights.attributionText,
      commercialUse: decision.detailedRights.commercialUse,
      modificationPermitted: decision.detailedRights.editingAndModification,
      syncPermitted: decision.detailedRights.audiovisualSync,
      rightsReviewStatus: decision.reviewStatus,
      rightsSummary: decision.guidance,
      detailedRights: decision.detailedRights,
      licenceDecision: decision,
      category: inferCategory(title, tags, 'sound_effect', durationSec),
      tags,
      description: stripHtmlTags(raw.description) || undefined,
      fetchedAt,
    };
  }

  async search(params: { query: string; limit: number }): Promise<UniversalProviderSearchBucket> {
    const fetchedAt = new Date().toISOString();
    if (!this.isEnabled()) {
      return {
        provider: 'freesound',
        providerLabel: this.name,
        available: false,
        availabilityState: this.getStatus().availabilityState,
        cached: false,
        fetchedAt,
        error: this.getStatus().statusNote,
        rankingNote: 'Freesound relevance ranking (disabled in default commercial configuration)',
        items: [],
      };
    }

    const url = new URL('https://freesound.org/apiv2/search/text/');
    url.searchParams.set('query', params.query);
    url.searchParams.set('page_size', String(Math.max(1, Math.min(15, params.limit))));
    url.searchParams.set('fields', 'id,name,username,url,license,duration,type,filesize,tags,description,previews');

    try {
      const response = await this.fetchImpl(url.toString(), {
        headers: {
          Authorization: `Token ${this.getApiKey()}`,
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(9000),
      });
      if (response.status === 429) {
        return {
          provider: 'freesound',
          providerLabel: this.name,
          available: false,
          availabilityState: 'rate_limited',
          cached: false,
          fetchedAt,
          error: 'Freesound API rate limit reached temporarily.',
          rankingNote: 'Freesound relevance ranking',
          items: [],
        };
      }
      if (response.status === 401 || response.status === 403) {
        return {
          provider: 'freesound',
          providerLabel: this.name,
          available: false,
          availabilityState: 'requires_authorization',
          cached: false,
          fetchedAt,
          error: 'Freesound API credentials were rejected.',
          rankingNote: 'Freesound relevance ranking',
          items: [],
        };
      }
      if (!response.ok) {
        return {
          provider: 'freesound',
          providerLabel: this.name,
          available: false,
          availabilityState: 'temporarily_unavailable',
          cached: false,
          fetchedAt,
          error: `Freesound API returned HTTP ${response.status}.`,
          rankingNote: 'Freesound relevance ranking',
          items: [],
        };
      }
      const data = (await response.json()) as { count?: number; results?: Array<Record<string, unknown>> };
      const items = (Array.isArray(data.results) ? data.results : [])
        .map((row, idx) => this.mapRawSound(row, idx + 1, fetchedAt))
        .filter((x): x is UniversalAudioCandidate => Boolean(x));

      return {
        provider: 'freesound',
        providerLabel: this.name,
        available: true,
        availabilityState: 'available',
        cached: false,
        fetchedAt,
        totalEstimate: typeof data.count === 'number' ? data.count : items.length,
        rankingNote: 'Ranked by Freesound text relevance',
        items,
      };
    } catch {
      return {
        provider: 'freesound',
        providerLabel: this.name,
        available: false,
        availabilityState: 'temporarily_unavailable',
        cached: false,
        fetchedAt,
        error: 'Could not reach Freesound API right now.',
        rankingNote: 'Freesound relevance ranking',
        items: [],
      };
    }
  }

  async getItemMetadata(soundId: string): Promise<UniversalAudioCandidate | null> {
    if (!this.isEnabled() || !/^\d{1,12}$/.test(soundId.trim())) return null;
    try {
      const response = await this.fetchImpl(
        `https://freesound.org/apiv2/sounds/${encodeURIComponent(soundId.trim())}/?fields=id,name,username,url,license,duration,type,filesize,tags,description,previews`,
        {
          headers: {
            Authorization: `Token ${this.getApiKey()}`,
            Accept: 'application/json',
            'User-Agent': USER_AGENT,
          },
          signal: AbortSignal.timeout(9000),
        }
      );
      if (!response.ok) return null;
      const raw = (await response.json()) as Record<string, unknown>;
      return this.mapRawSound(raw, 1, new Date().toISOString());
    } catch {
      return null;
    }
  }

  getOAuthHeader(): Record<string, string> {
    const token = this.getOAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }
}

// ============================================================================
// 4. Universal Audio Orchestrator & Authorised Acquisition Engine
// ============================================================================

export class UniversalAudioService {
  readonly openverse: OpenverseAudioProvider;
  readonly wikimedia: WikimediaCommonsAudioProvider;
  readonly freesound: FreesoundAudioProvider;
  readonly searchRateLimiter: SlidingWindowRateLimiter;
  readonly acquireRateLimiter: SlidingWindowRateLimiter;
  private readonly musicDiscovery?: MusicDiscoveryService;
  private readonly ffmpegExtractor?: FfmpegAudioExtractor;
  private readonly fetchImpl: FetchLike;
  private readonly cache = new Map<string, CacheItem<unknown>>();
  private readonly cacheTtlMs: number;

  constructor(options?: {
    openverse?: OpenverseAudioProvider;
    wikimedia?: WikimediaCommonsAudioProvider;
    freesound?: FreesoundAudioProvider;
    musicDiscovery?: MusicDiscoveryService;
    ffmpegExtractor?: FfmpegAudioExtractor;
    fetchImpl?: FetchLike;
    cacheTtlMs?: number;
  }) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.openverse = options?.openverse ?? new OpenverseAudioProvider({ fetchImpl: this.fetchImpl });
    this.wikimedia = options?.wikimedia ?? new WikimediaCommonsAudioProvider({ fetchImpl: this.fetchImpl });
    this.freesound = options?.freesound ?? new FreesoundAudioProvider({ fetchImpl: this.fetchImpl });
    this.musicDiscovery = options?.musicDiscovery;
    this.ffmpegExtractor = options?.ffmpegExtractor;
    this.cacheTtlMs = options?.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.searchRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
    this.acquireRateLimiter = new SlidingWindowRateLimiter(10, 60_000);
  }

  private getCached<T>(key: string): T | null {
    const hit = this.cache.get(key);
    if (!hit) return null;
    if (hit.expiresAt < Date.now()) {
      this.cache.delete(key);
      return null;
    }
    return hit.value as T;
  }

  private setCached<T>(key: string, value: T, ttlMs = this.cacheTtlMs): void {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    if (this.cache.size > 250) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
  }

  getProviderStatuses(): UniversalProviderStatus[] {
    const ytStatus = this.musicDiscovery?.youtubeProvider.getStatus();
    const ytConfigured = ytStatus
      ? ytStatus.configured
      : Boolean((process.env.YOUTUBE_DATA_API_KEY || '').trim());
    const ytAvailabilityState: ProviderAvailabilityState = ytStatus
      ? ytStatus.availabilityState
      : ytConfigured
        ? 'available'
        : 'not_configured';
    return [
      this.openverse.getStatus(),
      this.wikimedia.getStatus(),
      this.freesound.getStatus(),
      {
        id: 'youtube-discovery',
        name: 'YouTube Data API v3',
        enabled: ytConfigured && ytAvailabilityState === 'available',
        configured: ytConfigured,
        availabilityState: ytAvailabilityState,
        commercialPermitted: false,
        directDownloadSupported: false,
        requiresAttributionByDefault: true,
        statusNote: ytStatus
          ? ytStatus.note
          : ytConfigured
            ? 'Discovery & visible official IFrame preview only. Never downloaded, extracted, or saved as an audio asset.'
            : 'Optional YouTube discovery (set YOUTUBE_DATA_API_KEY for live YouTube search). Strictly preview-only; never downloaded or extracted.',
        docsUrl: 'https://developers.google.com/youtube/v3',
      },
    ];
  }

  getProviderHealthReport(): {
    checkedAt: string;
    overall: 'healthy' | 'degraded';
    noKeyDiscoveryAvailable: boolean;
    providers: UniversalProviderStatus[];
  } {
    const providers = this.getProviderStatuses();
    const openverseOk = providers.find(p => p.id === 'openverse')?.availabilityState === 'available';
    const wikimediaOk = providers.find(p => p.id === 'wikimedia')?.availabilityState === 'available';
    const noKeyDiscoveryAvailable = openverseOk || wikimediaOk;
    return {
      checkedAt: new Date().toISOString(),
      overall: noKeyDiscoveryAvailable ? 'healthy' : 'degraded',
      noKeyDiscoveryAvailable,
      providers,
    };
  }

  async searchUniversal(params: {
    query: string;
    providers?: string[];
    category?: UniversalSearchCategory;
    licence?: string;
    creator?: string;
    region?: string;
    limit?: number;
    page?: number;
  }): Promise<UniversalSearchResponse> {
    const query = sanitizeMusicQuery(params.query);
    const limit = Math.max(1, Math.min(15, Number(params.limit) || 10));
    const page = Math.max(1, Math.min(20, Math.floor(Number(params.page) || 1)));
    const category = params.category || 'all';
    const licence = params.licence || 'all';
    const creator = sanitizeMusicQuery(params.creator || '');
    const region = (params.region || 'NG').toUpperCase();
    const fetchedAt = new Date().toISOString();
    const directSearchUrl = buildYouTubeDirectSearchUrl(query);

    if (!query) {
      const ytStatus = this.musicDiscovery?.youtubeProvider.getStatus();
      return {
        query: '',
        fetchedAt,
        providers: this.getProviderStatuses(),
        buckets: [],
        youtubeDiscovery: {
          available: false,
          availabilityState: ytStatus?.availabilityState ?? 'not_configured',
          directSearchUrl,
          entries: [],
        },
      };
    }

    const requested = new Set(
      params.providers && params.providers.length > 0
        ? params.providers.map(p => p.toLowerCase().trim())
        : ['openverse', 'wikimedia', 'youtube-discovery']
    );

    const cacheKey = `search:${query.toLowerCase()}:${Array.from(requested).sort().join(',')}:${category}:${licence}:${creator.toLowerCase()}:${region}:${limit}:p${page}`;
    const cached = this.getCached<UniversalSearchResponse>(cacheKey);
    if (cached) {
      return {
        ...cached,
        providers: this.getProviderStatuses(),
        buckets: cached.buckets.map(b => ({ ...b, cached: true })),
      };
    }

    const tasks: Array<Promise<UniversalProviderSearchBucket>> = [];

    if (requested.has('openverse')) {
      tasks.push(this.openverse.search({ query, creator, licence, category, limit, page }));
    }
    if (requested.has('wikimedia') && page === 1) {
      tasks.push(this.wikimedia.search({ query, creator, licence, category, limit }));
    }
    if (requested.has('freesound') && page === 1) {
      tasks.push(this.freesound.search({ query, limit }));
    }

    const ytPromise: Promise<UniversalSearchResponse['youtubeDiscovery']> =
      requested.has('youtube-discovery') && page === 1 && this.musicDiscovery
        ? this.musicDiscovery
            .searchYouTube({ query, region, limit: Math.min(8, limit) })
            .then(res => ({
              available: res.available,
              availabilityState: res.availabilityState,
              unavailableReason: res.unavailableReason,
              directSearchUrl: res.directSearchUrl,
              entries: res.tracks
                .filter(t => Boolean(t.youtubeVideoId))
                .map<YouTubeDiscoveryEntry>((t, idx) => ({
                  entryKind: 'youtube-discovery-only',
                  id: `yt-disc-${t.youtubeVideoId}`,
                  youtubeVideoId: t.youtubeVideoId!,
                  title: t.title,
                  channelTitle: t.artist,
                  artworkUrl: validateExternalHttpsUrl(t.artworkUrl),
                  durationSec: t.durationSec,
                  watchUrl: t.externalUrl || `https://www.youtube.com/watch?v=${t.youtubeVideoId}`,
                  youtubeMusicUrl: t.youtubeMusicUrl,
                  embeddable: t.embeddable !== false,
                  publishedAt: t.publishedAt,
                  viewCount: t.viewCount,
                  providerLabel: 'YouTube Data API v3',
                  providerRank: idx + 1,
                  rightsReviewStatus: 'discovery-only',
                  attributionNotice: 'Preview only via official visible YouTube IFrame Player. Cannot be downloaded or used in video exports.',
                })),
            }))
            .catch(() => ({
              available: false,
              availabilityState: 'temporarily_unavailable' as const,
              unavailableReason: 'YouTube Data API v3 discovery is temporarily unavailable. Use "Search directly on YouTube" or browse Openverse and Wikimedia Commons.',
              directSearchUrl,
              entries: [],
            }))
        : Promise.resolve({
            available: false,
            availabilityState: this.musicDiscovery?.youtubeProvider.getAvailabilityState() ?? 'not_configured',
            unavailableReason: requested.has('youtube-discovery') && page === 1
              ? 'YouTube Data API is not configured on this server. Use "Search directly on YouTube", paste a YouTube video link to preview it visibly, or search Openverse and Wikimedia Commons.'
              : undefined,
            directSearchUrl,
            entries: [],
          });

    const [settledBuckets, youtubeDiscovery] = await Promise.all([
      Promise.allSettled(tasks),
      ytPromise,
    ]);

    const buckets: UniversalProviderSearchBucket[] = settledBuckets
      .filter((r): r is PromiseFulfilledResult<UniversalProviderSearchBucket> => r.status === 'fulfilled')
      .map(r => r.value);

    const response: UniversalSearchResponse = {
      query,
      fetchedAt,
      providers: this.getProviderStatuses(),
      buckets,
      youtubeDiscovery,
    };

    if (buckets.some(b => b.available)) {
      const allSucceeded = buckets.every(b => b.available);
      this.setCached(cacheKey, response, allSucceeded ? this.cacheTtlMs : 45_000);
    }

    return response;
  }

  async fetchAuthoritativeMetadata(
    provider: Extract<UniversalProviderId, 'openverse' | 'wikimedia' | 'freesound'>,
    providerItemId: string
  ): Promise<UniversalAudioCandidate | null> {
    const cacheKey = `meta:${provider}:${providerItemId}`;
    const cached = this.getCached<UniversalAudioCandidate>(cacheKey);
    if (cached) return cached;

    let item: UniversalAudioCandidate | null = null;
    if (provider === 'openverse') {
      item = await this.openverse.getItemMetadata(providerItemId);
    } else if (provider === 'wikimedia') {
      item = await this.wikimedia.getItemMetadata(providerItemId);
    } else if (provider === 'freesound') {
      item = await this.freesound.getItemMetadata(providerItemId);
    }

    if (item) {
      this.setCached(cacheKey, item, 5 * 60 * 1000);
    }
    return item;
  }

  private async fetchAuthorisedAudioBinary(
    initialUrl: string,
    provider: Extract<UniversalProviderId, 'openverse' | 'wikimedia' | 'freesound'>,
    extraHeaders?: Record<string, string>
  ): Promise<{ buffer: Buffer; contentType: string; finalUrl: string }> {
    let currentUrl = initialUrl;
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const check = validateAuthorisedDownloadUrl(currentUrl, provider);
      if (!check.ok) {
        const err = new Error(check.reason) as Error & { statusCode?: number; code?: string };
        err.statusCode = 422;
        err.code = 'MANUAL_DOWNLOAD_REQUIRED';
        throw err;
      }

      const response = await this.fetchImpl(check.url, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'audio/*, application/ogg;q=0.9, application/octet-stream;q=0.5',
          ...(extraHeaders || {}),
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECT_HOPS) {
          const err = new Error('Too many redirects from audio source. Open the original source page to download manually.') as Error & {
            statusCode?: number;
            code?: string;
          };
          err.statusCode = 422;
          err.code = 'MANUAL_DOWNLOAD_REQUIRED';
          throw err;
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      if (!response.ok) {
        const err = new Error(`Audio source returned HTTP ${response.status}. Open the source page to download manually.`) as Error & {
          statusCode?: number;
          code?: string;
        };
        err.statusCode = 502;
        err.code = 'PROVIDER_DOWNLOAD_FAILED';
        throw err;
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_ACQUIRE_BYTES) {
        const err = new Error(`Audio file exceeds the ${Math.round(MAX_ACQUIRE_BYTES / (1024 * 1024))} MB limit.`) as Error & {
          statusCode?: number;
          code?: string;
        };
        err.statusCode = 413;
        err.code = 'FILE_TOO_LARGE';
        throw err;
      }

      const arr = await response.arrayBuffer();
      if (arr.byteLength === 0) {
        const err = new Error('Provider returned an empty audio file.') as Error & { statusCode?: number; code?: string };
        err.statusCode = 422;
        err.code = 'EMPTY_AUDIO';
        throw err;
      }
      if (arr.byteLength > MAX_ACQUIRE_BYTES) {
        const err = new Error(`Audio file exceeds the ${Math.round(MAX_ACQUIRE_BYTES / (1024 * 1024))} MB limit.`) as Error & {
          statusCode?: number;
          code?: string;
        };
        err.statusCode = 413;
        err.code = 'FILE_TOO_LARGE';
        throw err;
      }

      const buffer = Buffer.from(arr);
      const magic = hasValidAudioMagicBytes(buffer);
      if (!magic.valid) {
        const err = new Error(
          'Downloaded content failed audio file signature validation (the source did not return a valid audio binary). Open the original source page to inspect or download manually.'
        ) as Error & { statusCode?: number; code?: string };
        err.statusCode = 422;
        err.code = 'INVALID_AUDIO_SIGNATURE';
        throw err;
      }

      return {
        buffer,
        contentType: magic.detectedMime || response.headers.get('content-type') || 'audio/mpeg',
        finalUrl: check.url,
      };
    }

    const err = new Error('Could not complete authorised audio download.') as Error & { statusCode?: number; code?: string };
    err.statusCode = 502;
    err.code = 'PROVIDER_DOWNLOAD_FAILED';
    throw err;
  }

  async acquireAudio(payload: AcquisitionConfirmationPayload): Promise<{
    buffer: Buffer;
    candidate: UniversalAudioCandidate;
    fileName: string;
    mimeType: string;
    sha256: string;
    licence: ReturnType<typeof buildAudioLicenceFromPolicy>;
    licenceCode: LicenceCode;
    transformed: boolean;
    originalFormat: string;
    outputFormat: string;
    durationSec: number;
    sampleRate?: number;
    channels?: number;
    normalized: boolean;
    trimmed: boolean;
    transformNote?: string;
  }> {
    if (!payload.confirmedByUser || !payload.confirmedSourceVerified) {
      const err = new Error('Explicit user rights confirmation and source verification are required before acquiring audio.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 400;
      err.code = 'CONFIRMATION_REQUIRED';
      throw err;
    }

    if (payload.provider === 'freesound' && !this.freesound.isEnabled()) {
      const err = new Error('Freesound is disabled in the default commercial configuration.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 403;
      err.code = 'PROVIDER_DISABLED';
      throw err;
    }

    // Step 1: Retrieve fresh authoritative metadata directly from the provider (never trust client-supplied URLs!)
    const candidate = await this.fetchAuthoritativeMetadata(payload.provider, payload.providerItemId);
    if (!candidate) {
      const err = new Error('Could not retrieve authoritative audio metadata from the provider.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 404;
      err.code = 'ITEM_NOT_FOUND';
      throw err;
    }

    // Step 2: Re-evaluate licence against intended use & explicit user confirmations
    const decision = evaluateLicencePolicy({
      rawLicence: candidate.licenceCode,
      licenceUrl: candidate.licenceUrl,
      title: candidate.title,
      creator: candidate.creator,
      sourcePageUrl: candidate.sourcePageUrl,
      providerLabel: candidate.providerLabel,
      commercialIntent: payload.commercialIntent || payload.intendedUse === 'commercial-project',
      confirmations: {
        sourceVerified: payload.confirmedSourceVerified,
        compositionAndRecordingConfirmed: payload.confirmedCompositionAndRecording,
        attributionPreserved: payload.confirmedAttributionPreserved,
        shareAlikeReviewed: payload.confirmedShareAlikeReviewed,
        nonCommercialOnlyConfirmed: payload.confirmedNonCommercialOnly,
        writtenNdPermission: payload.confirmedWrittenNdPermission,
      },
    });

    if (decision.licenceCode === 'UNKNOWN') {
      const err = new Error(decision.blockingReason || 'Unknown licence is blocked from acquisition.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 403;
      err.code = 'LICENCE_BLOCKED';
      throw err;
    }

    if (decision.licenceCode === 'CC-BY-ND' && !payload.confirmedWrittenNdPermission) {
      const err = new Error(decision.blockingReason || 'CC BY-ND is blocked from editing and Wrapped adaptation workflows.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 403;
      err.code = 'LICENCE_BLOCKED';
      throw err;
    }

    if (decision.licenceCode === 'CC-BY-NC' && (payload.commercialIntent || payload.intendedUse === 'commercial-project')) {
      const err = new Error(decision.blockingReason || 'CC BY-NC is blocked from commercial use.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 403;
      err.code = 'LICENCE_BLOCKED';
      throw err;
    }

    if (decision.licenceCode === 'CC-BY-NC' && !payload.confirmedNonCommercialOnly) {
      const err = new Error('Confirm strictly non-commercial personal use before acquiring CC BY-NC audio.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 400;
      err.code = 'CONFIRMATION_REQUIRED';
      throw err;
    }

    if (decision.licenceCode === 'PD' && !payload.confirmedCompositionAndRecording) {
      const err = new Error('Public Domain audio requires confirming both the composition and recording status.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 400;
      err.code = 'CONFIRMATION_REQUIRED';
      throw err;
    }

    if (decision.licenceCode === 'CC-BY' && !payload.confirmedAttributionPreserved) {
      const err = new Error('Confirm that required creator attribution will be preserved for CC BY audio.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 400;
      err.code = 'CONFIRMATION_REQUIRED';
      throw err;
    }

    if (decision.licenceCode === 'CC-BY-SA' && !payload.confirmedShareAlikeReviewed) {
      const err = new Error('CC BY-SA requires explicit manual review of ShareAlike obligations before acquisition.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 400;
      err.code = 'CONFIRMATION_REQUIRED';
      throw err;
    }

    if (!candidate.downloadUrl || !candidate.directDownloadPermitted) {
      const err = new Error(
        candidate.manualDownloadReason ||
          'Direct automated download is not permitted for this host. Open the original source page to download manually.'
      ) as Error & { statusCode?: number; code?: string; sourcePageUrl?: string };
      err.statusCode = 422;
      err.code = 'MANUAL_DOWNLOAD_REQUIRED';
      err.sourcePageUrl = candidate.sourcePageUrl;
      throw err;
    }

    const extraHeaders = payload.provider === 'freesound' ? this.freesound.getOAuthHeader() : undefined;
    const { buffer, contentType } = await this.fetchAuthorisedAudioBinary(
      candidate.downloadUrl,
      payload.provider,
      extraHeaders
    );

    const originalFormatInfo = inferFormatFromMimeOrUrl(contentType, candidate.downloadUrl);
    let finalBuffer = buffer;
    let finalMimeType = originalFormatInfo.mimeType;
    let finalFormat = originalFormatInfo.format;
    let finalDurationSec = candidate.durationSec || 0;
    let finalSampleRate: number | undefined;
    let finalChannels: number | undefined;
    let transformed = false;
    let normalized = false;
    let trimmed = false;
    let transformNote: string | undefined;

    const shouldTransform = payload.transformForWrap !== false && Boolean(this.ffmpegExtractor);
    if (shouldTransform && this.ffmpegExtractor) {
      const targetFormat: ExtractAudioFormat =
        payload.targetFormat === 'wav' || payload.targetFormat === 'm4a' ? payload.targetFormat : 'mp3';
      try {
        const result = await this.ffmpegExtractor.transformAudioForWrap({
          buffer,
          fileName: sanitizeSafeFileName(candidate.title, originalFormatInfo.format),
          mimeType: originalFormatInfo.mimeType,
          targetFormat,
          normalizeLoudness: payload.normalizeLoudness !== false,
          trimDurationSec: payload.trimDurationSec,
        });
        finalBuffer = result.buffer;
        finalMimeType = result.mimeType;
        finalFormat = result.fileExtension.toUpperCase();
        finalDurationSec = result.durationSec || finalDurationSec;
        finalSampleRate = result.sampleRate;
        finalChannels = result.channels;
        transformed = true;
        normalized = result.normalized;
        trimmed = result.trimmed;
        transformNote = `${originalFormatInfo.format} → ${finalFormat} · 44.1 kHz Stereo${normalized ? ' · Normalized (-16 LUFS)' : ''}${trimmed ? ` · Trimmed to ${Math.round(finalDurationSec)}s` : ''}`;
      } catch {
        transformNote = 'Kept verified original audio format (automatic FFmpeg conversion unavailable for this file).';
      }
    }

    const sha256 = crypto.createHash('sha256').update(finalBuffer).digest('hex');
    const fileName = sanitizeSafeFileName(candidate.title, finalFormat);
    const licence = buildAudioLicenceFromPolicy({
      provider: candidate.provider,
      providerLabel: candidate.providerLabel,
      providerItemId: candidate.providerItemId,
      sourcePageUrl: candidate.sourcePageUrl,
      decision,
      userConfirmed: true,
    });

    return {
      buffer: finalBuffer,
      candidate: {
        ...candidate,
        durationSec: finalDurationSec,
        format: finalFormat,
        mimeType: finalMimeType,
        licenceDecision: decision,
        detailedRights: decision.detailedRights,
      },
      fileName,
      mimeType: finalMimeType,
      sha256,
      licence,
      licenceCode: decision.licenceCode,
      transformed,
      originalFormat: originalFormatInfo.format,
      outputFormat: finalFormat,
      durationSec: finalDurationSec,
      sampleRate: finalSampleRate,
      channels: finalChannels,
      normalized,
      trimmed,
      transformNote,
    };
  }
}
