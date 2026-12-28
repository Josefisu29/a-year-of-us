import type {
  AudioExportRequest,
  AudioExportValidationResult,
  AudioLicence,
  DiscoveryProviderStatus,
  MusicChart,
  MusicTrack,
  ProviderAvailabilityState,
  SupportedMusicRegion,
} from '../src/types/soundStudio.ts';

export const SUPPORTED_MUSIC_REGIONS: SupportedMusicRegion[] = [
  { code: 'NG', name: 'Nigeria', appleStorefront: 'ng', group: 'Africa' },
  { code: 'GH', name: 'Ghana', appleStorefront: 'gh', group: 'Africa' },
  { code: 'ZA', name: 'South Africa', appleStorefront: 'za', group: 'Africa' },
  { code: 'KE', name: 'Kenya', appleStorefront: 'ke', group: 'Africa' },
  { code: 'GB', name: 'United Kingdom', appleStorefront: 'gb', group: 'Europe' },
  { code: 'US', name: 'United States', appleStorefront: 'us', group: 'Americas' },
  { code: 'CA', name: 'Canada', appleStorefront: 'ca', group: 'Americas' },
  { code: 'FR', name: 'France', appleStorefront: 'fr', group: 'Europe' },
  { code: 'DE', name: 'Germany', appleStorefront: 'de', group: 'Europe' },
  { code: 'NL', name: 'Netherlands', appleStorefront: 'nl', group: 'Europe' },
  { code: 'SE', name: 'Sweden', appleStorefront: 'se', group: 'Europe' },
  { code: 'BR', name: 'Brazil', appleStorefront: 'br', group: 'Americas' },
  { code: 'JM', name: 'Jamaica', appleStorefront: 'jm', group: 'Americas' },
  { code: 'IN', name: 'India', appleStorefront: 'in', group: 'Asia-Pacific & Middle East' },
  { code: 'JP', name: 'Japan', appleStorefront: 'jp', group: 'Asia-Pacific & Middle East' },
  { code: 'AU', name: 'Australia', appleStorefront: 'au', group: 'Asia-Pacific & Middle East' },
  { code: 'AE', name: 'United Arab Emirates', appleStorefront: 'ae', group: 'Asia-Pacific & Middle East' },
];

const REGION_MAP = new Map<string, SupportedMusicRegion>(
  SUPPORTED_MUSIC_REGIONS.map(r => [r.code, r])
);

const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function normalizeRegionCode(raw: unknown, fallback = 'NG'): string {
  const code = String(raw || '').trim().toUpperCase();
  return REGION_MAP.has(code) ? code : fallback;
}

export function getRegionInfo(code: string): SupportedMusicRegion {
  return REGION_MAP.get(code.toUpperCase()) || SUPPORTED_MUSIC_REGIONS[0];
}

export function sanitizeMusicQuery(raw: unknown): string {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned;
}

export function isValidYouTubeVideoId(value: unknown): value is string {
  return typeof value === 'string' && YOUTUBE_VIDEO_ID_RE.test(value.trim());
}

export function buildYouTubeDirectSearchUrl(query: string): string {
  const clean = sanitizeMusicQuery(query);
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}`;
}

function scrubSecretValue(message: string, secret: string): string {
  if (!secret || !message) return message;
  return message.split(secret).join('[REDACTED]');
}

export function parseIso8601Duration(iso: string | undefined): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  return hours * 3600 + mins * 60 + secs;
}

function buildDiscoveryLicence(providerName: string, reference: string): AudioLicence {
  return {
    licenceId: `discovery-${reference}`,
    provider: providerName,
    reference,
    permittedTerritories: ['DISCOVERY_PREVIEW_ONLY'],
    summary: 'Discovery preview only. External streaming/embed rights remain with the rightsholders. Not licensed for A Year of Us video export or audio extraction.',
    rights: {
      websitePlayback: false,
      audiovisualSync: false,
      download: false,
      socialSharing: false,
      userGeneratedExport: false,
      attributionRequired: true,
      attributionText: `Discovered via ${providerName}`,
      commercialRestrictions: 'Preview via official external platform only. Cannot be exported inside videos.',
      explicitContent: false,
      verificationStatus: 'unlicensed-discovery',
    },
  };
}

export interface MusicDiscoveryProvider {
  readonly id: string;
  readonly name: string;
  readonly kind: 'youtube-data-v3' | 'public-rss-charts';
  readonly attributionLabel: string;
  isConfigured(): boolean;
  getStatus(): DiscoveryProviderStatus;
  getPopularChart(regionCode: string, limit: number): Promise<MusicChart>;
  searchTracks?(query: string, regionCode: string, limit: number): Promise<{
    tracks: MusicTrack[];
    available: boolean;
    availabilityState?: ProviderAvailabilityState;
    unavailableReason?: string;
  }>;
  getVideoDetails?(videoId: string): Promise<{
    track: MusicTrack | null;
    available: boolean;
    availabilityState?: ProviderAvailabilityState;
    unavailableReason?: string;
  }>;
}

type FetchLike = typeof fetch;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 40, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) || []).filter(ts => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    recent.push(now);
    this.hits.set(key, recent);
    // Keep map bounded
    if (this.hits.size > 2000) {
      for (const [k, timestamps] of this.hits.entries()) {
        if (!timestamps.some(ts => ts > cutoff)) this.hits.delete(k);
      }
    }
    return { allowed: true, remaining: Math.max(0, this.maxRequests - recent.length), retryAfterSec: 0 };
  }
}

export class YouTubeDataApiProvider implements MusicDiscoveryProvider {
  readonly id = 'youtube-data-v3';
  readonly name = 'YouTube Data API v3';
  readonly kind = 'youtube-data-v3' as const;
  readonly attributionLabel = 'YouTube Most Popular Music Videos';

  private readonly getApiKey: () => string;
  private readonly fetchImpl: FetchLike;
  private quotaExhaustedUntil = 0;
  private lastErrorState: ProviderAvailabilityState | null = null;
  private lastErrorNote = '';
  private lastErrorUntil = 0;

  constructor(options?: { apiKey?: string; fetchImpl?: FetchLike }) {
    this.getApiKey = () => (options?.apiKey ?? process.env.YOUTUBE_DATA_API_KEY ?? '').trim();
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  getAvailabilityState(now = Date.now()): ProviderAvailabilityState {
    if (!this.isConfigured()) return 'not_configured';
    if (now < this.quotaExhaustedUntil) return 'rate_limited';
    if (this.lastErrorState && now < this.lastErrorUntil) return this.lastErrorState;
    return 'available';
  }

  private recordErrorState(state: ProviderAvailabilityState, note: string, ttlMs: number): void {
    this.lastErrorState = state;
    this.lastErrorNote = note;
    this.lastErrorUntil = Date.now() + ttlMs;
  }

  private clearErrorState(): void {
    this.lastErrorState = null;
    this.lastErrorNote = '';
    this.lastErrorUntil = 0;
  }

  getStatus(): DiscoveryProviderStatus {
    const configured = this.isConfigured();
    const availabilityState = this.getAvailabilityState();
    const quotaLimited = availabilityState === 'rate_limited';
    let note = 'Connected via official YouTube Data API v3 (embeddable videos only, category 10 Music).';
    if (availabilityState === 'not_configured') {
      note = 'YouTube Data API v3 is optional and not configured on this server. Openverse, Wikimedia Commons, local libraries, direct YouTube search, and pasted YouTube URL playback all work without it.';
    } else if (availabilityState === 'rate_limited') {
      note = 'YouTube Data API quota limit was recently reached. Other providers remain available until quota resets.';
    } else if (availabilityState === 'requires_authorization') {
      note = this.lastErrorNote || 'Configured YOUTUBE_DATA_API_KEY was rejected by Google. Verify the key and API restrictions in Google Cloud Console.';
    } else if (availabilityState === 'disabled') {
      note = this.lastErrorNote || 'YouTube Data API v3 is disabled for the configured Google Cloud project. Enable it in Google Cloud Console.';
    } else if (availabilityState === 'temporarily_unavailable') {
      note = this.lastErrorNote || 'Unable to reach YouTube Data API v3 right now. Other providers continue working.';
    }
    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      configured,
      available: availabilityState === 'available',
      availabilityState,
      attributionLabel: this.attributionLabel,
      quotaLimited,
      note,
    };
  }

  private async requestJson(endpoint: 'videos' | 'search', params: URLSearchParams): Promise<{
    ok: boolean;
    status: number;
    availabilityState: ProviderAvailabilityState;
    data?: Record<string, unknown>;
    errorReason?: string;
    quotaExceeded?: boolean;
  }> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      return {
        ok: false,
        status: 503,
        availabilityState: 'not_configured',
        errorReason: 'YouTube Data API is not configured on this server. Use "Search directly on YouTube", paste a YouTube video URL to preview it visibly, or search Openverse and Wikimedia Commons.',
      };
    }
    if (Date.now() < this.quotaExhaustedUntil) {
      return {
        ok: false,
        status: 429,
        availabilityState: 'rate_limited',
        quotaExceeded: true,
        errorReason: 'YouTube Data API quota limit reached. Openverse, Wikimedia Commons, and your local library remain available until quota resets.',
      };
    }

    // Pass API key strictly via header — never in query string, logs, or responses.
    const url = `https://www.googleapis.com/youtube/v3/${endpoint}?${params.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        const errObj = data.error as {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        } | undefined;
        const reason = String(errObj?.errors?.[0]?.reason || '').toLowerCase();
        const rawMsg = scrubSecretValue(String(errObj?.message || ''), apiKey).toLowerCase();

        const isQuota =
          response.status === 429 ||
          reason === 'quotaexceeded' ||
          reason === 'dailylimitexceeded' ||
          reason === 'ratelimitexceeded' ||
          rawMsg.includes('quota');

        const isDisabled =
          reason === 'accessnotconfigured' ||
          reason === 'servicedisabled' ||
          rawMsg.includes('has not been used in project') ||
          rawMsg.includes('is disabled');

        const isInvalidCreds =
          response.status === 401 ||
          reason === 'keyinvalid' ||
          reason === 'badrequest' && rawMsg.includes('api key') ||
          reason === 'forbidden' && rawMsg.includes('api key') ||
          rawMsg.includes('api key not valid') ||
          rawMsg.includes('api_key_invalid') ||
          rawMsg.includes('requests from this referer') ||
          rawMsg.includes('ip address restriction');

        if (isQuota) {
          this.quotaExhaustedUntil = Date.now() + 15 * 60 * 1000;
          const note = 'YouTube Data API daily quota limit has been exceeded. Openverse, Wikimedia Commons, and your local library continue working.';
          this.recordErrorState('rate_limited', note, 15 * 60 * 1000);
          return {
            ok: false,
            status: 429,
            availabilityState: 'rate_limited',
            quotaExceeded: true,
            errorReason: note,
          };
        }

        if (isDisabled) {
          const note = 'YouTube Data API v3 is disabled in the configured Google Cloud project. Enable it in Google Cloud Console; other providers continue working.';
          this.recordErrorState('disabled', note, 5 * 60 * 1000);
          return {
            ok: false,
            status: 503,
            availabilityState: 'disabled',
            errorReason: note,
          };
        }

        if (isInvalidCreds) {
          const note = 'YouTube Data API credentials were rejected. Check YOUTUBE_DATA_API_KEY and its API restrictions; Openverse and Wikimedia Commons continue working.';
          this.recordErrorState('requires_authorization', note, 5 * 60 * 1000);
          return {
            ok: false,
            status: response.status === 401 ? 401 : 403,
            availabilityState: 'requires_authorization',
            errorReason: note,
          };
        }

        const note = `YouTube Data API responded with status ${response.status}. Other providers continue working.`;
        this.recordErrorState('temporarily_unavailable', note, 60 * 1000);
        return {
          ok: false,
          status: response.status,
          availabilityState: 'temporarily_unavailable',
          errorReason: note,
        };
      }
      this.clearErrorState();
      return { ok: true, status: response.status, availabilityState: 'available', data };
    } catch {
      const note = 'Unable to reach YouTube Data API v3 right now (network issue or timeout). Openverse, Wikimedia Commons, and local audio remain available.';
      this.recordErrorState('temporarily_unavailable', note, 60 * 1000);
      return {
        ok: false,
        status: 502,
        availabilityState: 'temporarily_unavailable',
        errorReason: note,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private mapVideoItem(item: Record<string, unknown>, regionCode: string, rank?: number): MusicTrack | null {
    const id = typeof item.id === 'string'
      ? item.id
      : typeof (item.id as { videoId?: string } | undefined)?.videoId === 'string'
        ? String((item.id as { videoId?: string }).videoId)
        : '';
    if (!isValidYouTubeVideoId(id)) return null;

    const snippet = (item.snippet || {}) as Record<string, unknown>;
    const status = (item.status || {}) as Record<string, unknown>;
    const contentDetails = (item.contentDetails || {}) as Record<string, unknown>;
    const statistics = (item.statistics || {}) as Record<string, unknown>;

    if (status.embeddable === false) return null;

    const thumbs = (snippet.thumbnails || {}) as Record<string, { url?: string }>;
    const artworkUrl = thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url;
    const channelTitle = String(snippet.channelTitle || 'YouTube Artist').replace(/\s*-\s*Topic$/i, '').trim();
    const title = String(snippet.title || 'Untitled Music Video').trim();
    const durationSec = parseIso8601Duration(typeof contentDetails.duration === 'string' ? contentDetails.duration : undefined);
    const viewCount = statistics.viewCount ? Number(statistics.viewCount) : undefined;

    return {
      id: `yt-${id}`,
      title,
      artist: channelTitle,
      artists: [{
        id: String(snippet.channelId || `ch-${id}`),
        name: channelTitle,
        channelId: typeof snippet.channelId === 'string' ? snippet.channelId : undefined,
      }],
      genre: 'Music Video',
      moods: [],
      durationSec,
      format: 'YouTube Official IFrame Embed',
      source: 'youtube-discovery',
      regionCode,
      artworkUrl,
      externalUrl: `https://www.youtube.com/watch?v=${id}`,
      youtubeMusicUrl: `https://music.youtube.com/watch?v=${id}`,
      youtubeVideoId: id,
      embeddable: status.embeddable !== false,
      publishedAt: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : undefined,
      viewCount: Number.isFinite(viewCount) ? viewCount : undefined,
      rank,
      chartLabel: this.attributionLabel,
      licence: buildDiscoveryLicence('YouTube Data API v3', `yt:${id}`),
    };
  }

  async getPopularChart(regionCode: string, limit = 15): Promise<MusicChart> {
    const region = getRegionInfo(regionCode);
    const fetchedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        id: `${this.id}-${region.code}`,
        providerId: this.id,
        providerName: this.name,
        title: `YouTube Most Popular Music Videos · ${region.name}`,
        attributionLabel: this.attributionLabel,
        regionCode: region.code,
        regionName: region.name,
        fetchedAt,
        cached: false,
        available: false,
        unavailableReason: 'YOUTUBE_DATA_API_KEY is not configured on the server. Add YOUTUBE_DATA_API_KEY in the server environment to load live YouTube Most Popular Music Videos.',
        tracks: [],
      };
    }

    const params = new URLSearchParams({
      part: 'snippet,contentDetails,statistics,status',
      chart: 'mostPopular',
      videoCategoryId: '10',
      regionCode: region.code,
      maxResults: String(Math.min(25, Math.max(1, limit))),
    });
    const res = await this.requestJson('videos', params);
    if (!res.ok || !res.data) {
      return {
        id: `${this.id}-${region.code}`,
        providerId: this.id,
        providerName: this.name,
        title: `YouTube Most Popular Music Videos · ${region.name}`,
        attributionLabel: this.attributionLabel,
        regionCode: region.code,
        regionName: region.name,
        fetchedAt,
        cached: false,
        available: false,
        unavailableReason: res.errorReason || 'Could not load YouTube popular music videos.',
        tracks: [],
      };
    }

    const items = Array.isArray(res.data.items) ? (res.data.items as Record<string, unknown>[]) : [];
    const tracks: MusicTrack[] = [];
    items.forEach((item, index) => {
      const mapped = this.mapVideoItem(item, region.code, index + 1);
      if (mapped) tracks.push(mapped);
    });

    return {
      id: `${this.id}-${region.code}`,
      providerId: this.id,
      providerName: this.name,
      title: `YouTube Most Popular Music Videos · ${region.name}`,
      attributionLabel: this.attributionLabel,
      regionCode: region.code,
      regionName: region.name,
      fetchedAt,
      cached: false,
      available: true,
      tracks,
    };
  }

  async searchTracks(query: string, regionCode: string, limit = 12): Promise<{
    tracks: MusicTrack[];
    available: boolean;
    availabilityState: ProviderAvailabilityState;
    unavailableReason?: string;
  }> {
    const cleanQuery = sanitizeMusicQuery(query);
    if (!cleanQuery) {
      return {
        tracks: [],
        available: this.isConfigured(),
        availabilityState: this.getAvailabilityState(),
      };
    }
    if (!this.isConfigured()) {
      return {
        tracks: [],
        available: false,
        availabilityState: 'not_configured',
        unavailableReason: 'YouTube Data API is not configured on this server. Use "Search directly on YouTube", paste a YouTube video link to preview visibly, or browse Openverse and Wikimedia Commons.',
      };
    }

    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      videoEmbeddable: 'true',
      safeSearch: 'moderate',
      regionCode: normalizeRegionCode(regionCode),
      maxResults: String(Math.min(20, Math.max(1, limit))),
      q: cleanQuery,
    });
    const res = await this.requestJson('search', params);
    if (!res.ok || !res.data) {
      return {
        tracks: [],
        available: false,
        availabilityState: res.availabilityState,
        unavailableReason: res.errorReason || 'YouTube search failed.',
      };
    }

    const items = Array.isArray(res.data.items) ? (res.data.items as Record<string, unknown>[]) : [];
    const tracks = items
      .map(item => this.mapVideoItem(item, normalizeRegionCode(regionCode)))
      .filter((t): t is MusicTrack => Boolean(t));

    return { tracks, available: true, availabilityState: 'available' };
  }

  async getVideoDetails(videoId: string): Promise<{
    track: MusicTrack | null;
    available: boolean;
    availabilityState: ProviderAvailabilityState;
    unavailableReason?: string;
  }> {
    if (!isValidYouTubeVideoId(videoId)) {
      return {
        track: null,
        available: false,
        availabilityState: this.getAvailabilityState(),
        unavailableReason: 'Invalid YouTube video ID.',
      };
    }
    if (!this.isConfigured()) {
      return {
        track: null,
        available: false,
        availabilityState: 'not_configured',
        unavailableReason: 'Playing via official YouTube embed. Extended title and channel metadata requires YOUTUBE_DATA_API_KEY on the server.',
      };
    }
    const params = new URLSearchParams({
      part: 'snippet,contentDetails,statistics,status',
      id: videoId,
    });
    const res = await this.requestJson('videos', params);
    if (!res.ok || !res.data) {
      return {
        track: null,
        available: false,
        availabilityState: res.availabilityState,
        unavailableReason: res.errorReason,
      };
    }
    const items = Array.isArray(res.data.items) ? (res.data.items as Record<string, unknown>[]) : [];
    const mapped = items[0] ? this.mapVideoItem(items[0], 'NG') : null;
    return {
      track: mapped,
      available: true,
      availabilityState: 'available',
      unavailableReason: mapped ? undefined : 'Video not found or embedding is restricted by the owner.',
    };
  }
}

export class AppleRssChartProvider implements MusicDiscoveryProvider {
  readonly id = 'apple-rss-charts';
  readonly name = 'Apple Music Public RSS Charts';
  readonly kind = 'public-rss-charts' as const;
  readonly attributionLabel = 'Apple Music Most-Played Songs (Public RSS Feed)';

  private readonly fetchImpl: FetchLike;
  private unavailableUntil = 0;

  constructor(options?: { fetchImpl?: FetchLike }) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return true;
  }

  getStatus(): DiscoveryProviderStatus {
    const tempDown = Date.now() < this.unavailableUntil;
    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      configured: true,
      available: !tempDown,
      availabilityState: tempDown ? 'temporarily_unavailable' : 'available',
      attributionLabel: this.attributionLabel,
      note: tempDown
        ? 'Public chart RSS feed was temporarily unreachable. Other providers continue working.'
        : 'Public territory music charts from Apple Marketing Tools RSS (no API key required; discovery metadata only, not licensed for export).',
    };
  }

  async getPopularChart(regionCode: string, limit = 15): Promise<MusicChart> {
    const region = getRegionInfo(regionCode);
    const fetchedAt = new Date().toISOString();
    const safeLimit = Math.min(25, Math.max(5, limit));
    const url = `https://rss.marketingtools.apple.com/api/v2/${encodeURIComponent(region.appleStorefront)}/music/most-played/${safeLimit}/songs.json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) {
        this.unavailableUntil = Date.now() + 60 * 1000;
        return {
          id: `${this.id}-${region.code}`,
          providerId: this.id,
          providerName: this.name,
          title: `Top Songs · ${region.name}`,
          attributionLabel: this.attributionLabel,
          regionCode: region.code,
          regionName: region.name,
          fetchedAt,
          cached: false,
          available: false,
          unavailableReason: `Public chart feed returned status ${response.status} for ${region.name}.`,
          tracks: [],
        };
      }
      const payload = (await response.json()) as {
        feed?: {
          title?: string;
          results?: Array<{
            id?: string;
            name?: string;
            artistName?: string;
            artworkUrl100?: string;
            url?: string;
            releaseDate?: string;
            contentAdvisoryRating?: string;
            genres?: Array<{ name?: string }>;
          }>;
        };
      };
      const results = Array.isArray(payload.feed?.results) ? payload.feed.results : [];
      const tracks: MusicTrack[] = results.slice(0, safeLimit).map((item, idx) => {
        const title = String(item.name || 'Untitled Song').trim();
        const artist = String(item.artistName || 'Unknown Artist').trim();
        const genre = item.genres?.[0]?.name || 'Popular Music';
        const ytSearchQuery = encodeURIComponent(`${title} ${artist}`);
        const licence = buildDiscoveryLicence(this.name, `apple-rss:${region.code}:${item.id || idx}`);
        licence.rights.explicitContent = item.contentAdvisoryRating === 'Explicit';
        return {
          id: `rss-${region.code}-${item.id || idx}`,
          title,
          artist,
          genre,
          moods: [],
          durationSec: 0,
          format: 'Chart Discovery Metadata',
          source: 'public-chart-discovery',
          regionCode: region.code,
          artworkUrl: typeof item.artworkUrl100 === 'string' && item.artworkUrl100.startsWith('https://')
            ? item.artworkUrl100
            : undefined,
          externalUrl: typeof item.url === 'string' && item.url.startsWith('https://')
            ? item.url
            : `https://www.youtube.com/results?search_query=${ytSearchQuery}`,
          youtubeMusicUrl: `https://music.youtube.com/search?q=${ytSearchQuery}`,
          publishedAt: item.releaseDate,
          rank: idx + 1,
          chartLabel: this.attributionLabel,
          licence,
        };
      });

      this.unavailableUntil = 0;
      return {
        id: `${this.id}-${region.code}`,
        providerId: this.id,
        providerName: this.name,
        title: `Most-Played Songs · ${region.name}`,
        attributionLabel: this.attributionLabel,
        regionCode: region.code,
        regionName: region.name,
        fetchedAt,
        cached: false,
        available: true,
        tracks,
      };
    } catch {
      this.unavailableUntil = Date.now() + 60 * 1000;
      return {
        id: `${this.id}-${region.code}`,
        providerId: this.id,
        providerName: this.name,
        title: `Most-Played Songs · ${region.name}`,
        attributionLabel: this.attributionLabel,
        regionCode: region.code,
        regionName: region.name,
        fetchedAt,
        cached: false,
        available: false,
        unavailableReason: 'Could not reach the public chart service from this environment. No fabricated rankings are shown.',
        tracks: [],
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function validateServerAudioExportRequest(request: Partial<AudioExportRequest> | null | undefined): AudioExportValidationResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const attributions: string[] = [];
  const verifiedAssetIds: string[] = [];

  if (!request || typeof request !== 'object' || !request.mix || typeof request.mix !== 'object') {
    return {
      allowed: false,
      reasons: ['Invalid audio export request payload.'],
      warnings,
      attributions,
      verifiedAssetIds,
    };
  }

  const now = Date.now();
  const region = normalizeRegionCode(request.regionCode, 'NG');
  const { soundtrack, narration, sceneCues } = request.mix;

  if (soundtrack) {
    const src = String(soundtrack.source || '');
    const allowedSources = [
      'licensed-catalogue',
      'acquired-open-licence',
      'user-local',
      'ai-imported',
      'extracted-local',
      'original-sound',
    ];
    if (!allowedSources.includes(src)) {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" is a discovery-only source (${src}) and is not licensed for video export.`);
    }
    const lifecycle = soundtrack.rights?.lifecycleState;
    if (lifecycle === 'revoked' || lifecycle === 'expired' || lifecycle === 'restricted' || lifecycle === 'pending') {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" has licence state "${lifecycle}" and cannot be exported.`);
    }
    if (soundtrack.rights?.modificationPermitted === false) {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" prohibits modification or derivative adaptation (e.g. NoDerivatives licence) and cannot be used in Wrapped exports.`);
    }
    if (!soundtrack.rights?.audiovisualSync) {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" does not grant audiovisual synchronisation rights.`);
    }
    if (!soundtrack.rights?.userGeneratedExport) {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" does not permit user-generated video export.`);
    }
    if (soundtrack.rights?.verificationStatus === 'unlicensed-discovery') {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" is marked unlicensed for export.`);
    }
    if (soundtrack.licenceExpiresAt) {
      const exp = Date.parse(soundtrack.licenceExpiresAt);
      if (Number.isFinite(exp) && exp < now) {
        reasons.push(`Licence for "${soundtrack.title || soundtrack.trackId}" expired on ${soundtrack.licenceExpiresAt}.`);
      }
    }
    const territories = Array.isArray(soundtrack.permittedTerritories) ? soundtrack.permittedTerritories : [];
    if (territories.length > 0 && !territories.includes('GLOBAL') && !territories.includes(region)) {
      reasons.push(`Track "${soundtrack.title || soundtrack.trackId}" is not licensed for export in territory ${region}.`);
    }
    if (soundtrack.trimEndSec > 0 && soundtrack.trimStartSec >= soundtrack.trimEndSec) {
      reasons.push('Soundtrack trim start must be earlier than trim end.');
    }
    if (src === 'user-local' || src === 'extracted-local') {
      warnings.push('User-imported or video-extracted audio relies on your personal rights confirmation and does not prove copyright ownership.');
    } else if (src === 'ai-imported') {
      warnings.push('Imported AI-generated audio follows provider terms and does not guarantee copyright ownership or exclusivity.');
    } else if (src === 'acquired-open-licence') {
      warnings.push('Acquired open-licence audio: retain required creator credits and respect non-commercial or share-alike terms where applicable.');
    }
    if (soundtrack.rights?.attributionRequired && soundtrack.rights.attributionText) {
      attributions.push(soundtrack.rights.attributionText);
    }
    if (reasons.length === 0) {
      verifiedAssetIds.push(soundtrack.trackId);
    }
  }

  if (narration) {
    if (!narration.rights?.audiovisualSync || !narration.rights?.userGeneratedExport) {
      reasons.push(`Narration "${narration.title || narration.assetId}" requires user rights confirmation before video export.`);
    } else {
      verifiedAssetIds.push(narration.assetId);
    }
  }

  if (Array.isArray(sceneCues)) {
    for (const cue of sceneCues) {
      if (!cue.rights?.audiovisualSync || !cue.rights?.userGeneratedExport) {
        reasons.push(`Sound effect "${cue.soundEffectId}" is not permitted for audiovisual export.`);
      } else {
        if (cue.rights.attributionRequired && cue.rights.attributionText) {
          attributions.push(cue.rights.attributionText);
        }
        verifiedAssetIds.push(cue.soundEffectId);
      }
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    warnings,
    attributions: Array.from(new Set(attributions)),
    verifiedAssetIds: Array.from(new Set(verifiedAssetIds)),
  };
}

export class MusicDiscoveryService {
  readonly youtubeProvider: YouTubeDataApiProvider;
  readonly appleRssProvider: AppleRssChartProvider;
  readonly rateLimiter: SlidingWindowRateLimiter;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly chartTtlMs: number;
  private readonly searchTtlMs: number;

  constructor(options?: {
    youtubeApiKey?: string;
    fetchImpl?: FetchLike;
    chartTtlMs?: number;
    searchTtlMs?: number;
    rateLimiter?: SlidingWindowRateLimiter;
  }) {
    this.youtubeProvider = new YouTubeDataApiProvider({
      apiKey: options?.youtubeApiKey,
      fetchImpl: options?.fetchImpl,
    });
    this.appleRssProvider = new AppleRssChartProvider({
      fetchImpl: options?.fetchImpl,
    });
    const envTtl = Number(process.env.MUSIC_CACHE_TTL_MS || 0);
    this.chartTtlMs = options?.chartTtlMs ?? (envTtl >= 60_000 ? envTtl : 15 * 60 * 1000);
    this.searchTtlMs = options?.searchTtlMs ?? 5 * 60 * 1000;
    this.rateLimiter = options?.rateLimiter ?? new SlidingWindowRateLimiter(45, 60_000);
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T, ttlMs: number): void {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    if (this.cache.size > 400) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
  }

  getStatus(): {
    defaultRegion: string;
    regions: SupportedMusicRegion[];
    providers: DiscoveryProviderStatus[];
    cacheEntries: number;
  } {
    return {
      defaultRegion: 'NG',
      regions: SUPPORTED_MUSIC_REGIONS,
      providers: [
        this.youtubeProvider.getStatus(),
        this.appleRssProvider.getStatus(),
      ],
      cacheEntries: this.cache.size,
    };
  }

  async getCharts(options: { region?: string; provider?: string; limit?: number }): Promise<{
    region: SupportedMusicRegion;
    charts: MusicChart[];
    providers: DiscoveryProviderStatus[];
  }> {
    const regionCode = normalizeRegionCode(options.region, 'NG');
    const region = getRegionInfo(regionCode);
    const limit = Math.min(25, Math.max(5, Number(options.limit) || 15));
    const providerFilter = String(options.provider || 'all').toLowerCase();

    const selectedProviders: MusicDiscoveryProvider[] = [];
    if (providerFilter === 'all' || providerFilter === 'youtube' || providerFilter === 'youtube-data-v3') {
      selectedProviders.push(this.youtubeProvider);
    }
    if (providerFilter === 'all' || providerFilter === 'apple' || providerFilter === 'apple-rss-charts') {
      selectedProviders.push(this.appleRssProvider);
    }
    if (selectedProviders.length === 0) {
      selectedProviders.push(this.youtubeProvider, this.appleRssProvider);
    }

    const charts = await Promise.all(
      selectedProviders.map(async provider => {
        const cacheKey = `chart:${provider.id}:${regionCode}:${limit}`;
        const hit = this.getCached<MusicChart>(cacheKey);
        if (hit) return { ...hit, cached: true };
        const fresh = await provider.getPopularChart(regionCode, limit);
        if (fresh.available) {
          this.setCached(cacheKey, fresh, this.chartTtlMs);
        }
        return fresh;
      })
    );

    return {
      region,
      charts,
      providers: [this.youtubeProvider.getStatus(), this.appleRssProvider.getStatus()],
    };
  }

  async searchYouTube(options: { query: string; region?: string; limit?: number }): Promise<{
    query: string;
    regionCode: string;
    available: boolean;
    availabilityState: ProviderAvailabilityState;
    cached: boolean;
    unavailableReason?: string;
    directSearchUrl: string;
    tracks: MusicTrack[];
    attributionLabel: string;
  }> {
    const query = sanitizeMusicQuery(options.query);
    const regionCode = normalizeRegionCode(options.region, 'NG');
    const limit = Math.min(20, Math.max(1, Number(options.limit) || 12));
    const directSearchUrl = buildYouTubeDirectSearchUrl(query);

    if (!query) {
      return {
        query: '',
        regionCode,
        available: this.youtubeProvider.isConfigured(),
        availabilityState: this.youtubeProvider.getAvailabilityState(),
        cached: false,
        directSearchUrl,
        tracks: [],
        attributionLabel: this.youtubeProvider.attributionLabel,
      };
    }

    const cacheKey = `yt-search:${regionCode}:${limit}:${query.toLowerCase()}`;
    const hit = this.getCached<MusicTrack[]>(cacheKey);
    if (hit) {
      return {
        query,
        regionCode,
        available: true,
        availabilityState: 'available',
        cached: true,
        directSearchUrl,
        tracks: hit,
        attributionLabel: 'YouTube Data API v3 · Embeddable Music Videos',
      };
    }

    const result = await this.youtubeProvider.searchTracks(query, regionCode, limit);
    if (result.available && result.tracks.length > 0) {
      this.setCached(cacheKey, result.tracks, this.searchTtlMs);
    }

    return {
      query,
      regionCode,
      available: result.available,
      availabilityState: result.availabilityState,
      cached: false,
      unavailableReason: result.unavailableReason,
      directSearchUrl,
      tracks: result.tracks,
      attributionLabel: 'YouTube Data API v3 · Embeddable Music Videos',
    };
  }

  async getYouTubeVideo(videoId: string): Promise<{
    videoId: string;
    available: boolean;
    availabilityState: ProviderAvailabilityState;
    cached: boolean;
    unavailableReason?: string;
    track: MusicTrack | null;
  }> {
    if (!isValidYouTubeVideoId(videoId)) {
      return {
        videoId: String(videoId || ''),
        available: false,
        availabilityState: this.youtubeProvider.getAvailabilityState(),
        cached: false,
        unavailableReason: 'Invalid YouTube video ID format.',
        track: null,
      };
    }
    const cacheKey = `yt-video:${videoId}`;
    const hit = this.getCached<MusicTrack>(cacheKey);
    if (hit) {
      return { videoId, available: true, availabilityState: 'available', cached: true, track: hit };
    }
    const res = await this.youtubeProvider.getVideoDetails(videoId);
    if (res.available && res.track) {
      this.setCached(cacheKey, res.track, this.chartTtlMs);
    }
    return {
      videoId,
      available: res.available,
      availabilityState: res.availabilityState,
      cached: false,
      unavailableReason: res.unavailableReason,
      track: res.track,
    };
  }
}
