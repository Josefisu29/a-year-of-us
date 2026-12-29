interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
}

/**
 * Bounded TTL in-memory cache strictly for provider metadata & search results.
 * Audio binaries are never cached here.
 */
export class AudioProviderCacheService {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlSeconds?: number; maxEntries?: number }) {
    const envTtl = Number(process.env.AUDIO_PROVIDER_CACHE_TTL_SECONDS || '');
    const ttlSeconds =
      options?.ttlSeconds ??
      (Number.isFinite(envTtl) && envTtl >= 30 && envTtl <= 86400 ? envTtl : 900);
    this.ttlMs = ttlSeconds * 1000;
    this.maxEntries = options?.maxEntries ?? 300;
  }

  getTtlSeconds(): number {
    return Math.round(this.ttlMs / 1000);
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
    const now = Date.now();
    this.store.set(key, {
      value,
      createdAt: now,
      expiresAt: now + (customTtlMs ?? this.ttlMs),
    });
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}
