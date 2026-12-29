import type { AudioProviderId, AudioSearchResult } from '../contracts/audio.types';
import type {
  AudioProviderSearchOutcome,
  AudioSearchRequest,
  UniversalSearchAggregateResult,
} from '../contracts/provider.types';
import { AudioProviderRegistry } from '../providers/audio-provider.registry';
import { sharedAudioMetadataCache } from './audio-cache.service';

/**
 * Central Universal Audio Search orchestrator.
 * - Executes local providers first and online providers in parallel via Promise.allSettled()
 * - Deduplicates stably by providerId:id without fabricating popularity scores
 * - Caches metadata-only remote results cleanly
 */
export class UniversalAudioSearchService {
  private readonly registry: AudioProviderRegistry;

  constructor(registry: AudioProviderRegistry) {
    this.registry = registry;
  }

  async search(request: AudioSearchRequest): Promise<UniversalSearchAggregateResult> {
    const query = (request.query || '').trim();
    const targetProviders = this.registry.listEnabled(request.providers);
    const localProviders = targetProviders.filter(p => p.id === 'local' || p.id === 'techspace');
    const remoteProviders = targetProviders.filter(p => p.id === 'openverse' || p.id === 'wikimedia');

    const runProvider = async (
      providerId: AudioProviderId,
      fn: () => Promise<AudioProviderSearchOutcome>,
      useCache: boolean
    ): Promise<AudioProviderSearchOutcome> => {
      const cacheKey = `usearch:${providerId}:${query.toLowerCase()}:${request.category || ''}:${request.licenceFilter || 'all'}:${request.page || 1}:${request.pageSize || 12}`;
      if (useCache && query) {
        const cached = sharedAudioMetadataCache.get<AudioProviderSearchOutcome>(cacheKey);
        if (cached) return { ...cached, cached: true };
      }
      const outcome = await fn();
      if (useCache && query && outcome.status === 'available') {
        sharedAudioMetadataCache.set(cacheKey, outcome);
      }
      return outcome;
    };

    const settled = await Promise.allSettled([
      ...localProviders.map(p => runProvider(p.id, () => p.search(request), false)),
      ...remoteProviders.map(p => runProvider(p.id, () => p.search(request), true)),
    ]);

    const orderedProviders = [...localProviders, ...remoteProviders];
    const providerOutcomes: AudioProviderSearchOutcome[] = settled.map((res, idx) => {
      const p = orderedProviders[idx];
      if (res.status === 'fulfilled') return res.value;
      if (res.reason instanceof Error && res.reason.name === 'AbortError') {
        throw res.reason;
      }
      return {
        providerId: p.id,
        status: 'unavailable',
        results: [],
        error: res.reason instanceof Error ? res.reason.message : `${p.name} failed to respond.`,
      };
    });

    const deduped: AudioSearchResult[] = [];
    const seen = new Set<string>();
    for (const outcome of providerOutcomes) {
      for (const item of outcome.results) {
        const stableKey = `${item.providerId}:${item.id}`;
        if (!seen.has(stableKey)) {
          seen.add(stableKey);
          deduped.push(item);
        }
      }
    }

    return {
      query,
      results: deduped,
      providerOutcomes,
      timestamp: new Date().toISOString(),
    };
  }
}
