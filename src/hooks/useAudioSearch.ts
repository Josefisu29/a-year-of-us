import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AudioAsset } from '../types/soundStudio';
import type { AudioCategory, AudioProviderId, AudioSearchResult } from '../audio/contracts/audio.types';
import type { AudioProviderSearchOutcome, AudioProviderStatus } from '../audio/contracts/provider.types';
import { AudioProviderRegistry } from '../audio/providers/audio-provider.registry';
import { LocalLibraryProvider } from '../audio/providers/local-library.provider';
import { TechSpaceLibraryProvider } from '../audio/providers/techspace-library.provider';
import { OpenverseAudioProvider } from '../audio/providers/openverse.provider';
import { WikimediaAudioProvider } from '../audio/providers/wikimedia.provider';
import { UniversalAudioSearchService } from '../audio/services/universal-audio-search';

export interface UseAudioSearchOptions {
  userAudioAssets: AudioAsset[];
  defaultProviders?: AudioProviderId[];
}

export function useAudioSearch(options: UseAudioSearchOptions) {
  const assetsRef = useRef<AudioAsset[]>(options.userAudioAssets);
  assetsRef.current = options.userAudioAssets;

  const { registry, searchService, openverse, wikimedia } = useMemo(() => {
    const reg = new AudioProviderRegistry();
    const local = new LocalLibraryProvider(() => assetsRef.current);
    const techspace = new TechSpaceLibraryProvider();
    const ov = new OpenverseAudioProvider();
    const wm = new WikimediaAudioProvider();
    reg.register(techspace);
    reg.register(local);
    reg.register(ov);
    reg.register(wm);
    return {
      registry: reg,
      searchService: new UniversalAudioSearchService(reg),
      openverse: ov,
      wikimedia: wm,
    };
  }, []);

  const [query, setQuery] = useState('');
  const [selectedProviders, setSelectedProviders] = useState<AudioProviderId[]>(
    options.defaultProviders || ['techspace', 'local', 'openverse', 'wikimedia']
  );
  const [category, setCategory] = useState<AudioCategory | undefined>(undefined);
  const [licenceFilter, setLicenceFilter] = useState<'all' | 'cc0-pd' | 'cc-by' | 'commercial-safe'>('all');
  const [results, setResults] = useState<AudioSearchResult[]>([]);
  const [providerOutcomes, setProviderOutcomes] = useState<AudioProviderSearchOutcome[]>([]);
  const [providerStatuses, setProviderStatuses] = useState<AudioProviderStatus[]>(() => registry.getAllStatuses());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refreshProviderStatuses = useCallback(async () => {
    await Promise.allSettled([openverse.refreshStatus(), wikimedia.refreshStatus()]);
    setProviderStatuses(registry.getAllStatuses());
  }, [openverse, wikimedia, registry]);

  useEffect(() => {
    refreshProviderStatuses().catch(() => {});
  }, [refreshProviderStatuses]);

  const runSearch = useCallback(
    async (overrides?: {
      query?: string;
      providers?: AudioProviderId[];
      category?: AudioCategory;
      licenceFilter?: 'all' | 'cc0-pd' | 'cc-by' | 'commercial-safe';
      page?: number;
    }) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      const q = overrides?.query !== undefined ? overrides.query : query;
      const providers = overrides?.providers ?? selectedProviders;
      const cat = overrides?.category !== undefined ? overrides.category : category;
      const lic = overrides?.licenceFilter ?? licenceFilter;

      setLoading(true);
      setError(null);
      try {
        const agg = await searchService.search({
          query: q,
          providers,
          category: cat,
          licenceFilter: lic,
          page: overrides?.page ?? 1,
          pageSize: 12,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setResults(agg.results);
          setProviderOutcomes(agg.providerOutcomes);
          setProviderStatuses(registry.getAllStatuses());
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Audio search failed.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [query, selectedProviders, category, licenceFilter, searchService, registry]
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return {
    query,
    setQuery,
    selectedProviders,
    setSelectedProviders,
    category,
    setCategory,
    licenceFilter,
    setLicenceFilter,
    results,
    providerOutcomes,
    providerStatuses,
    loading,
    error,
    runSearch,
    refreshProviderStatuses,
  };
}
