import type { Express, Request, Response } from 'express';
import type { AudioCategory, AudioSearchResult } from '../../src/audio/contracts/audio.types.ts';
import type { AudioProviderSearchOutcome } from '../../src/audio/contracts/provider.types.ts';
import {
  isValidProviderItemId,
  parseBoundedInt,
  parseRequestedProviders,
  sanitizeAudioSearchQuery,
} from '../middleware/audio-security.middleware.ts';
import { AudioRequestLimitService } from '../services/audio-request-limit.service.ts';
import { OpenverseServerProvider } from '../providers/openverse.server.ts';
import { WikimediaServerProvider } from '../providers/wikimedia.server.ts';

export interface AudioRoutesDependencies {
  openverseProvider?: OpenverseServerProvider;
  wikimediaProvider?: WikimediaServerProvider;
  rateLimiter?: AudioRequestLimitService;
  getClientIp?: (req: Request) => string;
}

const VALID_CATEGORIES = new Set<AudioCategory>([
  'featured',
  'music',
  'instrumental',
  'cinematic',
  'emotional',
  'celebration',
  'nigerian-vibes',
  'family',
  'friendship',
  'romantic',
  'ambient',
  'sound-effect',
  'transition',
  'narration',
  'my-audio',
]);

export function registerAudioDiscoveryRoutes(
  app: Express,
  deps?: AudioRoutesDependencies
): {
  openverseProvider: OpenverseServerProvider;
  wikimediaProvider: WikimediaServerProvider;
} {
  const openverseProvider = deps?.openverseProvider ?? new OpenverseServerProvider();
  const wikimediaProvider = deps?.wikimediaProvider ?? new WikimediaServerProvider();
  const rateLimiter = deps?.rateLimiter ?? new AudioRequestLimitService(45, 60_000);
  const searchEnabled = String(process.env.AUDIO_SEARCH_ENABLED || 'true').toLowerCase() !== 'false';
  const defaultPageSize = parseBoundedInt(process.env.AUDIO_DEFAULT_PAGE_SIZE, 12, 4, 25);

  const getIp =
    deps?.getClientIp ??
    ((req: Request): string => {
      const forwarded = req.headers['x-forwarded-for'];
      if (typeof forwarded === 'string' && forwarded.trim()) {
        return forwarded.split(',')[0].trim();
      }
      return req.socket?.remoteAddress || 'unknown';
    });

  // 1. Provider list & safe status (never leaks secrets)
  app.get('/api/audio/providers', (_req: Request, res: Response) => {
    const openverse = openverseProvider.getStatus();
    const wikimedia = wikimediaProvider.getStatus();
    res.json({
      ok: true,
      searchEnabled,
      providers: [
        {
          providerId: 'techspace',
          name: 'The TechSpace Sound Library',
          enabled: true,
          state: 'available',
          mode: 'local',
          message: 'Verified first-party A Year of Us compositions and studio sound effects.',
        },
        {
          providerId: 'local',
          name: 'My Audio (This Device)',
          enabled: true,
          state: 'available',
          mode: 'local',
          message: 'Device-local IndexedDB audio library.',
        },
        {
          providerId: openverse.providerId,
          name: openverse.name,
          enabled: openverse.enabled,
          state: openverse.state,
          mode: openverse.mode,
          message: openverse.message,
          attributionNotice: openverse.attributionNotice,
          lastCheckedAt: openverse.lastCheckedAt,
        },
        wikimedia,
      ],
      attribution: {
        openverse: 'Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse.',
      },
    });
  });

  // 2. Openverse safe provider health/status
  app.get('/api/audio/providers/openverse/status', (_req: Request, res: Response) => {
    const status = openverseProvider.getStatus();
    res.json({
      ok: true,
      provider: {
        providerId: status.providerId,
        name: status.name,
        enabled: status.enabled,
        state: status.state,
        mode: status.mode,
        message: status.message,
        attributionNotice: status.attributionNotice,
        lastCheckedAt: status.lastCheckedAt,
        auth: {
          authEnabled: status.auth.authEnabled,
          credentialsConfigured: status.auth.credentialsConfigured,
          mode: status.auth.mode,
          tokenCached: status.auth.tokenCached,
          tokenExpiresAt: status.auth.tokenExpiresAt,
          lastError: status.auth.lastError,
        },
      },
    });
  });

  // 3. Wikimedia Commons safe provider health/status
  app.get('/api/audio/providers/wikimedia/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      provider: wikimediaProvider.getStatus(),
    });
  });

  // 4. Unified multi-provider search with Promise.allSettled() isolation
  app.get('/api/audio/search', async (req: Request, res: Response) => {
    if (!searchEnabled) {
      return res.status(503).json({
        error: 'Online audio discovery is temporarily disabled by server configuration.',
      });
    }

    const limitVerdict = rateLimiter.check(`search:${getIp(req)}`);
    if (!limitVerdict.allowed) {
      res.setHeader('Retry-After', String(limitVerdict.retryAfterSec));
      return res.status(429).json({
        error: `Too many audio search requests. Please wait ${limitVerdict.retryAfterSec}s.`,
        retryAfterSec: limitVerdict.retryAfterSec,
      });
    }

    const query = sanitizeAudioSearchQuery(req.query.q);
    if (!query) {
      return res.status(400).json({
        error: 'Please enter a search query (q).',
      });
    }

    const { providers, invalid } = parseRequestedProviders(req.query.providers);
    if (invalid.length > 0) {
      return res.status(400).json({
        error: `Unsupported audio provider(s): ${invalid.join(', ')}. Allowed remote providers: openverse, wikimedia.`,
      });
    }

    const page = parseBoundedInt(req.query.page, 1, 1, 20);
    const pageSize = parseBoundedInt(req.query.pageSize, defaultPageSize, 1, 25);
    const rawCat = String(req.query.category || '').trim().toLowerCase() as AudioCategory;
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : undefined;
    const rawLic = String(req.query.licence || 'all').trim().toLowerCase();
    const licenceFilter =
      rawLic === 'cc0-pd' || rawLic === 'cc-by' || rawLic === 'commercial-safe'
        ? rawLic
        : 'all';

    const tasks = providers.map(async (providerId): Promise<AudioProviderSearchOutcome> => {
      if (providerId === 'openverse') {
        return openverseProvider.search({ query, page, pageSize, category, licenceFilter });
      }
      return wikimediaProvider.search({ query, page, pageSize, category, licenceFilter });
    });

    const settled = await Promise.allSettled(tasks);
    const providerOutcomes: AudioProviderSearchOutcome[] = settled.map((entry, idx) => {
      if (entry.status === 'fulfilled') return entry.value;
      return {
        providerId: providers[idx],
        status: 'unavailable',
        results: [],
        error: entry.reason instanceof Error ? entry.reason.message : 'Provider request failed.',
      };
    });

    // Interleave & deduplicate deterministically by provider:id
    const deduped: AudioSearchResult[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(0, ...providerOutcomes.map(p => p.results.length));
    for (let i = 0; i < maxLen; i += 1) {
      for (const outcome of providerOutcomes) {
        const item = outcome.results[i];
        if (!item) continue;
        const key = `${item.providerId}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          deduped.push(item);
        }
      }
    }

    return res.json({
      query,
      results: deduped,
      providers: providerOutcomes.map(o => ({
        providerId: o.providerId,
        status: o.status,
        count: o.results.length,
        totalCount: o.totalCount,
        cached: Boolean(o.cached),
        error: o.error,
      })),
      pagination: {
        page,
        pageSize,
        returned: deduped.length,
        hasMore: providerOutcomes.some(o => (o.totalCount ?? 0) > page * pageSize),
      },
      attribution: {
        openverse: 'Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse.',
      },
    });
  });

  // 5. Openverse item detail
  app.get('/api/audio/openverse/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!isValidProviderItemId('openverse', id)) {
      return res.status(400).json({ error: 'Invalid Openverse audio ID.' });
    }
    const limitVerdict = rateLimiter.check(`detail:${getIp(req)}`);
    if (!limitVerdict.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait briefly.' });
    }
    const lookup = await openverseProvider.getById(id);
    if (!lookup.item) {
      return res.status(lookup.status || 404).json({ error: lookup.error || 'Openverse audio item not found.' });
    }
    return res.json({ item: lookup.item });
  });

  // 6. Wikimedia Commons item detail
  app.get('/api/audio/wikimedia/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!isValidProviderItemId('wikimedia', id)) {
      return res.status(400).json({ error: 'Invalid Wikimedia Commons audio ID.' });
    }
    const limitVerdict = rateLimiter.check(`detail:${getIp(req)}`);
    if (!limitVerdict.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait briefly.' });
    }
    const lookup = await wikimediaProvider.getById(id);
    if (!lookup.item) {
      return res.status(lookup.status || 404).json({ error: lookup.error || 'Wikimedia Commons audio item not found.' });
    }
    return res.json({ item: lookup.item });
  });

  return { openverseProvider, wikimediaProvider };
}
