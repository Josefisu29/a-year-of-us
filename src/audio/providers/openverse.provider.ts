import type { AudioSearchResult } from '../contracts/audio.types';
import type {
  AudioProvider,
  AudioProviderSearchOutcome,
  AudioProviderStatus,
  AudioSearchRequest,
} from '../contracts/provider.types';

export class OpenverseAudioProvider implements AudioProvider {
  readonly id = 'openverse' as const;
  readonly name = 'Openverse Audio Discovery';
  private enabled = true;
  private status: AudioProviderStatus = {
    providerId: 'openverse',
    name: 'Openverse Audio Discovery',
    enabled: true,
    state: 'available',
    mode: 'anonymous',
    message: 'Openverse public audio discovery ready.',
    attributionNotice: 'Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse.',
  };

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.status = {
      ...this.status,
      enabled,
      state: enabled ? 'available' : 'disabled',
    };
  }

  getStatus(): AudioProviderStatus {
    return this.status;
  }

  async refreshStatus(signal?: AbortSignal): Promise<AudioProviderStatus> {
    try {
      const res = await fetch('/api/audio/providers/openverse/status', { signal });
      if (res.ok) {
        const data = (await res.json()) as { provider?: AudioProviderStatus };
        if (data.provider) {
          this.status = { ...data.provider, enabled: this.enabled && data.provider.enabled };
        }
      }
    } catch {
      // Keep last known status
    }
    return this.status;
  }

  async search(request: AudioSearchRequest): Promise<AudioProviderSearchOutcome> {
    if (!this.enabled) {
      return { providerId: 'openverse', status: 'disabled', results: [] };
    }
    const q = (request.query || '').trim();
    if (!q) {
      return { providerId: 'openverse', status: 'available', results: [], totalCount: 0 };
    }

    const params = new URLSearchParams({
      q,
      providers: 'openverse',
      page: String(request.page || 1),
      pageSize: String(request.pageSize || 12),
    });
    if (request.category) params.set('category', request.category);
    if (request.licenceFilter && request.licenceFilter !== 'all') params.set('licence', request.licenceFilter);

    try {
      const res = await fetch(`/api/audio/search?${params.toString()}`, { signal: request.signal });
      const data = (await res.json().catch(() => ({}))) as {
        results?: AudioSearchResult[];
        providers?: Array<{ providerId: string; status: AudioProviderStatus['state']; totalCount?: number; cached?: boolean; error?: string }>;
        error?: string;
      };
      if (!res.ok) {
        const state: AudioProviderStatus['state'] = res.status === 429 ? 'rate-limited' : 'unavailable';
        this.status = { ...this.status, state, message: data.error || `Openverse returned HTTP ${res.status}.` };
        return { providerId: 'openverse', status: state, results: [], error: this.status.message };
      }
      const pInfo = data.providers?.find(p => p.providerId === 'openverse');
      const state = pInfo?.status || 'available';
      this.status = {
        ...this.status,
        state,
        message: pInfo?.error || 'Openverse Audio API connected.',
        lastCheckedAt: new Date().toISOString(),
      };
      return {
        providerId: 'openverse',
        status: state,
        results: (data.results || []).filter(r => r.providerId === 'openverse'),
        totalCount: pInfo?.totalCount,
        cached: pInfo?.cached,
        error: pInfo?.error,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      this.status = { ...this.status, state: 'unavailable', message: 'Could not reach the Openverse audio search backend.' };
      return { providerId: 'openverse', status: 'unavailable', results: [], error: this.status.message };
    }
  }

  async getById(id: string, signal?: AbortSignal): Promise<AudioSearchResult | null> {
    const res = await fetch(`/api/audio/openverse/${encodeURIComponent(id)}`, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { item?: AudioSearchResult };
    return data.item || null;
  }
}
