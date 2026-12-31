import type { Express, Request, Response } from 'express';
import type { CountdownRealtimeHub } from '../countdownRealtime.ts';
import type { CountdownSchedulerService } from '../countdownScheduler.ts';
import { CountdownStore, isValidSafeCountdownId } from '../countdownStore.ts';
import { GoodwillAiService } from '../goodwillAiService.ts';
import { SlidingWindowRateLimiter } from '../musicDiscoveryService.ts';
import { isValidPushEndpointUrl, type WebPushService } from '../webPushService.ts';
import {
  computeParticipantArrivalUtcMs,
  isValidIanaTimeZone,
} from '../../src/lib/countdowns/countdownEngine.ts';
import type { CountdownCategory, CountdownListQuery } from '../../src/types/countdown.ts';

export interface CountdownRoutesDependencies {
  store: CountdownStore;
  getClientIp: (req: Request) => string;
  realtimeHub?: CountdownRealtimeHub;
  pushService?: WebPushService;
  scheduler?: CountdownSchedulerService;
  goodwillAiService?: GoodwillAiService;
}

export function registerCountdownRoutes(app: Express, deps: CountdownRoutesDependencies): void {
  const { store, getClientIp, realtimeHub, pushService, scheduler } = deps;
  const goodwillAiService = deps.goodwillAiService || new GoodwillAiService();
  const writeRateLimiter = new SlidingWindowRateLimiter(45, 10 * 60 * 1000);
  const wishRateLimiter = new SlidingWindowRateLimiter(15, 10 * 60 * 1000);
  const adminLoginRateLimiter = new SlidingWindowRateLimiter(10, 15 * 60 * 1000);
  const aiDraftRateLimiter = new SlidingWindowRateLimiter(12, 15 * 60 * 1000);

  const getBearer = (req: Request): string => {
    const header = req.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return '';
  };

  const getParticipantId = (req: Request): string => {
    const raw = String(req.headers['x-participant-id'] || '').trim();
    return isValidSafeCountdownId(raw) ? raw : '';
  };

  const getOwnerSecret = (req: Request): string =>
    String(req.headers['x-countdown-owner-secret'] || '').trim();

  const getPasscodeToken = (req: Request): string =>
    String(req.headers['x-countdown-passcode-token'] || '').trim();

  const getOwnerTokenMap = (req: Request): Record<string, string> => {
    const raw = req.headers['x-countdown-owner-map'];
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 8000) return {};
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object') return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (isValidSafeCountdownId(k) && typeof v === 'string' && v.length <= 120) {
          out[k] = v;
        }
      }
      return out;
    } catch {
      return {};
    }
  };

  const checkRate = (limiter: SlidingWindowRateLimiter, req: Request, res: Response, label: string): boolean => {
    const verdict = limiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `${label} rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
      });
      return false;
    }
    return true;
  };

  // Authoritative server UTC time reference for drift-free client synchronization
  app.get('/api/countdowns/time', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const nowMs = Date.now();
    res.json({
      serverNowMs: nowMs,
      iso: new Date(nowMs).toISOString(),
    });
  });

  // Admin auth status & first-run bootstrap / login
  app.get('/api/countdowns/admin/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = await store.getAdminAuthState(getBearer(req));
    res.json(state);
  });

  app.post('/api/countdowns/admin/claim', async (req: Request, res: Response) => {
    if (!checkRate(adminLoginRateLimiter, req, res, 'Admin setup')) return;
    try {
      const result = await store.claimFirstRunAdmin(
        String(req.body?.password || ''),
        String(req.body?.actorLabel || 'Workspace Administrator')
      );
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Admin setup failed.' });
    }
  });

  app.post('/api/countdowns/admin/login', async (req: Request, res: Response) => {
    if (!checkRate(adminLoginRateLimiter, req, res, 'Admin sign-in')) return;
    try {
      const result = await store.loginAdmin(
        String(req.body?.password || ''),
        String(req.body?.actorLabel || 'Event Administrator')
      );
      res.json(result);
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Invalid administrator credentials.' });
    }
  });

  app.get('/api/countdowns/admin/overview', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const overview = await store.getAdminOverview();
    res.json(overview);
  });

  app.post('/api/countdowns/admin/wishes/:eventId/:wishId/moderate', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    const decision = req.body?.decision;
    if (decision !== 'approved' && decision !== 'hidden' && decision !== 'removed') {
      res.status(400).json({ error: 'Decision must be approved, hidden, or removed.' });
      return;
    }
    try {
      const wish = await store.moderateWish(
        String(req.params.eventId || ''),
        String(req.params.wishId || ''),
        decision,
        admin
      );
      realtimeHub?.broadcastWishUpdated(wish, store.getHydratedEventById(wish.eventId));
      res.json({ wish });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not moderate wish.' });
    }
  });

  // Celebration Motion Library — published choreography config (public read, admin-authenticated publish)
  app.get('/api/countdowns/animations/config', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const config = await store.getPublishedAnimationConfig();
    res.json({ config });
  });

  app.put('/api/countdowns/admin/animations/config', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const config = await store.savePublishedAnimationConfig(req.body?.config, admin);
      realtimeHub?.broadcastAnimationsUpdated(config);
      res.json({ config });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Could not publish animation configuration.',
      });
    }
  });

  // Admin Message Studio — Story update & version restore
  app.put('/api/countdowns/admin/events/:id/story', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const payload = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const event = await store.updateEventStory(String(req.params.id || ''), payload, admin);
      realtimeHub?.broadcastEventUpdated(event);
      res.json({ event });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not save event story.' });
    }
  });

  app.post('/api/countdowns/admin/events/:id/story/restore', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const versionId = String(req.body?.versionId || '').trim();
      if (!versionId) {
        res.status(400).json({ error: 'versionId is required.' });
        return;
      }
      const event = await store.restoreEventStoryVersion(String(req.params.id || ''), versionId, admin);
      realtimeHub?.broadcastEventUpdated(event);
      res.json({ event });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not restore story version.' });
    }
  });

  // Admin-only explicit official catalog seed/migration
  app.post('/api/countdowns/admin/seed-catalog', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const result = await store.seedOfficialCatalog(admin);
      realtimeHub?.broadcastCatalogSynced(result);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Catalog sync failed.' });
    }
  });

  // Personal dashboard: created + joined countdowns for current participant
  app.get('/api/countdowns/mine', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.json({ created: [], joined: [] });
      return;
    }
    const result = await store.listPersonalAndJoined({
      participantId,
      ownerTokens: getOwnerTokenMap(req),
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  });

  // Participant global notification & timezone preferences (must precede /:id)
  app.get('/api/countdowns/preferences', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const preferences = await store.getParticipantPreferences(participantId);
    res.json({ preferences });
  });

  app.put('/api/countdowns/preferences', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const rawTz = req.body?.timeZone;
    if (typeof rawTz === 'string' && rawTz.trim() && !isValidIanaTimeZone(rawTz.trim())) {
      res.status(400).json({ error: `Invalid IANA timezone identifier: ${rawTz}` });
      return;
    }
    try {
      const preferences = await store.saveParticipantPreferences(participantId, req.body || {});
      realtimeHub?.broadcastToParticipant(participantId, {
        type: 'participant:updated',
        preferences,
      });
      res.json({ preferences });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not save preferences.' });
    }
  });

  // Standards-based Web Push (VAPID) key discovery & subscription lifecycle
  app.get('/api/countdowns/push/vapid-key', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pushService) {
      res.json({ configured: false, publicKey: '', source: 'unavailable' });
      return;
    }
    try {
      const info = await pushService.getPublicKeyInfo();
      res.json(info);
    } catch (error) {
      res.status(500).json({
        configured: false,
        error: error instanceof Error ? error.message : 'Could not load VAPID public key.',
      });
    }
  });

  app.get('/api/countdowns/push/status', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.json({ subscribed: false, activeCount: 0, expiredCount: 0 });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const subs = await store.listPushSubscriptionsForParticipant(participantId);
    const activeCount = subs.filter(s => s.active).length;
    res.json({
      subscribed: activeCount > 0,
      activeCount,
      expiredCount: subs.length - activeCount,
    });
  });

  app.post('/api/countdowns/push/subscribe', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Push subscription')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const sub = req.body?.subscription;
    if (!sub || typeof sub !== 'object' || !isValidPushEndpointUrl(sub.endpoint)) {
      res.status(400).json({ error: 'A valid HTTPS Web Push subscription endpoint is required.' });
      return;
    }
    const p256dh = String(sub.keys?.p256dh || '').trim();
    const auth = String(sub.keys?.auth || '').trim();
    if (!p256dh || !auth) {
      res.status(400).json({ error: 'Push subscription encryption keys (p256dh, auth) are required.' });
      return;
    }
    try {
      const saved = await store.savePushSubscription({
        participantId,
        endpoint: String(sub.endpoint),
        expirationTime: typeof sub.expirationTime === 'number' ? sub.expirationTime : null,
        keys: { p256dh, auth },
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      });
      res.status(201).json({
        subscribed: true,
        subscriptionId: saved.id,
      });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not save push subscription.' });
    }
  });

  app.delete('/api/countdowns/push/unsubscribe', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const endpoint = String(req.body?.endpoint || '').trim();
    if (!endpoint) {
      res.status(400).json({ error: 'Push subscription endpoint is required.' });
      return;
    }
    const removed = await store.removePushSubscription(participantId, endpoint);
    res.json({ ok: true, removed });
  });

  // Server-persisted participant notifications
  app.get('/api/countdowns/notifications', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const notifications = await store.listScheduledNotificationsForParticipant(participantId);
    res.json({
      notifications,
      unreadCount: notifications.filter(n => !n.read).length,
    });
  });

  app.post('/api/countdowns/notifications/:id/read', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const ok = await store.markScheduledNotificationRead(participantId, String(req.params.id || ''));
    res.json({ ok });
  });

  app.post('/api/countdowns/notifications/read-all', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const markedCount = await store.markAllScheduledNotificationsRead(participantId);
    res.json({ ok: true, markedCount });
  });

  // Permanent Celebration Inbox (must precede /:id)
  app.get('/api/countdowns/celebrations/inbox', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const celebrations = await store.listCelebrationsForParticipant(participantId);
    res.json({
      celebrations,
      counts: {
        total: celebrations.length,
        unseen: celebrations.filter(c => !c.seenAt).length,
        unread: celebrations.filter(c => !c.readAt).length,
        saved: celebrations.filter(c => c.saved).length,
      },
    });
  });

  app.get('/api/countdowns/celebrations/:id', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const celebration = await store.getCelebrationByIdForParticipant(String(req.params.id || ''), participantId);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration message not found.' });
      return;
    }
    res.json({ celebration });
  });

  app.post('/api/countdowns/celebrations/:id/seen', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const celebration = await store.markCelebrationSeen(String(req.params.id || ''), participantId);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration message not found.' });
      return;
    }
    realtimeHub?.broadcastToParticipant(participantId, {
      type: 'celebration:updated',
      celebration,
    });
    res.json({ celebration });
  });

  app.post('/api/countdowns/celebrations/:id/read', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const read = req.body?.read !== false;
    const celebration = await store.markCelebrationRead(String(req.params.id || ''), participantId, read);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration message not found.' });
      return;
    }
    realtimeHub?.broadcastToParticipant(participantId, {
      type: 'celebration:updated',
      celebration,
    });
    res.json({ celebration });
  });

  app.post('/api/countdowns/celebrations/:id/save', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const saved = typeof req.body?.saved === 'boolean' ? req.body.saved : undefined;
    const celebration = await store.toggleCelebrationSaved(String(req.params.id || ''), participantId, saved);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration message not found.' });
      return;
    }
    realtimeHub?.broadcastToParticipant(participantId, {
      type: 'celebration:updated',
      celebration,
    });
    res.json({ celebration });
  });

  app.post('/api/countdowns/celebrations/:id/share', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const celebration = await store.incrementCelebrationShared(String(req.params.id || ''), participantId);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration message not found.' });
      return;
    }
    res.json({ celebration });
  });

  // Resolve invitation token
  app.get('/api/countdowns/invite/:token', async (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    const result = await store.resolveInvitation(token);
    if (!result.valid) {
      res.status(404).json(result);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  });

  // Public discovery & filtered listing
  app.get('/api/countdowns', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    const query: CountdownListQuery = {
      search: typeof req.query.q === 'string' ? req.query.q : undefined,
      category: typeof req.query.category === 'string' ? (req.query.category as CountdownCategory | 'all') : 'all',
      region: typeof req.query.region === 'string' ? req.query.region : 'ALL',
      dateFilter: (typeof req.query.date === 'string' ? req.query.date : 'all') as CountdownListQuery['dateFilter'],
      sort: (typeof req.query.sort === 'string' ? req.query.sort : 'featured') as CountdownListQuery['sort'],
      kind: (typeof req.query.kind === 'string' ? req.query.kind : 'all') as CountdownListQuery['kind'],
      page: Number(req.query.page || 1),
      pageSize: Number(req.query.pageSize || 24),
    };
    const result = await store.listEvents(query, {
      participantId: getParticipantId(req),
      ownerTokenMap: getOwnerTokenMap(req),
      isAdmin: Boolean(admin),
      viewerTimeZone: typeof req.query.tz === 'string' ? req.query.tz : undefined,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  });

  // Create personal or (admin-only) general countdown
  app.post('/api/countdowns', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Countdown creation')) return;
    const participantId = getParticipantId(req) || String(req.body?.ownerId || '').trim();
    if (!isValidSafeCountdownId(participantId)) {
      res.status(400).json({ error: 'A valid participant session ID is required.' });
      return;
    }
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const created = await store.createEvent(
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {},
        {
          participantId,
          ownerDisplayName: typeof req.body?.ownerDisplayName === 'string' ? req.body.ownerDisplayName : undefined,
          isAdmin: Boolean(admin),
          actorLabel: admin?.actorLabel,
        }
      );
      realtimeHub?.broadcastEventCreated(created.event);
      res.status(201).json(created);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not create countdown.' });
    }
  });

  // Single event detail (privacy & passcode-enforced; accepts id or slug)
  app.get('/api/countdowns/:id', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const detail = await store.getEventDetail(String(req.params.id || ''), {
        participantId: getParticipantId(req),
        ownerSecret: getOwnerSecret(req),
        inviteToken: typeof req.query.invite === 'string' ? req.query.invite : undefined,
        passcodeToken: getPasscodeToken(req),
        isAdmin: Boolean(admin),
      });
      if (!detail) {
        res.status(404).json({ error: 'Countdown not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(detail);
    } catch (error) {
      const typed = error as Error & { statusCode?: number; passcodeProtected?: boolean; eventId?: string };
      const status = typed.statusCode || 400;
      res.status(status).json({
        error: typed instanceof Error ? typed.message : 'Could not load countdown.',
        passcodeProtected: Boolean(typed.passcodeProtected),
        eventId: typed.eventId,
      });
    }
  });

  // Unlock passcode-protected private countdown (rate-limited, scrypt verified)
  app.post('/api/countdowns/:id/unlock', async (req: Request, res: Response) => {
    if (!checkRate(adminLoginRateLimiter, req, res, 'Passcode unlock')) return;
    try {
      const result = await store.unlockEventWithPasscode(
        String(req.params.id || ''),
        String(req.body?.passcode || ''),
        getParticipantId(req)
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 401;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Invalid passcode.' });
    }
  });

  // Update countdown (ownership / admin enforced)
  app.patch('/api/countdowns/:id', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Countdown edit')) return;
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const event = await store.updateEvent(
        String(req.params.id || ''),
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {},
        {
          participantId: getParticipantId(req),
          ownerSecret: getOwnerSecret(req),
          isAdmin: Boolean(admin),
          actorLabel: admin?.actorLabel,
        }
      );
      const summary = store.getParticipantSummary(event.id);
      realtimeHub?.broadcastEventUpdated(event, summary);
      res.json({ event });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not update countdown.' });
    }
  });

  // Delete countdown (ownership / admin enforced)
  app.delete('/api/countdowns/:id', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      await store.init();
      const target = store.resolveEventRecord(String(req.params.id || ''));
      const memberIds = target ? store.getEventMemberIds(target.id) : [];
      await store.deleteEvent(String(req.params.id || ''), {
        participantId: getParticipantId(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
        actorLabel: admin?.actorLabel,
      });
      if (target) {
        realtimeHub?.broadcastEventDeleted(target.id, target.ownerId, memberIds);
      }
      res.json({ deleted: true, id: req.params.id });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not delete countdown.' });
    }
  });

  // Join countdown (idempotent, duplicate-safe)
  app.post('/api/countdowns/:id/join', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Countdown join')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const requestedTz =
        typeof req.body?.timeZone === 'string' && req.body.timeZone.trim()
          ? req.body.timeZone.trim()
          : undefined;
      if (requestedTz && !isValidIanaTimeZone(requestedTz)) {
        res.status(400).json({ error: `Invalid IANA timezone identifier: ${requestedTz}` });
        return;
      }
      const result = await store.joinEvent(String(req.params.id || ''), {
        participantId,
        displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
        showDisplayName: typeof req.body?.showDisplayName === 'boolean' ? req.body.showDisplayName : undefined,
        countryCode: typeof req.body?.countryCode === 'string' ? req.body.countryCode : undefined,
        timeZone: requestedTz,
        isAuthenticated: Boolean(req.body?.isAuthenticated || req.body?.authUid),
        authUid: typeof req.body?.authUid === 'string' ? req.body.authUid : undefined,
        notificationsEnabled:
          typeof req.body?.notificationsEnabled === 'boolean' ? req.body.notificationsEnabled : undefined,
        notificationPrefs:
          req.body?.notificationPrefs && typeof req.body.notificationPrefs === 'object'
            ? req.body.notificationPrefs
            : undefined,
        inviteToken: typeof req.body?.inviteToken === 'string' ? req.body.inviteToken : undefined,
        passcodeToken: getPasscodeToken(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
      });
      const summary = store.getParticipantSummary(result.event.id);
      realtimeHub?.broadcastEventUpdated(result.event, {
        ...summary,
        membershipChangedFor: { participantId, action: 'joined' },
      });
      let confirmationNotification = null;
      if (!result.alreadyJoined && scheduler) {
        try {
          confirmationNotification = await scheduler.sendJoinConfirmation(result.event, result.membership);
        } catch {
          // Non-blocking: membership is already persisted
        }
      }
      res.json({ ...result, confirmationNotification });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not join countdown.' });
    }
  });

  // Leave countdown
  app.post('/api/countdowns/:id/leave', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    try {
      const result = await store.leaveEvent(String(req.params.id || ''), participantId);
      if (result.removed) {
        const summary = store.getParticipantSummary(result.event.id);
        realtimeHub?.broadcastEventUpdated(result.event, {
          ...summary,
          memberIds: [...store.getEventMemberIds(result.event.id), participantId],
          membershipChangedFor: { participantId, action: 'left' },
        });
      }
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not leave countdown.' });
    }
  });

  // Ephemeral live viewer presence heartbeat
  app.post('/api/countdowns/:id/heartbeat', (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    const rawId = String(req.params.id || '');
    const canonicalId = store.resolveEventRecord(rawId)?.id || rawId;
    const before = store.getHydratedEventById(canonicalId)?.metrics.liveViewers ?? 0;
    const liveViewers = participantId ? store.recordHeartbeat(canonicalId, participantId) : 0;
    if (participantId && liveViewers !== before) {
      realtimeHub?.broadcastPresenceUpdate(canonicalId, liveViewers);
    }
    res.json({ liveViewers });
  });

  // Wish wall: list, post, delete, react, report (with backend-enforced private group isolation)
  app.get('/api/countdowns/:id/wishes', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const result = await store.listWishes(String(req.params.id || ''), {
        page: Number(req.query.page || 1),
        pageSize: Number(req.query.pageSize || 12),
        participantId: getParticipantId(req),
        includePending: Boolean(admin),
        groupId: typeof req.query.groupId === 'string' ? req.query.groupId : undefined,
        ownerSecret: getOwnerSecret(req),
        inviteToken: typeof req.query.invite === 'string' ? req.query.invite : undefined,
        passcodeToken: getPasscodeToken(req),
        isAdmin: Boolean(admin),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 403;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not load wishes.' });
    }
  });

  app.get('/api/countdowns/:id/wishes/in-motion', async (req: Request, res: Response) => {
    try {
      const rawId = String(req.params.id || '');
      const filter = req.query.filter as 'all' | 'personal' | 'community' | 'official' | undefined;
      const includeCommunity = req.query.includeCommunity !== 'false';
      const result = await store.listWishesInMotion(rawId, getParticipantId(req), {
        filter: filter || 'all',
        includeCommunity,
      });
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 404;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not load Wishes in Motion.' });
    }
  });

  app.post('/api/countdowns/:id/wishes', async (req: Request, res: Response) => {
    if (!checkRate(wishRateLimiter, req, res, 'Wish wall')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const wish = await store.addWish(String(req.params.id || ''), {
        participantId,
        authorName: typeof req.body?.authorName === 'string' ? req.body.authorName : undefined,
        countryCode: typeof req.body?.countryCode === 'string' ? req.body.countryCode : undefined,
        message: String(req.body?.message || ''),
        groupId: typeof req.body?.groupId === 'string' ? req.body.groupId : undefined,
        inviteToken: typeof req.body?.inviteToken === 'string' ? req.body.inviteToken : undefined,
        passcodeToken: getPasscodeToken(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
        templateStyle: req.body?.templateStyle,
        isAnonymous: Boolean(req.body?.isAnonymous),
        visibility: req.body?.visibility,
        relationship: req.body?.relationship,
        recipientId: typeof req.body?.recipientId === 'string' ? req.body.recipientId : undefined,
        recipientName: typeof req.body?.recipientName === 'string' ? req.body.recipientName : undefined,
        photoUrl: typeof req.body?.photoUrl === 'string' ? req.body.photoUrl : undefined,
        photoCaption: typeof req.body?.photoCaption === 'string' ? req.body.photoCaption : undefined,
        voiceUrl: typeof req.body?.voiceUrl === 'string' ? req.body.voiceUrl : undefined,
        voiceDurationSec: typeof req.body?.voiceDurationSec === 'number' ? req.body.voiceDurationSec : undefined,
        soundThemeId: typeof req.body?.soundThemeId === 'string' ? req.body.soundThemeId : undefined,
      });
      realtimeHub?.broadcastWishAdded(wish, store.getHydratedEventById(wish.eventId));
      res.status(201).json({ wish });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not post wish.' });
    }
  });

  app.post('/api/countdowns/:id/wishes/:wishId/keepsake', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    try {
      const rawId = String(req.params.id || '');
      const wishId = String(req.params.wishId || '');
      const saved = Boolean(req.body?.saved);
      const result = await store.toggleWishKeepsake(rawId, wishId, participantId, saved);
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not save keepsake.' });
    }
  });

  app.delete('/api/countdowns/:id/wishes/:wishId', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const rawId = String(req.params.id || '');
      const result = await store.deleteWish(rawId, String(req.params.wishId || ''), {
        participantId: getParticipantId(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
        actorLabel: admin?.actorLabel,
      });
      const canonicalId = store.resolveEventRecord(rawId)?.id || rawId;
      realtimeHub?.broadcastWishDeleted(canonicalId, result.wishId, store.getHydratedEventById(canonicalId));
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 403;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not delete wish.' });
    }
  });

  // Private Groups for backend-enforced Private Group Wishes
  app.get('/api/countdowns/:id/groups', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    const groups = await store.listMyGroups(String(req.params.id || ''), getParticipantId(req), {
      ownerSecret: getOwnerSecret(req),
      isAdmin: Boolean(admin),
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ groups });
  });

  app.post('/api/countdowns/:id/groups', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Private group creation')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const group = await store.createPrivateGroup(String(req.params.id || ''), {
        participantId,
        ownerDisplayName: typeof req.body?.ownerDisplayName === 'string' ? req.body.ownerDisplayName : undefined,
        name: String(req.body?.name || ''),
        description: typeof req.body?.description === 'string' ? req.body.description : undefined,
        inviteToken: typeof req.body?.inviteToken === 'string' ? req.body.inviteToken : undefined,
        passcodeToken: getPasscodeToken(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
      });
      realtimeHub?.broadcastGroupUpdated(group.eventId, group.id);
      res.status(201).json({ group });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not create private group.' });
    }
  });

  app.post('/api/countdowns/:id/groups/join', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Private group join')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    try {
      const group = await store.joinPrivateGroup(
        String(req.params.id || ''),
        String(req.body?.joinCode || ''),
        participantId
      );
      realtimeHub?.broadcastGroupUpdated(group.eventId, group.id);
      res.json({ group });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not join private group.' });
    }
  });

  // Server-enforced Stage Live Reactions
  app.post('/api/countdowns/:id/reactions', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const rawId = String(req.params.id || '');
      const emoji = String(req.body?.emoji || '');
      const result = await store.recordStageReaction(rawId, participantId, emoji, {
        inviteToken: typeof req.body?.inviteToken === 'string' ? req.body.inviteToken : undefined,
        passcodeToken: getPasscodeToken(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
      });
      const canonicalId = store.resolveEventRecord(rawId)?.id || rawId;
      realtimeHub?.broadcastStageReaction(
        canonicalId,
        emoji,
        result.reactionCounts,
        result.totalReactions,
        store.getHydratedEventById(canonicalId)
      );
      res.json(result);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not record reaction.' });
    }
  });

  app.post('/api/countdowns/:id/wishes/:wishId/react', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    try {
      const wish = await store.toggleWishReaction(
        String(req.params.id || ''),
        String(req.params.wishId || ''),
        participantId,
        String(req.body?.emoji || '')
      );
      realtimeHub?.broadcastWishUpdated(wish, store.getHydratedEventById(wish.eventId));
      res.json({ wish });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not update reaction.' });
    }
  });

  app.post('/api/countdowns/:id/wishes/:wishId/report', async (req: Request, res: Response) => {
    if (!checkRate(wishRateLimiter, req, res, 'Wish report')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    try {
      const report = await store.reportWish(
        String(req.params.id || ''),
        String(req.params.wishId || ''),
        participantId,
        String(req.body?.reason || '')
      );
      realtimeHub?.broadcastAdminOverviewDirty(store.getHydratedEventById(report.eventId));
      res.status(201).json({ report });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not report wish.' });
    }
  });

  // Invitation list, create & revoke (owner / admin enforced)
  app.get('/api/countdowns/:id/invitations', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const invitations = await store.listInvitations(String(req.params.id || ''), {
        participantId: getParticipantId(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ invitations });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 403;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not load invitations.' });
    }
  });

  app.post('/api/countdowns/:id/invitations', async (req: Request, res: Response) => {
    if (!checkRate(writeRateLimiter, req, res, 'Invitation creation')) return;
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const invitation = await store.createInvitation(String(req.params.id || ''), {
        label: typeof req.body?.label === 'string' ? req.body.label : undefined,
        expiresInHours: Number(req.body?.expiresInHours || 24 * 14),
        maxUses: typeof req.body?.maxUses === 'number' ? req.body.maxUses : undefined,
        participantId: getParticipantId(req),
        ownerSecret: getOwnerSecret(req),
        isAdmin: Boolean(admin),
      });
      realtimeHub?.broadcastInvitationsUpdated(invitation.eventId);
      res.status(201).json({ invitation });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 403;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not create invitation.' });
    }
  });

  app.delete('/api/countdowns/:id/invitations/:token', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    try {
      const invitation = await store.revokeInvitation(
        String(req.params.id || ''),
        String(req.params.token || ''),
        {
          participantId: getParticipantId(req),
          ownerSecret: getOwnerSecret(req),
          isAdmin: Boolean(admin),
          actorLabel: admin?.actorLabel,
        }
      );
      realtimeHub?.broadcastInvitationsUpdated(invitation.eventId);
      res.json({ invitation });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 403;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not revoke invitation.' });
    }
  });

  // Privacy-safe analytics event tracking
  app.post('/api/countdowns/:id/analytics', async (req: Request, res: Response) => {
    const action = req.body?.action;
    if (
      action !== 'impression' &&
      action !== 'visit' &&
      action !== 'share' &&
      action !== 'stage_visit' &&
      action !== 'completion'
    ) {
      res.status(400).json({ error: 'Invalid analytics action.' });
      return;
    }
    const eventId = String(req.params.id || '');
    await store.recordAnalytics(eventId, action);
    realtimeHub?.broadcastAdminOverviewDirty(
      action === 'share' || action === 'completion' ? store.getHydratedEventById(eventId) : null
    );
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Modules 1–8: Per-Event Membership & Optional AI Goodwill Pre-Generation
  // ---------------------------------------------------------------------------

  // Per-event participant membership & timezone recalculation
  app.get('/api/countdowns/:id/membership', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    await store.init();
    res.setHeader('Cache-Control', 'no-store');
    const membership = store.getEventMembershipForParticipant(String(req.params.id || ''), participantId);
    res.json({ membership });
  });

  app.patch('/api/countdowns/:id/membership', async (req: Request, res: Response) => {
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    try {
      const membership = await store.updateMemberTimezoneAndPrefs(String(req.params.id || ''), participantId, {
        timeZone: typeof req.body?.timeZone === 'string' ? req.body.timeZone.trim() : undefined,
        displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
        notificationPrefs:
          req.body?.notificationPrefs && typeof req.body.notificationPrefs === 'object'
            ? req.body.notificationPrefs
            : undefined,
      });
      realtimeHub?.broadcastToParticipant(participantId, {
        type: 'participant:updated',
        eventId: membership.eventId,
        membership,
      });
      res.json({ membership });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not update participation.' });
    }
  });

  // Optional ahead-of-time personalised AI goodwill pre-generation (never blocks midnight!)
  app.post('/api/countdowns/:id/goodwill/prepare', async (req: Request, res: Response) => {
    if (!checkRate(aiDraftRateLimiter, req, res, 'Personal goodwill draft')) return;
    const participantId = getParticipantId(req);
    if (!participantId) {
      res.status(400).json({ error: 'Participant session header is required.' });
      return;
    }
    await store.init();
    const event = store.resolveEventRecord(String(req.params.id || ''));
    if (!event) {
      res.status(404).json({ error: 'Countdown not found.' });
      return;
    }
    const member = store.getEventMembershipForParticipant(event.id, participantId);
    if (!member) {
      res.status(403).json({ error: 'Join this countdown before preparing a personalised greeting.' });
      return;
    }
    if (!event.goodwillConfig?.allowAiPersonalization) {
      res.status(403).json({ error: 'AI personalisation is disabled for this celebration.' });
      return;
    }
    if (!goodwillAiService.isConfigured()) {
      res.status(503).json({
        error: 'AI goodwill drafting is not configured on this server. Your official goodwill message is ready and guaranteed at arrival.',
        code: 'AI_UNCONFIGURED',
      });
      return;
    }
    try {
      const arrival = computeParticipantArrivalUtcMs(event, member.timeZone, Date.now());
      const prepared = await goodwillAiService.generateDraft({
        event,
        participantName: member.displayName,
        participantTimeZone: arrival.effectiveTimeZone,
        contextNote: typeof req.body?.contextNote === 'string' ? req.body.contextNote : event.goodwillConfig?.aiPromptContext,
        occurrenceKey: arrival.occurrenceKey,
      });
      await store.saveMemberPreparedPersonalGoodwill(event.id, participantId, prepared);
      res.json({ prepared });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not pre-generate personalised goodwill message.';
      await store.recordOperationalError({
        scope: 'goodwill-ai',
        severity: 'warn',
        eventId: event.id,
        participantId,
        message: 'AI personal goodwill pre-generation failed (official fallback remains active).',
        details: msg,
      });
      res.status(502).json({ error: msg });
    }
  });

  // ---------------------------------------------------------------------------
  // Admin Operations: Real Participants, Goodwill Studio, Delivery Monitor & Retry
  // ---------------------------------------------------------------------------

  app.get('/api/countdowns/admin/participants', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const eventId = typeof req.query.eventId === 'string' && req.query.eventId.trim() ? req.query.eventId.trim() : undefined;
    const participants = await store.getAdminParticipants(eventId);
    res.json({ participants });
  });

  app.put('/api/countdowns/admin/events/:id/goodwill', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const event = await store.saveEventGoodwillConfig(String(req.params.id || ''), req.body || {}, admin);
      realtimeHub?.broadcastEventUpdated(event);
      res.json({ event });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not save goodwill configuration.' });
    }
  });

  app.post('/api/countdowns/admin/events/:id/goodwill/restore', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const versionId = String(req.body?.versionId || '').trim();
      if (!versionId) {
        res.status(400).json({ error: 'versionId is required.' });
        return;
      }
      const event = await store.restoreEventGoodwillVersion(String(req.params.id || ''), versionId, admin);
      realtimeHub?.broadcastEventUpdated(event);
      res.json({ event });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not restore goodwill version.' });
    }
  });

  app.post('/api/countdowns/admin/events/:id/goodwill/ai-draft', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    if (!checkRate(aiDraftRateLimiter, req, res, 'Admin goodwill AI draft')) return;
    await store.init();
    const event = store.resolveEventRecord(String(req.params.id || ''));
    if (!event) {
      res.status(404).json({ error: 'Countdown not found.' });
      return;
    }
    if (!goodwillAiService.isConfigured()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on this server. Official messages and prepared templates remain ready.',
        code: 'AI_UNCONFIGURED',
      });
      return;
    }
    try {
      const draft = await goodwillAiService.generateDraft({
        event,
        participantName: '{{participantName}}',
        participantTimeZone: '{{timeZone}}',
        brandName: typeof req.body?.brandName === 'string' ? req.body.brandName : undefined,
        tone: typeof req.body?.tone === 'string' ? req.body.tone : undefined,
        contextNote: typeof req.body?.contextNote === 'string' ? req.body.contextNote : undefined,
      });
      res.json({ draft });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not generate AI goodwill draft.';
      await store.recordOperationalError({
        scope: 'goodwill-ai',
        severity: 'warn',
        eventId: event.id,
        message: 'Admin AI goodwill draft failed.',
        details: msg,
      });
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/countdowns/admin/monitor', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const monitor = await store.getAdminDeliveryMonitor();
    res.json({
      ...monitor,
      scheduler: {
        running: scheduler?.isRunning() ?? false,
        lastTick: scheduler?.getLastTickSummary() ?? null,
      },
      aiConfigured: goodwillAiService.isConfigured(),
      pushVapidInfo: pushService ? await pushService.getPublicKeyInfo() : { configured: false },
    });
  });

  app.post('/api/countdowns/admin/notifications/:id/retry', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    try {
      const queued = await store.queueNotificationRetry(String(req.params.id || ''), admin);
      const tickSummary = scheduler ? await scheduler.tick() : null;
      res.json({ notification: queued, tickSummary });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not retry notification.' });
    }
  });

  app.post('/api/countdowns/admin/scheduler/run', async (req: Request, res: Response) => {
    const admin = store.verifyAdminBearerToken(getBearer(req));
    if (!admin) {
      res.status(403).json({ error: 'Administrator authentication is required.' });
      return;
    }
    if (!scheduler) {
      res.status(503).json({ error: 'Scheduler service is not attached.' });
      return;
    }
    const summary = await scheduler.tick();
    res.json({ summary });
  });
}
