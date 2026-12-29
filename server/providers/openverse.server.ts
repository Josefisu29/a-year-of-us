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
import { OpenverseAuthService } from '../services/openverse-auth.service.ts';

interface OpenverseApiAudioItem {
  id?: string;
  title?: string;
  creator?: string;
  creator_url?: string;
  url?: string;
  foreign_landing_url?: string;
  license?: string;
  license_version?: string;
  license_url?: string;
  provider?: string;
  source?: string;
  category?: string;
  genres?: string[];
  tags?: Array<{ name?: string } | string>;
  duration?: number; // milliseconds in Openverse API
  filetype?: string;
  thumbnail?: string;
  waveform?: string;
  attribution?: string;
}

interface OpenverseSearchPayload {
  result_count?: number;
  page_count?: number;
  results?: OpenverseApiAudioItem[];
}

export interface OpenverseServerConfig {
  enabled?: boolean;
  apiBase?: string;
  timeoutMs?: number;
  authService?: OpenverseAuthService;
  cache?: AudioProviderCacheService;
  fetchImpl?: typeof fetch;
}

const MIME_BY_FILETYPE: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  webm: 'audio/webm',
};

function inferCategory(item: OpenverseApiAudioItem): AudioCategory {
  const cat = String(item.category || '').toLowerCase();
  const tags = (item.tags || []).map(t => (typeof t === 'string' ? t : t?.name || '').toLowerCase());
  const text = `${cat} ${item.title || ''} ${tags.join(' ')}`.toLowerCase();
  if (cat.includes('sound_effect') || text.includes('sfx') || text.includes('sound effect') || text.includes('foley')) {
    return 'sound-effect';
  }
  if (text.includes('ambient') || text.includes('rain') || text.includes('nature') || text.includes('atmosphere')) {
    return 'ambient';
  }
  if (text.includes('cinematic') || text.includes('orchestra') || text.includes('film')) {
    return 'cinematic';
  }
  if (text.includes('instrumental') || text.includes('piano') || text.includes('acoustic')) {
    return 'instrumental';
  }
  return 'music';
}

export function normalizeOpenverseItem(raw: OpenverseApiAudioItem): AudioSearchResult | null {
  const id = String(raw.id || '').trim();
  if (!id) return null;

  const rawFiletype = String(raw.filetype || '').toLowerCase().replace(/^\./, '');
  const filetype =
    rawFiletype === 'mp32' || rawFiletype === 'mpeg' || rawFiletype === 'mpeg3'
      ? 'mp3'
      : rawFiletype === 'oga'
        ? 'ogg'
        : rawFiletype;
  if (filetype === 'mid' || filetype === 'midi') {
    return null;
  }

  const streamUrl = sanitizeExternalUrl(raw.url);
  const sourcePageUrl =
    sanitizeExternalUrl(raw.foreign_landing_url) ||
    `https://openverse.org/audio/${encodeURIComponent(id)}`;
  const creator = stripHtmlToPlainText(raw.creator || 'Unknown creator', 120) || 'Unknown creator';
  const title = stripHtmlToPlainText(raw.title || 'Untitled Openverse Audio', 140) || 'Untitled Openverse Audio';
  const licenceCode = String(raw.license || '').trim().toLowerCase();
  const licenceVersion = raw.license_version ? String(raw.license_version).trim() : undefined;
  const licenceUrl = sanitizeExternalUrl(raw.license_url);

  const licence = buildStandardAudioLicence({
    identifier: licenceCode || 'unknown',
    version: licenceVersion,
    url: licenceUrl,
    creator,
    title,
    sourceLabel: raw.source ? `Openverse (${stripHtmlToPlainText(raw.source, 40)})` : 'Openverse',
    sourceUrl: sourcePageUrl,
  });

  const decision = evaluateAudioRights(licence);
  const durationSeconds =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? Math.round((raw.duration / 1000) * 10) / 10
      : undefined;

  const tags = (raw.tags || [])
    .map(t => stripHtmlToPlainText(typeof t === 'string' ? t : t?.name || '', 32).toLowerCase())
    .filter(Boolean)
    .slice(0, 12);

  return {
    id,
    providerId: 'openverse',
    providerLabel: 'Openverse',
    title,
    creator,
    creatorUrl: sanitizeExternalUrl(raw.creator_url),
    durationSeconds,
    category: inferCategory(raw),
    tags,
    format: filetype || undefined,
    mimeType: MIME_BY_FILETYPE[filetype],
    previewUrl: streamUrl,
    streamUrl,
    sourceUrl: sourcePageUrl,
    artworkUrl: sanitizeExternalUrl(raw.thumbnail),
    licence,
    rights: decision.rights,
    rightsStatus: decision.rightsStatus,
    downloadable: Boolean(streamUrl && decision.canDownload),
    downloadMethod: streamUrl && decision.canDownload ? 'verified-direct' : 'external-only',
    exportEligible: decision.canExport,
    requiresManualReview: decision.requiresManualReview,
    warnings: decision.warnings,
    blockingReasons: decision.blockingReasons,
  };
}

export class OpenverseServerProvider {
  private readonly enabled: boolean;
  private readonly apiBase: string;
  private readonly timeoutMs: number;
  private readonly authService: OpenverseAuthService;
  private readonly cache: AudioProviderCacheService;
  private readonly fetchImpl: typeof fetch;

  private lastState: AudioProviderStatus['state'] = 'available';
  private lastMessage = 'Openverse Audio API ready (anonymous public discovery mode).';
  private lastCheckedAt: string | undefined;

  constructor(config?: OpenverseServerConfig) {
    this.enabled =
      config?.enabled ?? String(process.env.OPENVERSE_ENABLED || 'true').toLowerCase() !== 'false';
    this.apiBase = (config?.apiBase ?? process.env.OPENVERSE_API_BASE ?? 'https://api.openverse.org/v1').replace(/\/+$/, '');
    const envTimeout = Number(process.env.AUDIO_SEARCH_TIMEOUT_MS || '');
    this.timeoutMs =
      config?.timeoutMs ?? (Number.isFinite(envTimeout) && envTimeout >= 1500 ? envTimeout : 8000);
    this.authService = config?.authService ?? new OpenverseAuthService({ apiBase: this.apiBase, timeoutMs: this.timeoutMs });
    this.cache = config?.cache ?? new AudioProviderCacheService();
    this.fetchImpl = config?.fetchImpl ?? fetch;

    if (!this.enabled) {
      this.lastState = 'disabled';
      this.lastMessage = 'Openverse provider is disabled by server configuration (OPENVERSE_ENABLED=false).';
    } else if (this.authService.isOAuthActive()) {
      this.lastMessage = 'Openverse Audio API configured with backend OAuth2 client credentials.';
    }
  }

  getStatus(): AudioProviderStatus & { auth: ReturnType<OpenverseAuthService['getStatus']> } {
    const auth = this.authService.getStatus();
    return {
      providerId: 'openverse',
      name: 'Openverse Audio Discovery',
      enabled: this.enabled,
      state: this.enabled ? this.lastState : 'disabled',
      mode: auth.mode,
      message: this.lastMessage,
      attributionNotice: 'Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse.',
      lastCheckedAt: this.lastCheckedAt,
      auth,
    };
  }

  private async requestJson<T>(url: string): Promise<{ data?: T; status: number; error?: string; state: AudioProviderStatus['state'] }> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': process.env.WIKIMEDIA_USER_AGENT || 'AYearOfUsSoundStudio/5.0 (https://ayearofus.app)',
    };

    const authResult = await this.authService.getAccessToken();
    if (authResult.token) {
      headers.Authorization = `Bearer ${authResult.token}`;
    } else if (authResult.authError) {
      // Keep auth error distinct from search failure, but still allow anonymous fallback if not strict
      this.lastState = 'auth-error';
      this.lastMessage = authResult.authError;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      this.lastCheckedAt = new Date().toISOString();

      if (response.status === 429) {
        const retryAfter = response.headers.get('retry-after');
        this.lastState = 'rate-limited';
        this.lastMessage = retryAfter
          ? `Openverse rate limit reached. Try again in ${retryAfter}s or enable OAuth2 credentials.`
          : 'Openverse anonymous rate limit reached. Please wait briefly or configure OAuth2 credentials.';
        return { status: 429, error: this.lastMessage, state: 'rate-limited' };
      }

      if (response.status === 401 || response.status === 403) {
        this.authService.clearCachedToken();
        this.lastState = 'auth-error';
        this.lastMessage = `Openverse rejected the API request (HTTP ${response.status}). Check optional OAuth credentials.`;
        return { status: response.status, error: this.lastMessage, state: 'auth-error' };
      }

      if (!response.ok) {
        this.lastState = 'unavailable';
        this.lastMessage = `Openverse returned HTTP ${response.status}.`;
        return { status: response.status, error: this.lastMessage, state: 'unavailable' };
      }

      const data = (await response.json()) as T;
      this.lastState = 'available';
      this.lastMessage = this.authService.isOAuthActive()
        ? 'Openverse Audio API connected (OAuth2).'
        : 'Openverse Audio API connected (anonymous mode).';
      return { data, status: response.status, state: 'available' };
    } catch (err) {
      this.lastCheckedAt = new Date().toISOString();
      const isAbort = err instanceof Error && err.name === 'AbortError';
      this.lastState = 'unavailable';
      this.lastMessage = isAbort
        ? `Openverse search timed out after ${this.timeoutMs}ms.`
        : redactSensitiveValues(err instanceof Error ? err.message : 'Openverse network error.');
      return { status: isAbort ? 504 : 502, error: this.lastMessage, state: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  async search(req: AudioSearchRequest): Promise<AudioProviderSearchOutcome> {
    if (!this.enabled) {
      return {
        providerId: 'openverse',
        status: 'disabled',
        results: [],
        error: 'Openverse discovery is disabled on this server.',
      };
    }

    const page = Math.max(1, Math.min(20, req.page || 1));
    const pageSize = Math.max(1, Math.min(20, req.pageSize || 12));
    const query = (req.query || '').trim();
    if (!query) {
      return {
        providerId: 'openverse',
        status: 'available',
        results: [],
        totalCount: 0,
      };
    }

    const params = new URLSearchParams({
      q: query,
      page: String(page),
      page_size: String(pageSize),
      filter_dead: 'true',
    });

    if (req.category === 'sound-effect') {
      params.set('category', 'sound_effect');
    } else if (req.category === 'music' || req.category === 'instrumental') {
      params.set('category', 'music');
    }

    if (req.licenceFilter === 'cc0-pd') {
      params.set('license', 'cc0,pdm');
    } else if (req.licenceFilter === 'cc-by') {
      params.set('license', 'by');
    } else if (req.licenceFilter === 'commercial-safe') {
      params.set('license', 'cc0,pdm,by');
    }

    const cacheKey = `openverse:search:${params.toString()}`;
    const cached = this.cache.get<AudioProviderSearchOutcome>(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    const endpoint = `${this.apiBase}/audio/?${params.toString()}`;
    const res = await this.requestJson<OpenverseSearchPayload>(endpoint);
    if (!res.data) {
      return {
        providerId: 'openverse',
        status: res.state,
        results: [],
        error: res.error || 'Openverse search failed.',
      };
    }

    const items = (res.data.results || [])
      .map(normalizeOpenverseItem)
      .filter((item): item is AudioSearchResult => Boolean(item));

    const outcome: AudioProviderSearchOutcome = {
      providerId: 'openverse',
      status: 'available',
      results: items,
      totalCount: typeof res.data.result_count === 'number' ? res.data.result_count : items.length,
      cached: false,
    };
    this.cache.set(cacheKey, outcome);
    return outcome;
  }

  async getById(id: string): Promise<{ item: AudioSearchResult | null; error?: string; status: number }> {
    if (!this.enabled) {
      return { item: null, error: 'Openverse discovery is disabled on this server.', status: 503 };
    }
    const cacheKey = `openverse:item:${id}`;
    const cached = this.cache.get<AudioSearchResult>(cacheKey);
    if (cached) return { item: cached, status: 200 };

    const endpoint = `${this.apiBase}/audio/${encodeURIComponent(id)}/`;
    const res = await this.requestJson<OpenverseApiAudioItem>(endpoint);
    if (!res.data) {
      return { item: null, error: res.error || 'Openverse item lookup failed.', status: res.status };
    }
    const normalized = normalizeOpenverseItem(res.data);
    if (!normalized) {
      return { item: null, error: 'This Openverse item is not a supported playable audio file.', status: 422 };
    }
    this.cache.set(cacheKey, normalized);
    return { item: normalized, status: 200 };
  }
}
