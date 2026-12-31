import type { Express, Request, Response } from 'express';
import {
  ShareAttributionStore,
  isSafeConfiguredOrigin,
  type AttributionModel,
  type ShareDestination,
  type ShareEventType,
} from '../shareAttributionStore.ts';
import type { CountdownStore } from '../countdownStore.ts';

interface RateLimiterLike {
  check: (key: string) => { allowed: boolean; remaining: number; retryAfterSec: number };
}

function getBearer(req: Request): string {
  const header = String(req.headers.authorization || '');
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
}

function getSafeRequestOrigin(req: Request): string {
  const configured = (process.env.PUBLIC_APP_URL || '').trim();
  if (configured) {
    const valid = isSafeConfiguredOrigin(configured);
    if (valid) return valid;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const safeProto = proto === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (rawHost && /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)) {
    const candidate = `${safeProto}://${rawHost}`;
    const valid = isSafeConfiguredOrigin(candidate);
    if (valid) return valid;
  }
  return 'https://ayearofus.app';
}

export function registerShareRoutes(
  app: Express,
  deps: {
    shareStore: ShareAttributionStore;
    countdownStore: CountdownStore;
    rateLimiter: RateLimiterLike;
    getClientIp: (req: Request) => string;
  }
): void {
  const { shareStore, countdownStore, rateLimiter, getClientIp } = deps;

  app.post('/api/shares', async (req: Request, res: Response) => {
    const verdict = rateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `Share link rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
        code: 'SHARE_RATE_LIMITED',
      });
      return;
    }

    try {
      const body = (req.body || {}) as {
        destination?: ShareDestination;
        participantId?: string;
        showReferrerName?: boolean;
        displayName?: string;
        title?: string;
        ttlDays?: number;
        attributionModel?: AttributionModel;
      };
      if (!body.destination || typeof body.destination !== 'object') {
        res.status(400).json({ error: 'Missing share destination.', code: 'INVALID_DESTINATION' });
        return;
      }

      const result = await shareStore.createShareLink({
        destination: body.destination,
        referrerKey:
          typeof body.participantId === 'string' ? body.participantId.trim().slice(0, 128) : undefined,
        showReferrerName: Boolean(body.showReferrerName),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        ttlDays: typeof body.ttlDays === 'number' ? body.ttlDays : undefined,
        attributionModel:
          body.attributionModel === 'last-touch' ? 'last-touch' : 'first-touch',
        origin: getSafeRequestOrigin(req),
      });

      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Could not create share link.',
        code: 'SHARE_CREATE_FAILED',
      });
    }
  });

  app.post('/api/shares/resolve', async (req: Request, res: Response) => {
    const verdict = rateLimiter.check(getClientIp(req));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({ error: 'Too many requests.', code: 'SHARE_RATE_LIMITED' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');

    const body = (req.body || {}) as { refToken?: string; visitorId?: string };
    const result = await shareStore.resolveAndAttributeShare({
      refToken: typeof body.refToken === 'string' ? body.refToken : '',
      visitorId: typeof body.visitorId === 'string' ? body.visitorId.slice(0, 128) : undefined,
    });
    if (!result.ok) {
      const status =
        result.reason === 'not_found'
          ? 404
          : result.reason === 'expired' || result.reason === 'revoked'
            ? 410
            : 400;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/shares/event', async (req: Request, res: Response) => {
    const verdict = rateLimiter.check(getClientIp(req));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({ error: 'Too many requests.', code: 'SHARE_RATE_LIMITED' });
      return;
    }
    const body = (req.body || {}) as {
      refToken?: string;
      eventType?: ShareEventType;
      visitorId?: string;
    };
    const allowed: ShareEventType[] = [
      'initiated',
      'copied',
      'native_completed',
      'registered',
      'converted',
    ];
    if (!body.eventType || !allowed.includes(body.eventType)) {
      res.status(400).json({ error: 'Unsupported share event type.', code: 'INVALID_EVENT' });
      return;
    }

    const result = await shareStore.recordShareEvent({
      refToken: typeof body.refToken === 'string' ? body.refToken : '',
      eventType: body.eventType as Exclude<ShareEventType, 'generated' | 'opened' | 'attributed'>,
      visitorId: typeof body.visitorId === 'string' ? body.visitorId.slice(0, 128) : undefined,
    });
    if (!result.ok) {
      const status = result.reason === 'not_found' ? 404 : result.reason === 'expired' || result.reason === 'revoked' ? 410 : 400;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/shares/:shareId/revoke', async (req: Request, res: Response) => {
    const shareId = String(req.params.shareId || '').trim();
    const ownerToken = String(req.headers['x-owner-token'] || req.body?.ownerToken || '').trim();
    const admin = countdownStore.verifyAdminBearerToken(getBearer(req));
    try {
      const ok = await shareStore.revokeShareLink(shareId, {
        ownerToken,
        isAdmin: Boolean(admin),
      });
      if (!ok) {
        res.status(404).json({ error: 'Share link not found.', code: 'NOT_FOUND' });
        return;
      }
      res.json({ ok: true, shareId, status: 'revoked' });
    } catch {
      res.status(403).json({ error: 'Unauthorized to revoke this share link.', code: 'FORBIDDEN' });
    }
  });

  app.get('/s/:refToken', async (req: Request, res: Response) => {
    const refToken = String(req.params.refToken || '').trim();
    const verdict = rateLimiter.check(getClientIp(req));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).send('Rate limit reached. Please wait a moment and try again.');
      return;
    }

    const safeOrigin = getSafeRequestOrigin(req);
    const parsed = shareStore.parseRefToken(refToken);
    if (!parsed) {
      res.redirect(302, `${safeOrigin}/?share_error=invalid_token`);
      return;
    }

    const result = await shareStore.resolveAndAttributeShare({
      refToken,
      visitorId: getClientIp(req),
    });

    if (result.ok && result.destination) {
      const canonicalPath = result.canonicalPath || '/';
      const sep = canonicalPath.includes('#') ? '&' : '#';
      const targetUrl = `${safeOrigin}${canonicalPath}${sep}ref=${encodeURIComponent(refToken)}`;
      res.redirect(302, targetUrl);
      return;
    }

    const reason = result.ok ? 'unknown' : result.reason;
    res.redirect(302, `${safeOrigin}/?share_error=${encodeURIComponent(reason)}`);
  });

  app.get('/api/shares/item/:shareId', async (req: Request, res: Response) => {
    const shareId = String(req.params.shareId || '').trim();
    const link = await shareStore.getShareLink(shareId);
    if (!link) {
      res.status(404).json({ error: 'Share link not found.', code: 'NOT_FOUND' });
      return;
    }
    res.json({
      shareId: link.shareId,
      status: shareStore.resolveEffectiveStatus(link),
      destination: link.destination,
      title: link.title,
      attributionModel: link.attributionModel,
      metrics: link.metrics,
      createdAt: link.createdAt,
      expiresAt: link.expiresAt,
    });
  });

  app.get('/api/shares/admin/analytics', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const admin = countdownStore.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(401).json({ error: 'Administrator authentication required.', code: 'UNAUTHORIZED' });
      return;
    }
    const analytics = await shareStore.getAdminAnalytics();
    res.json(analytics);
  });
}
