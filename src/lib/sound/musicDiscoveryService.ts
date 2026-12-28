import type {
  AudioExportRequest,
  AudioExportValidationResult,
  DiscoveryProviderStatus,
  MusicChart,
  MusicTrack,
  ProviderAvailabilityState,
  SupportedMusicRegion,
} from '../../types/soundStudio';

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export interface MusicDiscoveryStatusResponse {
  defaultRegion: string;
  regions: SupportedMusicRegion[];
  providers: DiscoveryProviderStatus[];
  cacheEntries: number;
}

export interface MusicChartsResponse {
  region: SupportedMusicRegion;
  charts: MusicChart[];
  providers: DiscoveryProviderStatus[];
}

export interface MusicSearchResponse {
  query: string;
  regionCode: string;
  available: boolean;
  availabilityState?: ProviderAvailabilityState;
  directSearchUrl?: string;
  cached: boolean;
  unavailableReason?: string;
  tracks: MusicTrack[];
  attributionLabel: string;
}

export interface MusicVideoResponse {
  videoId: string;
  available: boolean;
  availabilityState?: ProviderAvailabilityState;
  cached: boolean;
  unavailableReason?: string;
  track: MusicTrack | null;
}

export function extractYouTubeVideoId(input: string): string | null {
  const raw = (input || '').trim();
  if (!raw) return null;
  if (YOUTUBE_ID_RE.test(raw)) return raw;
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const candidate = url.pathname.replace(/^\//, '').split('/')[0];
      return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && YOUTUBE_ID_RE.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && YOUTUBE_ID_RE.test(parts[1] || '')) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function buildOfficialYouTubeEmbedUrl(videoId: string): string {
  if (!YOUTUBE_ID_RE.test(videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    enablejsapi: '0',
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function buildYouTubeExternalLinks(videoId?: string, fallbackQuery?: string): {
  youtubeUrl: string;
  youtubeMusicUrl: string;
} {
  if (videoId && YOUTUBE_ID_RE.test(videoId)) {
    return {
      youtubeUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
      youtubeMusicUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
    };
  }
  const q = encodeURIComponent((fallbackQuery || '').trim());
  return {
    youtubeUrl: `https://www.youtube.com/results?search_query=${q}`,
    youtubeMusicUrl: `https://music.youtube.com/search?q=${q}`,
  };
}

export async function fetchMusicDiscoveryStatus(): Promise<MusicDiscoveryStatusResponse> {
  const res = await fetch('/api/music/status');
  if (!res.ok) throw new Error('Could not load music discovery status.');
  return (await res.json()) as MusicDiscoveryStatusResponse;
}

export async function fetchMusicCharts(region = 'NG', provider = 'all', limit = 15): Promise<MusicChartsResponse> {
  const params = new URLSearchParams({
    region,
    provider,
    limit: String(limit),
  });
  const res = await fetch(`/api/music/charts?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Could not load music charts.');
  }
  return data as MusicChartsResponse;
}

export async function searchYouTubeMusic(query: string, region = 'NG', limit = 12): Promise<MusicSearchResponse> {
  const params = new URLSearchParams({
    q: query.trim().slice(0, 120),
    region,
    limit: String(limit),
  });
  const res = await fetch(`/api/music/search?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Could not search music.');
  }
  return data as MusicSearchResponse;
}

export async function fetchYouTubeVideoDetails(videoId: string): Promise<MusicVideoResponse> {
  const res = await fetch(`/api/music/video/${encodeURIComponent(videoId)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Could not inspect YouTube video.');
  }
  return data as MusicVideoResponse;
}

export async function verifyExportRightsOnServer(request: AudioExportRequest): Promise<AudioExportValidationResult | null> {
  try {
    const res = await fetch('/api/music/validate-export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    const data = (await res.json().catch(() => null)) as AudioExportValidationResult | null;
    return data;
  } catch {
    return null;
  }
}
