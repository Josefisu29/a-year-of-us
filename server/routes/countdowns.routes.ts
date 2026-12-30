import type { Express, Request, Response } from 'express';
import type { CountdownRealtimeHub } from '../countdownRealtime.ts';
import { CountdownStore, isValidSafeCountdownId } from '../countdownStore.ts';
import { SlidingWindowRateLimiter } from '../musicDiscoveryService.ts';
import type { CountdownCategory, CountdownListQuery } from '../../src/types/countdown.ts';

export interface CountdownRoutesDependencies {
  store: CountdownStore;
  getClientIp: (req: Request) => string;
  realtimeHub?: CountdownRealtimeHub;
}

export function registerCountdownRoutes(app: Express, deps: CountdownRoutesDependencies): void {
  const { store, getClientIp, realtimeHub } = deps;
  const writeRateLimiter = new SlidingWindowRateLimiter(45, 10 * 60 * 1000);
  const wishRateLimiter = new SlidingWindowRateLimiter(15, 10 * 60 * 1000);
  const adminLoginRateLimiter = new SlidingWindowRateLimiter(10, 15 * 60 * 1000);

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
      const result = await store.joinEvent(String(req.params.id || ''), {
        participantId,
        displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
        showDisplayName: typeof req.body?.showDisplayName === 'boolean' ? req.body.showDisplayName : undefined,
        countryCode: typeof req.body?.countryCode === 'string' ? req.body.countryCode : undefined,
        notificationsEnabled:
          typeof req.body?.notificationsEnabled === 'boolean' ? req.body.notificationsEnabled : undefined,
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
      res.json(result);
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
      });
      realtimeHub?.broadcastWishAdded(wish, store.getHydratedEventById(wish.eventId));
      res.status(201).json({ wish });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode || 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Could not post wish.' });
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
}
