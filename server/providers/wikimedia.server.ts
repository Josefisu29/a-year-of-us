import type { AudioCategory, AudioSearchResult } from '../../src/audio/contracts/audio.types.ts';
import type {
  AudioProviderSearchOutcome,
  AudioProviderStatus,
  AudioSearchRequest,
} from '../../src/audio/contracts/provider.types.ts';
import {
  buildStandardAudioLicence,
  evaluateAudioRights,
} from '../../src/audio/services/audio-rights.service.ts';
import {
  redactSensitiveValues,
  sanitizeExternalUrl,
  stripHtmlToPlainText,
} from '../middleware/audio-security.middleware.ts';
import { AudioProviderCacheService } from '../services/audio-provider-cache.service.ts';

interface WikimediaExtMetaValue {
  value?: string;
}

interface WikimediaImageInfo {
  url?: string;
  descriptionurl?: string;
  size?: number;
  mime?: string;
  mediatype?: string;
  duration?: number;
  extmetadata?: Record<string, WikimediaExtMetaValue>;
}

interface WikimediaPage {
  pageid?: number;
  title?: string;
  imageinfo?: WikimediaImageInfo[];
}

interface WikimediaApiPayload {
  error?: { code?: string; info?: string };
  query?: {
    searchinfo?: { totalhits?: number };
    pages?: WikimediaPage[];
  };
}

export interface WikimediaServerConfig {
  enabled?: boolean;
  apiBase?: string;
  userAgent?: string;
  timeoutMs?: number;
  cache?: AudioProviderCacheService;
  fetchImpl?: typeof fetch;
}

const PLAYABLE_WIKIMEDIA_MIMES = new Set([
  'audio/ogg',
  'application/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/flac',
  'audio/x-flac',
  'audio/webm',
  'audio/mp4',
  'audio/opus',
]);

const UNSUPPORTED_EXTENSIONS = new Set([
  'mid',
  'midi',
  'pdf',
  'svg',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'ogv',
  'webm-video',
  'mp4',
  'tif',
  'tiff',
]);

function inferFormatFromTitleAndMime(title: string, mime: string): string {
  const ext = title.toLowerCase().split('.').pop() || '';
  if (ext && ext.length <= 5 && !ext.includes(' ')) {
    return ext === 'oga' ? 'ogg' : ext;
  }
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mpeg')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('opus')) return 'opus';
  return 'audio';
}

function inferWikimediaCategory(title: string, description: string): AudioCategory {
  const hay = `${title} ${description}`.toLowerCase();
  if (hay.includes('sound effect') || hay.includes('sfx') || hay.includes('bell') || hay.includes('chime') || hay.includes('applause')) {
    return 'sound-effect';
  }
  if (hay.includes('rain') || hay.includes('bird') || hay.includes('forest') || hay.includes('ocean') || hay.includes('wind') || hay.includes('ambient')) {
    return 'ambient';
  }
  if (hay.includes('symphony') || hay.includes('orchestra') || hay.includes('sonata') || hay.includes('concerto')) {
    return 'cinematic';
  }
  if (hay.includes('piano') || hay.includes('guitar') || hay.includes('violin') || hay.includes('instrumental')) {
    return 'instrumental';
  }
  return 'music';
}

export function normalizeWikimediaPage(page: WikimediaPage): AudioSearchResult | null {
  const info = page.imageinfo?.[0];
  if (!info) return null;

  const rawTitle = String(page.title || '').trim();
  const mime = String(info.mime || '').toLowerCase().split(';', 1)[0].trim();
  const ext = rawTitle.toLowerCase().split('.').pop() || '';

  // Strictly exclude MIDI, video, documents, and non-playable containers
  if (
    mime === 'audio/midi' ||
    mime === 'audio/x-midi' ||
    ext === 'mid' ||
    ext === 'midi' ||
    UNSUPPORTED_EXTENSIONS.has(ext)
  ) {
    return null;
  }
  if (!PLAYABLE_WIKIMEDIA_MIMES.has(mime)) {
    return null;
  }
  if (info.mediatype && info.mediatype.toUpperCase() !== 'AUDIO') {
    return null;
  }

  const streamUrl = sanitizeExternalUrl(info.url);
  if (!streamUrl) return null;

  const extmeta = info.extmetadata || {};
  const cleanTitle =
    stripHtmlToPlainText(extmeta.ObjectName?.value, 140) ||
    stripHtmlToPlainText(rawTitle.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '), 140) ||
    'Wikimedia Commons Audio';

  const artist =
    stripHtmlToPlainText(extmeta.Artist?.value, 120) ||
    stripHtmlToPlainText(extmeta.Credit?.value, 120) ||
    'Wikimedia Commons Contributor';
  const description = stripHtmlToPlainText(extmeta.ImageDescription?.value, 220);

  const licenseShort = stripHtmlToPlainText(extmeta.LicenseShortName?.value, 80);
  const usageTerms = stripHtmlToPlainText(extmeta.UsageTerms?.value, 120);
  const licenseUrl = sanitizeExternalUrl(extmeta.LicenseUrl?.value);
  const attributionRequiredRaw = stripHtmlToPlainText(extmeta.AttributionRequired?.value, 20).toLowerCase();
  const copyrightedRaw = stripHtmlToPlainText(extmeta.Copyrighted?.value, 20).toLowerCase();

  const missingOrAmbiguousLicence =
    !licenseShort ||
    licenseShort.toLowerCase() === 'unknown' ||
    licenseShort.toLowerCase().includes('fair use') ||
    licenseShort.toLowerCase().includes('copyrighted');

  const licence = buildStandardAudioLicence({
    identifier: missingOrAmbiguousLicence ? 'unknown' : licenseShort,
    name: missingOrAmbiguousLicence ? (usageTerms || 'Incomplete Wikimedia Licence Metadata') : (usageTerms || licenseShort),
    url: licenseUrl,
    creator: artist,
    title: cleanTitle,
    sourceLabel: 'Wikimedia Commons',
    sourceUrl: sanitizeExternalUrl(info.descriptionurl),
    attributionRequiredOverride:
      attributionRequiredRaw === 'true'
        ? true
        : attributionRequiredRaw === 'false'
          ? false
          : undefined,
    explicitCopyrighted: copyrightedRaw === 'true',
  });

  const decision = evaluateAudioRights(licence);
  const format = inferFormatFromTitleAndMime(rawTitle, mime);
  const id = page.pageid ? String(page.pageid) : rawTitle;
  const sourcePageUrl =
    sanitizeExternalUrl(info.descriptionurl) ||
    `https://commons.wikimedia.org/wiki/${encodeURIComponent(rawTitle.replace(/ /g, '_'))}`;

  const warnings = [...decision.warnings];
  if (format === 'ogg' || format === 'oga') {
    warnings.push('OGG audio plays natively in Chromium/Firefox; Safari users may prefer WAV or MP3.');
  }

  return {
    id,
    providerId: 'wikimedia',
    providerLabel: 'Wikimedia Commons',
    title: cleanTitle,
    creator: artist,
    durationSeconds:
      typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0
        ? Math.round(info.duration * 10) / 10
        : undefined,
    category: inferWikimediaCategory(cleanTitle, description),
    tags: ['wikimedia', format, ...(description ? [] : [])].filter(Boolean),
    format,
    mimeType: mime === 'application/ogg' ? 'audio/ogg' : mime,
    previewUrl: streamUrl,
    streamUrl,
    sourceUrl: sourcePageUrl,
    licence,
    rights: decision.rights,
    rightsStatus: decision.rightsStatus,
    downloadable: Boolean(streamUrl && decision.canDownload),
    downloadMethod: streamUrl && decision.canDownload ? 'verified-direct' : 'external-only',
    exportEligible: decision.canExport,
    requiresManualReview: decision.requiresManualReview,
    warnings,
    blockingReasons: decision.blockingReasons,
  };
}

export class WikimediaServerProvider {
  private readonly enabled: boolean;
  private readonly apiBase: string;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly cache: AudioProviderCacheService;
  private readonly fetchImpl: typeof fetch;

  private lastState: AudioProviderStatus['state'] = 'available';
  private lastMessage = 'Wikimedia Commons MediaWiki API ready.';
  private lastCheckedAt: string | undefined;

  constructor(config?: WikimediaServerConfig) {
    this.enabled =
      config?.enabled ?? String(process.env.WIKIMEDIA_ENABLED || 'true').toLowerCase() !== 'false';
    this.apiBase =
      config?.apiBase ?? process.env.WIKIMEDIA_API_BASE ?? 'https://commons.wikimedia.org/w/api.php';
    this.userAgent =
      config?.userAgent ??
      process.env.WIKIMEDIA_USER_AGENT ??
      'AYearOfUsSoundStudio/5.0 (https://ayearofus.app; audio-discovery@thetechspace.org)';
    const envTimeout = Number(process.env.AUDIO_SEARCH_TIMEOUT_MS || '');
    this.timeoutMs =
      config?.timeoutMs ?? (Number.isFinite(envTimeout) && envTimeout >= 1500 ? envTimeout : 8000);
    this.cache = config?.cache ?? new AudioProviderCacheService();
    this.fetchImpl = config?.fetchImpl ?? fetch;

    if (!this.enabled) {
      this.lastState = 'disabled';
      this.lastMessage = 'Wikimedia Commons provider is disabled (WIKIMEDIA_ENABLED=false).';
    }
  }

  getStatus(): AudioProviderStatus {
    return {
      providerId: 'wikimedia',
      name: 'Wikimedia Commons Audio',
      enabled: this.enabled,
      state: this.enabled ? this.lastState : 'disabled',
      mode: 'anonymous',
      message: this.lastMessage,
      attributionNotice: 'Audio files and metadata from Wikimedia Commons contributors; verify individual file licences.',
      lastCheckedAt: this.lastCheckedAt,
    };
  }

  private async requestMediaWiki(params: URLSearchParams): Promise<{
    data?: WikimediaApiPayload;
    status: number;
    error?: string;
    errorCode?: string;
    state: AudioProviderStatus['state'];
  }> {
    params.set('format', 'json');
    params.set('formatversion', '2');
    params.set('maxlag', '5');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.apiBase}?${params.toString()}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': this.userAgent,
        },
        signal: controller.signal,
      });
      this.lastCheckedAt = new Date().toISOString();

      if (response.status === 429) {
        this.lastState = 'rate-limited';
        this.lastMessage = 'Wikimedia Commons rate limit reached. Please retry shortly.';
        return { status: 429, error: this.lastMessage, state: 'rate-limited' };
      }
      if (!response.ok) {
        this.lastState = 'unavailable';
        this.lastMessage = `Wikimedia Commons returned HTTP ${response.status}.`;
        return { status: response.status, error: this.lastMessage, state: 'unavailable' };
      }
      const data = (await response.json()) as WikimediaApiPayload;
      if (data.error) {
        const errCode = data.error.code || '';
        const isBusy = errCode === 'maxlag' || errCode === 'cirrussearch-too-busy-error';
        this.lastState = isBusy ? 'degraded' : 'unavailable';
        this.lastMessage = isBusy
          ? 'Wikimedia Commons servers are currently busy. Please try again shortly.'
          : stripHtmlToPlainText(data.error.info || 'Wikimedia Commons API error.', 180);
        return { status: isBusy ? 503 : 502, error: this.lastMessage, errorCode: errCode, state: this.lastState };
      }

      this.lastState = 'available';
      this.lastMessage = 'Wikimedia Commons MediaWiki API connected.';
      return { data, status: 200, state: 'available' };
    } catch (err) {
      this.lastCheckedAt = new Date().toISOString();
      const isAbort = err instanceof Error && err.name === 'AbortError';
      this.lastState = 'unavailable';
      this.lastMessage = isAbort
        ? `Wikimedia Commons search timed out after ${this.timeoutMs}ms.`
        : redactSensitiveValues(err instanceof Error ? err.message : 'Wikimedia network error.');
      return { status: isAbort ? 504 : 502, error: this.lastMessage, state: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  async search(req: AudioSearchRequest): Promise<AudioProviderSearchOutcome> {
    if (!this.enabled) {
      return {
        providerId: 'wikimedia',
        status: 'disabled',
        results: [],
        error: 'Wikimedia Commons discovery is disabled on this server.',
      };
    }

    const query = (req.query || '').trim();
    if (!query) {
      return {
        providerId: 'wikimedia',
        status: 'available',
        results: [],
        totalCount: 0,
      };
    }

    const page = Math.max(1, Math.min(20, req.page || 1));
    const pageSize = Math.max(1, Math.min(20, req.pageSize || 12));
    const offset = (page - 1) * pageSize;

    const buildParams = (searchExpression: string) =>
      new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: searchExpression,
        gsrnamespace: '6',
        gsrlimit: String(Math.min(25, pageSize + 6)),
        gsroffset: String(offset),
        prop: 'imageinfo',
        iiprop: 'url|size|mime|extmetadata|mediatype',
        iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|Copyrighted|ObjectName|ImageDescription',
      });

    // Filter to Audio files in File namespace (6) using CirrusSearch filetype:audio
    const searchExpression = `${query} filetype:audio`;
    const cacheKey = `wikimedia:search:${searchExpression}:${page}:${pageSize}:${req.licenceFilter || 'all'}`;
    const cached = this.cache.get<AudioProviderSearchOutcome>(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    let res = await this.requestMediaWiki(buildParams(searchExpression));
    // Wikimedia CirrusSearch frequently puts broad full-text queries in a throttled pool
    // (`cirrussearch-too-busy-error`); retrying with `intitle:` uses the lighter title-index path.
    if (!res.data && res.errorCode === 'cirrussearch-too-busy-error') {
      const tokens = query
        .split(/\s+/)
        .map(t => t.replace(/["'():]/g, ''))
        .filter(Boolean)
        .slice(0, 4);
      if (tokens.length > 0) {
        const titleExpr = `${tokens.map(t => `intitle:${t}`).join(' ')} filetype:audio`;
        res = await this.requestMediaWiki(buildParams(titleExpr));
      }
    }

    if (!res.data) {
      return {
        providerId: 'wikimedia',
        status: res.state,
        results: [],
        error: res.error || 'Wikimedia Commons search failed.',
      };
    }

    let items = (res.data.query?.pages || [])
      .map(normalizeWikimediaPage)
      .filter((item): item is AudioSearchResult => Boolean(item));

    if (req.licenceFilter === 'cc0-pd') {
      items = items.filter(i => i.licence.category === 'cc0' || i.licence.category === 'public-domain');
    } else if (req.licenceFilter === 'cc-by') {
      items = items.filter(i => i.licence.category === 'cc-by');
    } else if (req.licenceFilter === 'commercial-safe') {
      items = items.filter(i => i.rights.commercialUse === true && i.exportEligible);
    }

    const outcome: AudioProviderSearchOutcome = {
      providerId: 'wikimedia',
      status: 'available',
      results: items.slice(0, pageSize),
      totalCount: res.data.query?.searchinfo?.totalhits ?? items.length,
      cached: false,
    };
    this.cache.set(cacheKey, outcome);
    return outcome;
  }

  async getById(id: string): Promise<{ item: AudioSearchResult | null; error?: string; status: number }> {
    if (!this.enabled) {
      return { item: null, error: 'Wikimedia Commons discovery is disabled on this server.', status: 503 };
    }
    const clean = String(id || '').trim();
    const cacheKey = `wikimedia:item:${clean}`;
    const cached = this.cache.get<AudioSearchResult>(cacheKey);
    if (cached) return { item: cached, status: 200 };

    const params = new URLSearchParams({
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata|mediatype',
      iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|Copyrighted|ObjectName|ImageDescription',
    });

    if (/^\d+$/.test(clean)) {
      params.set('pageids', clean);
    } else {
      params.set('titles', clean.startsWith('File:') ? clean : `File:${clean}`);
    }

    const res = await this.requestMediaWiki(params);
    if (!res.data) {
      return { item: null, error: res.error || 'Wikimedia Commons lookup failed.', status: res.status };
    }
    const page = res.data.query?.pages?.[0];
    if (!page || !page.imageinfo?.length) {
      return { item: null, error: 'Wikimedia Commons audio file not found.', status: 404 };
    }
    const normalized = normalizeWikimediaPage(page);
    if (!normalized) {
      return { item: null, error: 'This Wikimedia file is not a playable browser audio format (MIDI and non-audio files are excluded).', status: 422 };
    }
    this.cache.set(cacheKey, normalized);
    return { item: normalized, status: 200 };
  }
}
