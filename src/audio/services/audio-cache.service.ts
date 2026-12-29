interface ClientCacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Client-side metadata-only cache for audio search results and provider statuses.
 * Never stores audio binaries.
 */
export class AudioMetadataCacheService {
  private readonly store = new Map<string, ClientCacheEntry<unknown>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 5 * 60 * 1000, maxEntries = 100) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, customTtlMs?: number): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + (customTtlMs ?? this.ttlMs),
    });
  }

  clear(): void {
    this.store.clear();
  }
}

export const sharedAudioMetadataCache = new AudioMetadataCacheService();
