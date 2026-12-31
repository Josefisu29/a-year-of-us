import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HostedStore, isValidSafeId, type HostedPayload, type HostedStorageMode } from './server/hostedStore.ts';
import { AI_STORY_TASKS, AI_WRITING_TONES, defaultAiStoryProvider, validateAiStoryRequest } from './server/aiStoryService.ts';
import {
  MusicDiscoveryService,
  SlidingWindowRateLimiter,
  isValidYouTubeVideoId,
  validateServerAudioExportRequest,
} from './server/musicDiscoveryService.ts';
import {
  FfmpegAudioExtractor,
  type ExtractAudioFormat,
} from './server/ffmpegAudioExtractor.ts';
import { UniversalAudioService } from './server/universalAudioService.ts';
import { registerAudioDiscoveryRoutes, type AudioRoutesDependencies } from './server/routes/audio.routes.ts';
import type { Server as HttpServer } from 'node:http';
import { CountdownStore } from './server/countdownStore.ts';
import { CountdownRealtimeHub } from './server/countdownRealtime.ts';
import { CountdownSchedulerService } from './server/countdownScheduler.ts';
import { WebPushService } from './server/webPushService.ts';
import { registerCountdownRoutes } from './server/routes/countdowns.routes.ts';
import { ShareAttributionStore } from './server/shareAttributionStore.ts';
import { registerShareRoutes } from './server/routes/shares.routes.ts';
import fs from 'node:fs';
import type { AcquisitionConfirmationPayload, UniversalSearchCategory } from './src/types/universalAudio.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

export function attachCountdownWebSocketServer(
  server: HttpServer,
  app: express.Express
): CountdownRealtimeHub | null {
  const hub = (app.locals?.countdownRealtime as CountdownRealtimeHub | undefined) || null;
  if (!hub) return null;
  hub.attachToServer(server);
  return hub;
}

export function createApiApp(
  store = new HostedStore(),
  musicService = new MusicDiscoveryService(),
  ffmpegExtractor = new FfmpegAudioExtractor(),
  options?: {
    aiRateLimiter?: SlidingWindowRateLimiter;
    publishRateLimiter?: SlidingWindowRateLimiter;
    universalAudioService?: UniversalAudioService;
    audioDiscovery?: Omit<AudioRoutesDependencies, 'getClientIp'>;
    countdownStore?: CountdownStore;
    countdownRealtime?: CountdownRealtimeHub;
    webPushService?: WebPushService;
    countdownScheduler?: CountdownSchedulerService;
    shareStore?: ShareAttributionStore;
    shareRateLimiter?: SlidingWindowRateLimiter;
  }
) {
  const aiRateLimiter = options?.aiRateLimiter ?? new SlidingWindowRateLimiter(20, 15 * 60 * 1000);
  const publishRateLimiter = options?.publishRateLimiter ?? new SlidingWindowRateLimiter(30, 15 * 60 * 1000);
  const shareRateLimiter = options?.shareRateLimiter ?? new SlidingWindowRateLimiter(60, 15 * 60 * 1000);
  const shareStore = options?.shareStore ?? new ShareAttributionStore();
  const universalAudio =
    options?.universalAudioService ??
    new UniversalAudioService({ musicDiscovery: musicService, ffmpegExtractor });
  const countdownStore = options?.countdownStore ?? new CountdownStore();
  const countdownRealtime = options?.countdownRealtime ?? new CountdownRealtimeHub(countdownStore);
  const webPushService = options?.webPushService ?? new WebPushService();
  const countdownScheduler =
    options?.countdownScheduler ??
    new CountdownSchedulerService({
      store: countdownStore,
      pushService: webPushService,
      realtimeHub: countdownRealtime,
    });
  const app = express();
  app.locals.countdownRealtime = countdownRealtime;
  app.locals.countdownScheduler = countdownScheduler;
  app.locals.webPushService = webPushService;
  app.locals.countdownStore = countdownStore;
  app.locals.shareStore = shareStore;
  app.set('trust proxy', 1);

  // Baseline security headers (omit X-Frame-Options so iframe preview embeds cleanly;
  // strict-origin-when-cross-origin preserves official YouTube IFrame Player compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '10mb' }));

  const getClientIp = (req: Request): string => {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.socket.remoteAddress || 'unknown';
  };

  const getBearerToken = (req: Request): string => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  };

  const getCloudCredentials = (req: Request): { ownerId: string; secret: string } => {
    const ownerId = String(req.headers['x-cloud-owner-id'] || '').trim();
    const secret = String(req.headers['x-cloud-sync-secret'] || '').trim();
    return { ownerId, secret };
  };

  // ---------------------------------------------------------------------------
  // System & Capability Discovery
  // ---------------------------------------------------------------------------

  app.get('/api/health', async (_req: Request, res: Response) => {
    await store.init();
    res.json({
      ok: true,
      version: '3.4.0',
      ai: {
        configured: defaultAiStoryProvider.isConfigured(),
        provider: defaultAiStoryProvider.name,
        model: defaultAiStoryProvider.model,
        tasks: AI_STORY_TASKS,
        tones: AI_WRITING_TONES,
      },
      music: {
        youtubeConfigured: musicService.youtubeProvider.isConfigured(),
        defaultRegion: 'NG',
        freeFirstMode: true,
        ffmpegExtractionAvailable: (await ffmpegExtractor.getStatus()).available,
      },
      hosting: {
        guestHostingAvailable: true,
        cloudSyncAvailable: true,
        defaultGuestRetentionDays: store.defaultGuestRetentionDays,
        maxGuestRetentionDays: store.maxGuestRetentionDays,
        maxImageMb: Math.round(store.maxImageBytes / 1024 / 1024),
        maxVideoMb: Math.round(store.maxVideoBytes / 1024 / 1024),
        guestQuotaMb: Math.round(store.guestQuotaBytes / 1024 / 1024),
        cloudUserQuotaMb: Math.round(store.cloudUserQuotaBytes / 1024 / 1024),
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Feature 7: Server-Side AI-Assisted Storytelling
  // ---------------------------------------------------------------------------

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.json({
      configured: defaultAiStoryProvider.isConfigured(),
      provider: defaultAiStoryProvider.name,
      model: defaultAiStoryProvider.model,
      tasks: AI_STORY_TASKS,
      tones: AI_WRITING_TONES,
    });
  });

  app.post('/api/ai/story', async (req: Request, res: Response) => {
    const verdict = aiRateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `AI storytelling rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
        code: 'AI_RATE_LIMITED',
      });
      return;
    }
    const validated = validateAiStoryRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!defaultAiStoryProvider.isConfigured()) {
      res.status(503).json({
        error: 'AI storytelling is not configured on this server yet (GEMINI_API_KEY is unset). Your manual editing continues to work normally.',
        code: 'AI_UNCONFIGURED',
      });
      return;
    }
    try {
      const result = await defaultAiStoryProvider.generate(validated.value);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI storytelling request failed.';
      res.status(502).json({ error: message, code: 'AI_UPSTREAM_ERROR' });
    }
  });

  // ---------------------------------------------------------------------------
  // Features 2, 9 & 10: Guest Cloud Hosting, Hosted Links, Revocation & Passwords
  // ---------------------------------------------------------------------------

  app.post('/api/hosted/publish', async (req: Request, res: Response) => {
    const verdict = publishRateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `Publishing rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
        code: 'PUBLISH_RATE_LIMITED',
      });
      return;
    }
    try {
      const body = req.body as {
        storageMode?: HostedStorageMode;
        ownerId?: string;
        payload?: HostedPayload;
        retentionDays?: number;
        password?: string;
        campaignId?: string;
        campaignRecipientId?: string;
        consentAccepted?: boolean;
      };
      if (!body || !body.payload || typeof body.payload !== 'object') {
        res.status(400).json({ error: 'Missing hosted experience payload.' });
        return;
      }
      const storageMode: HostedStorageMode = body.storageMode === 'registered-cloud' ? 'registered-cloud' : 'guest-cloud';
      const { record, ownerToken } = await store.createHostedLink({
        storageMode,
        ownerId: body.ownerId,
        payload: body.payload,
        retentionDays: body.retentionDays,
        password: body.password,
        campaignId: body.campaignId,
        campaignRecipientId: body.campaignRecipientId,
        consentAccepted: Boolean(body.consentAccepted),
      });
      const meta = store.toPublicMeta(record);
      countdownRealtime.broadcastHostedUpdated(record.shareId, {
        shareId: record.shareId,
        status: meta.status,
        version: meta.version,
        passwordProtected: meta.passwordProtected,
        expiresAt: meta.expiresAt,
        revokedAt: meta.revokedAt,
        updatedAt: meta.updatedAt,
        mediaCount: record.media.length,
        action: 'published',
      });
      res.status(201).json({
        shareId: record.shareId,
        ownerToken,
        meta,
      });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not publish hosted link.' });
    }
  });

  app.put(
    '/api/hosted/:shareId/media/:mediaId',
    express.raw({ type: '*/*', limit: '105mb' }),
    async (req: Request, res: Response) => {
      try {
        const shareId = String(req.params.shareId || '');
        const mediaId = String(req.params.mediaId || '');
        const ownerToken = String(req.headers['x-owner-token'] || '').trim();
        const mimeType = String(req.headers['x-media-mime'] || req.headers['content-type'] || 'application/octet-stream');
        const safeDecodeHeader = (raw: string, fallback: string) => {
          try {
            return decodeURIComponent(raw);
          } catch {
            return fallback;
          }
        };
        const name = safeDecodeHeader(String(req.headers['x-media-name'] || 'media'), 'media');
        const captionHeader = req.headers['x-media-caption'];
        const caption = typeof captionHeader === 'string' && captionHeader
          ? safeDecodeHeader(captionHeader, captionHeader)
          : undefined;
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);

        const entry = await store.uploadHostedMedia({
          shareId,
          ownerToken,
          mediaId,
          name,
          mimeType,
          caption,
          buffer,
        });
        const updatedRecord = await store.getHostedLink(shareId);
        if (updatedRecord) {
          const meta = store.toPublicMeta(updatedRecord);
          countdownRealtime.broadcastHostedUpdated(shareId, {
            shareId,
            status: meta.status,
            version: meta.version,
            passwordProtected: meta.passwordProtected,
            expiresAt: meta.expiresAt,
            revokedAt: meta.revokedAt,
            updatedAt: meta.updatedAt,
            mediaCount: updatedRecord.media.length,
            action: 'media_uploaded',
          });
        }
        res.status(201).json({ entry });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Hosted media upload failed.';
        res.status(msg.includes('Unauthorized') ? 403 : 400).json({ error: msg });
      }
    }
  );

  app.get('/api/hosted/:shareId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const shareId = String(req.params.shareId || '');
    const record = await store.getHostedLink(shareId);
    if (!record) {
      res.status(404).json({ error: 'This shared experience could not be found.', status: 'deleted' });
      return;
    }
    const effective = store.resolveEffectiveStatus(record);
    const meta = store.toPublicMeta(record);

    if (effective === 'revoked' || effective === 'deleted') {
      res.status(410).json({
        error:
          effective === 'deleted'
            ? 'This shared experience has been permanently deleted by its creator.'
            : 'This shared experience has been revoked by its creator and is no longer accessible.',
        status: effective,
        meta,
      });
      return;
    }
    if (effective === 'expired') {
      res.status(410).json({
        error: 'This temporary shared experience has expired.',
        status: 'expired',
        meta,
      });
      return;
    }

    if (record.passwordHash) {
      const token = getBearerToken(req);
      if (!token || !store.verifyHostedAccessToken(token, shareId, record.passwordVersion)) {
        res.status(401).json({
          requiresPassword: true,
          status: 'password-protected',
          meta,
          error: 'This shared experience is password-protected.',
        });
        return;
      }
    }

    res.json({
      requiresPassword: false,
      status: effective,
      meta,
      payload: record.payload,
      media: record.media,
    });
  });

  app.post('/api/hosted/:shareId/unlock', async (req: Request, res: Response) => {
    const shareId = String(req.params.shareId || '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await store.unlockHostedLink(shareId, password, getClientIp(req));
    if (!result.ok) {
      if (result.retryAfterSec) res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(result.statusCode).json({ error: result.error, retryAfterSec: result.retryAfterSec });
      return;
    }
    res.json({
      unlocked: true,
      accessToken: result.accessToken,
      expiresInSec: result.expiresInSec,
    });
  });

  app.get('/api/hosted/:shareId/media/:mediaId', async (req: Request, res: Response) => {
    const shareId = String(req.params.shareId || '');
    const mediaId = String(req.params.mediaId || '');
    const token = getBearerToken(req);
    const result = await store.readHostedMedia(shareId, mediaId, token);
    if ('error' in result) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.setHeader('Content-Type', result.entry.mimeType);
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Checksum', result.entry.checksum);
    res.send(result.buffer);
  });

  app.post('/api/hosted/:shareId/revoke', async (req: Request, res: Response) => {
    try {
      const shareId = String(req.params.shareId || '');
      const ownerToken = String(req.headers['x-owner-token'] || req.body?.ownerToken || '').trim();
      const record = await store.revokeHostedLink(shareId, ownerToken);
      const meta = store.toPublicMeta(record);
      countdownRealtime.broadcastHostedUpdated(shareId, {
        shareId,
        status: meta.status,
        version: meta.version,
        passwordProtected: meta.passwordProtected,
        expiresAt: meta.expiresAt,
        revokedAt: meta.revokedAt,
        updatedAt: meta.updatedAt,
        mediaCount: record.media.length,
        action: 'revoked',
      });
      res.json({ meta });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not revoke hosted link.';
      res.status(msg.includes('Unauthorized') ? 403 : 404).json({ error: msg });
    }
  });

  app.post('/api/hosted/:shareId/republish', async (req: Request, res: Response) => {
    try {
      const shareId = String(req.params.shareId || '');
      const ownerToken = String(req.headers['x-owner-token'] || req.body?.ownerToken || '').trim();
      const record = await store.republishHostedLink(shareId, ownerToken, req.body?.payload, req.body?.retentionDays);
      const meta = store.toPublicMeta(record);
      countdownRealtime.broadcastHostedUpdated(shareId, {
        shareId,
        status: meta.status,
        version: meta.version,
        passwordProtected: meta.passwordProtected,
        expiresAt: meta.expiresAt,
        revokedAt: meta.revokedAt,
        updatedAt: meta.updatedAt,
        mediaCount: record.media.length,
        action: 'republished',
      });
      res.json({ meta });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not republish hosted link.';
      res.status(msg.includes('Unauthorized') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/api/hosted/:shareId/password', async (req: Request, res: Response) => {
    try {
      const shareId = String(req.params.shareId || '');
      const ownerToken = String(req.headers['x-owner-token'] || req.body?.ownerToken || '').trim();
      const newPassword = req.body?.password === null ? null : String(req.body?.password || '');
      const record = await store.updateHostedLinkPassword(shareId, ownerToken, newPassword);
      const meta = store.toPublicMeta(record);
      countdownRealtime.broadcastHostedUpdated(shareId, {
        shareId,
        status: meta.status,
        version: meta.version,
        passwordProtected: meta.passwordProtected,
        expiresAt: meta.expiresAt,
        revokedAt: meta.revokedAt,
        updatedAt: meta.updatedAt,
        mediaCount: record.media.length,
        action: 'password_updated',
      });
      res.json({ meta });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not update password.';
      res.status(msg.includes('Unauthorized') ? 403 : 400).json({ error: msg });
    }
  });

  app.delete('/api/hosted/:shareId', async (req: Request, res: Response) => {
    try {
      const shareId = String(req.params.shareId || '');
      const ownerToken = String(req.headers['x-owner-token'] || '').trim();
      await store.deleteHostedLink(shareId, ownerToken);
      countdownRealtime.broadcastHostedUpdated(shareId, {
        shareId,
        status: 'deleted',
        deleted: true,
        updatedAt: new Date().toISOString(),
        action: 'deleted',
      });
      res.json({ deleted: true, shareId });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not delete hosted link.';
      res.status(msg.includes('Unauthorized') ? 403 : 404).json({ error: msg });
    }
  });

  app.post('/api/hosted/batch-status', async (req: Request, res: Response) => {
    const ids = Array.isArray(req.body?.shareIds) ? req.body.shareIds.filter((id: unknown): id is string => typeof id === 'string' && isValidSafeId(id)).slice(0, 100) : [];
    const results: Record<string, ReturnType<HostedStore['toPublicMeta']> | { status: 'deleted' }> = {};
    for (const shareId of ids) {
      const rec = await store.getHostedLink(shareId);
      results[shareId] = rec ? store.toPublicMeta(rec) : { status: 'deleted' };
    }
    res.json({ statuses: results });
  });

  // ---------------------------------------------------------------------------
  // Feature 1: Full Cloud Media & Project Synchronisation
  // ---------------------------------------------------------------------------

  app.get('/api/cloud/usage', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const usage = await store.getCloudUsage(ownerId, secret);
      res.json(usage);
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized cloud sync request.' });
    }
  });

  app.put(
    '/api/cloud/media/:mediaId',
    express.raw({ type: '*/*', limit: '105mb' }),
    async (req: Request, res: Response) => {
      try {
        const { ownerId, secret } = getCloudCredentials(req);
        const mediaId = String(req.params.mediaId || '');
        const mimeType = String(req.headers['x-media-mime'] || req.headers['content-type'] || 'application/octet-stream');
        const name = decodeURIComponent(String(req.headers['x-media-name'] || 'media'));
        const expectedChecksum = typeof req.headers['x-media-checksum'] === 'string' ? req.headers['x-media-checksum'] : undefined;
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
        const result = await store.uploadCloudMedia({ ownerId, secret, mediaId, name, mimeType, expectedChecksum, buffer });
        res.status(201).json(result);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Cloud media upload failed.';
        res.status(msg.includes('authorization') || msg.includes('credentials') ? 401 : 400).json({ error: msg });
      }
    }
  );

  app.post('/api/cloud/uploads/init', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const session = await store.initResumableUpload({
        ownerId,
        secret,
        mediaId: String(req.body?.mediaId || ''),
        name: String(req.body?.name || 'media'),
        mimeType: String(req.body?.mimeType || 'application/octet-stream'),
        expectedSize: Number(req.body?.expectedSize || 1),
        expectedChecksum: typeof req.body?.expectedChecksum === 'string' ? req.body.expectedChecksum : undefined,
      });
      res.status(201).json({ session });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not initialise resumable upload.' });
    }
  });

  app.patch(
    '/api/cloud/uploads/:uploadId',
    express.raw({ type: '*/*', limit: '20mb' }),
    async (req: Request, res: Response) => {
      try {
        const { ownerId, secret } = getCloudCredentials(req);
        const uploadId = String(req.params.uploadId || '');
        const offset = Number(req.headers['x-upload-offset'] || 0);
        const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
        const progress = await store.appendResumableChunk({ uploadId, ownerId, secret, offset, chunk });
        res.json(progress);
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : 'Chunk upload failed.' });
      }
    }
  );

  app.post('/api/cloud/uploads/:uploadId/complete', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const uploadId = String(req.params.uploadId || '');
      const result = await store.completeResumableUpload({ uploadId, ownerId, secret });
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not complete upload.' });
    }
  });

  app.get('/api/cloud/media/:mediaId', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const mediaId = String(req.params.mediaId || '');
      const found = await store.downloadCloudMedia(ownerId, secret, mediaId);
      if (!found) {
        res.status(404).json({ error: 'Cloud media file not found.' });
        return;
      }
      res.setHeader('Content-Type', found.record.mimeType);
      res.setHeader('Content-Length', String(found.buffer.length));
      res.setHeader('X-Content-Checksum', found.record.checksum);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(found.buffer);
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized media download.' });
    }
  });

  app.delete('/api/cloud/media/:mediaId', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const mediaId = String(req.params.mediaId || '');
      const deleted = await store.deleteCloudMedia(ownerId, secret, mediaId);
      res.json({ deleted, mediaId });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized media delete.' });
    }
  });

  app.get('/api/cloud/projects', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const projects = await store.listCloudProjects(ownerId, secret);
      const conflicts = await store.listCloudConflicts(ownerId, secret);
      res.json({ projects, conflicts });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Unauthorized project sync.' });
    }
  });

  app.put('/api/cloud/projects/:projectId', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const projectId = String(req.params.projectId || '');
      const baseVersion = Number(req.body?.baseVersion || 0);
      const data = req.body?.data && typeof req.body.data === 'object' ? (req.body.data as Record<string, unknown>) : {};
      const forceOverwrite = Boolean(req.body?.forceOverwrite);
      const result = await store.syncCloudProject({ ownerId, secret, projectId, baseVersion, data, forceOverwrite });
      if (result.status === 'conflict') {
        res.status(409).json(result);
        return;
      }
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Project sync failed.' });
    }
  });

  app.delete('/api/cloud/conflicts/:conflictId', async (req: Request, res: Response) => {
    try {
      const { ownerId, secret } = getCloudCredentials(req);
      const conflictId = String(req.params.conflictId || '');
      await store.resolveCloudConflict(ownerId, secret, conflictId);
      res.json({ resolved: true, conflictId });
    } catch (error) {
      res.status(401).json({ error: error instanceof Error ? error.message : 'Could not resolve conflict.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Sound Studio: Official Music Discovery Gateway & Export Rights Validation
  // ---------------------------------------------------------------------------

  const enforceMusicRateLimit = (req: Request, res: Response): boolean => {
    const verdict = musicService.rateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `Music discovery rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
      });
      return false;
    }
    return true;
  };

  app.get('/api/music/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(musicService.getStatus());
  });

  app.get('/api/music/charts', async (req: Request, res: Response) => {
    if (!enforceMusicRateLimit(req, res)) return;
    try {
      const region = typeof req.query.region === 'string' ? req.query.region : 'NG';
      const provider = typeof req.query.provider === 'string' ? req.query.provider : 'all';
      const limit = Number(req.query.limit || 15);
      const result = await musicService.getCharts({ region, provider, limit });
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Music charts could not be loaded right now.' });
    }
  });

  app.get('/api/music/search', async (req: Request, res: Response) => {
    if (!enforceMusicRateLimit(req, res)) return;
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const region = typeof req.query.region === 'string' ? req.query.region : 'NG';
      const limit = Number(req.query.limit || 12);
      const result = await musicService.searchYouTube({ query, region, limit });
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Music search could not be completed right now.' });
    }
  });

  app.get('/api/music/video/:videoId', async (req: Request, res: Response) => {
    if (!enforceMusicRateLimit(req, res)) return;
    const videoId = String(req.params.videoId || '').trim();
    if (!isValidYouTubeVideoId(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID format.' });
      return;
    }
    try {
      const result = await musicService.getYouTubeVideo(videoId);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Could not look up YouTube video metadata.' });
    }
  });

  app.post('/api/music/validate-export', (req: Request, res: Response) => {
    const verdict = validateServerAudioExportRequest(req.body);
    res.status(verdict.allowed ? 200 : 403).json(verdict);
  });

  // ---------------------------------------------------------------------------
  // Universal Audio Search, Rights Validation & Authorised Acquisition
  // (Openverse Primary, Wikimedia Commons Secondary, Freesound Optional/Disabled,
  //  YouTube Discovery-Only. Zero SaveFrom automation. Strict host allowlist.)
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Sound Studio v5 Unified Audio Discovery Routes
  // (/api/audio/providers, /api/audio/search, /api/audio/providers/:id/status,
  //  /api/audio/openverse/:id, /api/audio/wikimedia/:id)
  // ---------------------------------------------------------------------------
  registerAudioDiscoveryRoutes(app, {
    ...options?.audioDiscovery,
    getClientIp,
  });

  // Living Countdown Platform Routes (/api/countdowns/*)
  registerCountdownRoutes(app, {
    store: countdownStore,
    getClientIp,
    realtimeHub: countdownRealtime,
    pushService: webPushService,
    scheduler: countdownScheduler,
  });

  // Universal Share Link, Opaque Attribution & Admin Analytics Routes (/api/shares/*)
  registerShareRoutes(app, {
    shareStore,
    countdownStore,
    rateLimiter: shareRateLimiter,
    getClientIp,
  });

  app.get('/api/audio/universal/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      providers: universalAudio.getProviderStatuses(),
    });
  });

  app.get('/api/audio/providers/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const report = universalAudio.getProviderHealthReport();
    const appleStatus = musicService.getStatus().providers.find(p => p.id === 'apple-rss-charts');
    const providers = [
      ...report.providers,
      ...(appleStatus
        ? [
            {
              id: 'apple-rss-charts',
              name: appleStatus.name,
              enabled: true,
              available: appleStatus.available,
              availabilityState: appleStatus.availabilityState,
              requiresApiKey: false,
              commercialPermitted: false,
              downloadSupported: false,
              statusNote: appleStatus.available
                ? 'Regional chart discovery feed reachable (preview/discovery only).'
                : appleStatus.note || 'Regional chart feed temporarily unavailable.',
            },
          ]
        : []),
      {
        id: 'local-catalogue',
        name: 'A Year of Us Verified Originals',
        enabled: true,
        available: true,
        availabilityState: 'available' as const,
        requiresApiKey: false,
        commercialPermitted: true,
        downloadSupported: true,
        statusNote: 'In-app verified original instrumentals and sound effects always available offline.',
      },
    ];
    res.json({
      checkedAt: report.checkedAt,
      overall: report.overall,
      noKeyDiscoveryAvailable: report.noKeyDiscoveryAvailable,
      youtubeConfigured: musicService.youtubeProvider.isConfigured(),
      youtubeAvailabilityState: musicService.youtubeProvider.getAvailabilityState(),
      providers,
    });
  });

  app.get('/api/audio/universal/search', async (req: Request, res: Response) => {
    const verdict = universalAudio.searchRateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `Universal audio search rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
      });
      return;
    }

    try {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const providers =
        typeof req.query.providers === 'string' && req.query.providers.trim()
          ? req.query.providers.split(',').map(p => p.trim()).filter(Boolean)
          : undefined;
      const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
      const validCats: UniversalSearchCategory[] = [
        'all',
        'music',
        'instrumentals',
        'sound-effects',
        'ambient',
        'voice-narration',
        'user-audio',
        'public-domain',
        'creative-commons',
      ];
      const category: UniversalSearchCategory = validCats.includes(rawCat as UniversalSearchCategory)
        ? (rawCat as UniversalSearchCategory)
        : 'all';
      const licence = typeof req.query.licence === 'string' ? req.query.licence : 'all';
      const creator = typeof req.query.creator === 'string' ? req.query.creator : '';
      const region = typeof req.query.region === 'string' ? req.query.region : 'NG';
      const limit = Math.max(1, Math.min(15, Number(req.query.limit || 10)));
      const rawPage = Number(req.query.page || 1);
      const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(20, Math.floor(rawPage))) : 1;

      const result = await universalAudio.searchUniversal({
        query,
        providers,
        category,
        licence,
        creator,
        region,
        limit,
        page,
      });
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Universal audio search could not be completed right now.' });
    }
  });

  app.get('/api/audio/universal/metadata', async (req: Request, res: Response) => {
    const verdict = universalAudio.searchRateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({ error: `Rate limit reached. Retry in ${verdict.retryAfterSec} seconds.` });
      return;
    }

    const provider = String(req.query.provider || '').trim().toLowerCase();
    const id = String(req.query.id || '').trim();
    if ((provider !== 'openverse' && provider !== 'wikimedia' && provider !== 'freesound') || !id) {
      res.status(400).json({ error: 'Valid provider (openverse, wikimedia, or freesound) and item ID are required.' });
      return;
    }

    try {
      const item = await universalAudio.fetchAuthoritativeMetadata(provider, id);
      if (!item) {
        res.status(404).json({ error: 'Audio metadata could not be retrieved from the selected provider.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.json({ item });
    } catch {
      res.status(502).json({ error: 'Could not retrieve provider metadata right now.' });
    }
  });

  app.post('/api/audio/universal/acquire', async (req: Request, res: Response) => {
    const verdict = universalAudio.acquireRateLimiter.check(getClientIp(req));
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      res.status(429).json({
        error: `Audio acquisition rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const provider = String(body.provider || '').trim().toLowerCase();
    const providerItemId = String(body.providerItemId || '').trim();

    if ((provider !== 'openverse' && provider !== 'wikimedia' && provider !== 'freesound') || !providerItemId) {
      res.status(400).json({
        error: 'Authorised acquisition requires a valid provider (openverse, wikimedia, or freesound) and item ID. Arbitrary URLs are never accepted.',
        code: 'INVALID_PROVIDER_REQUEST',
      });
      return;
    }

    const intendedRaw = String(body.intendedUse || 'personal-wrapped');
    const intendedUse: AcquisitionConfirmationPayload['intendedUse'] =
      intendedRaw === 'commercial-project' || intendedRaw === 'reference-only'
        ? intendedRaw
        : 'personal-wrapped';

    try {
      const targetRaw = String(body.targetFormat || 'mp3').toLowerCase();
      const targetFormat: ExtractAudioFormat =
        targetRaw === 'wav' || targetRaw === 'm4a' ? targetRaw : 'mp3';
      const rawTrim = Number(body.trimDurationSec || 0);
      const trimDurationSec = Number.isFinite(rawTrim) && rawTrim > 0 ? Math.min(1200, rawTrim) : undefined;

      const acquired = await universalAudio.acquireAudio({
        provider,
        providerItemId,
        intendedUse,
        commercialIntent: Boolean(body.commercialIntent),
        confirmedByUser: Boolean(body.confirmedByUser),
        confirmedSourceVerified: Boolean(body.confirmedSourceVerified),
        confirmedCompositionAndRecording: Boolean(body.confirmedCompositionAndRecording),
        confirmedAttributionPreserved: Boolean(body.confirmedAttributionPreserved),
        confirmedShareAlikeReviewed: Boolean(body.confirmedShareAlikeReviewed),
        confirmedNonCommercialOnly: Boolean(body.confirmedNonCommercialOnly),
        confirmedWrittenNdPermission: Boolean(body.confirmedWrittenNdPermission),
        transformForWrap: body.transformForWrap !== false,
        targetFormat,
        normalizeLoudness: body.normalizeLoudness !== false,
        trimDurationSec,
      });

      res.setHeader('Content-Type', acquired.mimeType);
      res.setHeader('Content-Length', String(acquired.buffer.length));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Audio-Filename', encodeURIComponent(acquired.fileName));
      res.setHeader('X-Audio-Sha256', acquired.sha256);
      res.setHeader('X-Audio-Licence-Code', acquired.licenceCode);
      res.setHeader('X-Audio-Provider', acquired.candidate.provider);
      res.setHeader('X-Audio-Provider-Label', encodeURIComponent(acquired.candidate.providerLabel));
      res.setHeader('X-Audio-Title', encodeURIComponent(acquired.candidate.title));
      res.setHeader('X-Audio-Creator', encodeURIComponent(acquired.candidate.creator));
      res.setHeader('X-Audio-Source-Url', encodeURIComponent(acquired.candidate.sourcePageUrl));
      res.setHeader('X-Audio-Licence-Url', encodeURIComponent(acquired.candidate.licenceUrl || ''));
      res.setHeader('X-Audio-Attribution', encodeURIComponent(acquired.candidate.attributionText || ''));
      res.setHeader('X-Audio-Transformed', acquired.transformed ? 'true' : 'false');
      res.setHeader('X-Audio-Original-Format', acquired.originalFormat);
      res.setHeader('X-Audio-Output-Format', acquired.outputFormat);
      res.setHeader('X-Audio-Duration', String(acquired.durationSec || 0));
      if (acquired.sampleRate) res.setHeader('X-Audio-Sample-Rate', String(acquired.sampleRate));
      if (acquired.channels) res.setHeader('X-Audio-Channels', String(acquired.channels));
      res.setHeader('X-Audio-Normalized', acquired.normalized ? 'true' : 'false');
      res.setHeader('X-Audio-Trimmed', acquired.trimmed ? 'true' : 'false');
      if (acquired.transformNote) {
        res.setHeader('X-Audio-Transform-Note', encodeURIComponent(acquired.transformNote));
      }
      res.send(acquired.buffer);
    } catch (error) {
      const e = error as { statusCode?: number; code?: string; sourcePageUrl?: string };
      const status = typeof e?.statusCode === 'number' ? e.statusCode : 422;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Authorised audio acquisition could not be completed.',
        code: e?.code || 'ACQUISITION_FAILED',
        sourcePageUrl: e?.sourcePageUrl,
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Free-First Local Video Audio Extraction (Open-Source FFmpeg; User Files Only)
  // ---------------------------------------------------------------------------

  app.get('/api/audio/extract/status', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await ffmpegExtractor.getStatus());
  });

  app.post(
    '/api/audio/extract-from-video',
    express.raw({ type: '*/*', limit: '62mb' }),
    async (req: Request, res: Response) => {
      const verdict = ffmpegExtractor.rateLimiter.check(getClientIp(req));
      res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
      if (!verdict.allowed) {
        res.setHeader('Retry-After', String(verdict.retryAfterSec));
        res.status(429).json({
          error: `Audio extraction rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
        });
        return;
      }

      const rightsConfirmed = String(req.headers['x-rights-confirmed'] || '').toLowerCase() === 'true';
      const rawName = String(req.headers['x-video-name'] || 'local-video.mp4');
      let fileName = 'local-video.mp4';
      try {
        fileName = decodeURIComponent(rawName);
      } catch {
        fileName = rawName;
      }
      const mimeType = String(req.headers['x-video-mime'] || req.headers['content-type'] || 'video/mp4');
      const fmtRaw = String(req.headers['x-output-format'] || 'mp3').toLowerCase();
      const outputFormat: ExtractAudioFormat = fmtRaw === 'wav' || fmtRaw === 'm4a' ? fmtRaw : 'mp3';
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);

      try {
        const extracted = await ffmpegExtractor.extractAudioFromVideo({
          buffer,
          fileName,
          mimeType,
          outputFormat,
          rightsConfirmed,
        });
        res.setHeader('Content-Type', extracted.mimeType);
        res.setHeader('Content-Length', String(extracted.buffer.length));
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Extracted-Duration', String(extracted.durationSec));
        res.setHeader('X-Extracted-Sample-Rate', String(extracted.sampleRate));
        res.setHeader('X-Extracted-Channels', String(extracted.channels));
        res.setHeader('X-Extracted-Filename', encodeURIComponent(extracted.outputFileName));
        res.send(extracted.buffer);
      } catch (error) {
        const statusCode = (error as { statusCode?: number })?.statusCode || 422;
        const code = (error as { code?: string })?.code || 'EXTRACTION_FAILED';
        res.status(statusCode).json({
          error: error instanceof Error ? error.message : 'Could not extract audio from video.',
          code,
        });
      }
    }
  );

  // Automatic conversion & loudness normalization for user-selected local audio files (no URLs accepted)
  app.post(
    '/api/audio/transform-for-wrap',
    express.raw({ type: '*/*', limit: '31mb' }),
    async (req: Request, res: Response) => {
      const verdict = ffmpegExtractor.rateLimiter.check(getClientIp(req));
      res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
      if (!verdict.allowed) {
        res.setHeader('Retry-After', String(verdict.retryAfterSec));
        res.status(429).json({
          error: `Audio transform rate limit reached. Please retry in ${verdict.retryAfterSec} seconds.`,
        });
        return;
      }

      const rawName = String(req.headers['x-audio-name'] || 'local-audio.mp3');
      let fileName = 'local-audio.mp3';
      try {
        fileName = decodeURIComponent(rawName);
      } catch {
        fileName = rawName;
      }
      const fmtRaw = String(req.headers['x-output-format'] || 'mp3').toLowerCase();
      const targetFormat: ExtractAudioFormat = fmtRaw === 'wav' || fmtRaw === 'm4a' ? fmtRaw : 'mp3';
      const normalizeLoudness = String(req.headers['x-normalize-loudness'] ?? 'true').toLowerCase() !== 'false';
      const rawTrim = Number(req.headers['x-trim-duration-sec'] || 0);
      const trimDurationSec = Number.isFinite(rawTrim) && rawTrim > 0 ? Math.min(1200, rawTrim) : undefined;
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);

      try {
        const result = await ffmpegExtractor.transformAudioForWrap({
          buffer,
          fileName,
          mimeType: String(req.headers['x-audio-mime'] || req.headers['content-type'] || ''),
          targetFormat,
          normalizeLoudness,
          trimDurationSec,
        });
        res.setHeader('Content-Type', result.mimeType);
        res.setHeader('Content-Length', String(result.buffer.length));
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Audio-Filename', encodeURIComponent(result.outputFileName));
        res.setHeader('X-Audio-Duration', String(result.durationSec));
        res.setHeader('X-Audio-Sample-Rate', String(result.sampleRate));
        res.setHeader('X-Audio-Channels', String(result.channels));
        res.setHeader('X-Audio-Original-Format', result.originalFormat);
        res.setHeader('X-Audio-Output-Format', result.fileExtension.toUpperCase());
        res.setHeader('X-Audio-Normalized', result.normalized ? 'true' : 'false');
        res.setHeader('X-Audio-Trimmed', result.trimmed ? 'true' : 'false');
        res.send(result.buffer);
      } catch (error) {
        const statusCode = (error as { statusCode?: number })?.statusCode || 422;
        const code = (error as { code?: string })?.code || 'TRANSFORM_FAILED';
        res.status(statusCode).json({
          error: error instanceof Error ? error.message : 'Could not transform audio file for Wrapped.',
          code,
        });
      }
    }
  );

  // Structured JSON error handler for malformed JSON bodies, oversized payloads, and unexpected API failures
  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const statusCandidate = (err as { status?: number; statusCode?: number })?.status
      ?? (err as { status?: number; statusCode?: number })?.statusCode;
    const typeCandidate = (err as { type?: string })?.type;
    if (req.path.startsWith('/api/')) {
      if (typeCandidate === 'entity.parse.failed' || (err instanceof SyntaxError && statusCandidate === 400)) {
        res.status(400).json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' });
        return;
      }
      if (typeCandidate === 'entity.too.large' || statusCandidate === 413) {
        res.status(413).json({ error: 'Request payload is too large.', code: 'PAYLOAD_TOO_LARGE' });
        return;
      }
      const status = typeof statusCandidate === 'number' && statusCandidate >= 400 && statusCandidate < 600
        ? statusCandidate
        : 500;
      res.status(status).json({
        error: status === 500 ? 'Internal server error.' : (err instanceof Error ? err.message : 'Request failed.'),
        code: status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      });
      return;
    }
    next(err);
  });

  return app;
}

async function startServer() {
  const store = new HostedStore();
  await store.init();
  void store.sweepExpiredGuestLinks().catch(() => {});
  const sweepTimer = setInterval(() => {
    void store.sweepExpiredGuestLinks().catch(() => {});
  }, 60 * 60 * 1000);
  sweepTimer.unref();

  const app = createApiApp(store);

  // Return structured JSON 404 for unmatched /api/* endpoints rather than SPA HTML fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'API_NOT_FOUND' });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    const cachedHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
    const countdownStore = app.locals.countdownStore as CountdownStore;
    app.use(express.static(distDir, { index: false }));
    app.use(async (req, res) => {
      const html = cachedHtml || fs.readFileSync(indexPath, 'utf8');
      const slugMatch = req.path.match(/^\/(?:e|c|countdown|stage|celebration|events)\/([^/?#]+)\/?$/i);
      const querySlug = typeof req.query.countdown === 'string' ? req.query.countdown.trim() : '';
      const rawSlug = slugMatch ? decodeURIComponent(slugMatch[1]).trim() : querySlug;
      if (rawSlug && /^[a-zA-Z0-9_-]{2,128}$/.test(rawSlug)) {
        await countdownStore.init();
        const ev = countdownStore.resolveEventRecord(rawSlug);
        const isPublic = ev && ev.privacy === 'public' && ev.lifecycleStatus === 'published';
        const esc = (v: string) =>
          v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const title = isPublic
          ? `${ev.title} · A Year of Us`
          : 'Private Celebration Invitation · A Year of Us';
        const desc = isPublic
          ? (ev.subtitle || ev.description || 'Moments We Count Together.').slice(0, 200)
          : 'You have been invited to count down to a shared celebration on A Year of Us.';
        const origin = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '') || 'https://ayearofus.app';
        const canonical = `${origin}/#countdown=${encodeURIComponent(isPublic ? ev.slug || ev.id : rawSlug)}`;
        const metaBlock = [
          `<title>${esc(title)}</title>`,
          `<meta property="og:title" content="${esc(title)}" />`,
          `<meta property="og:description" content="${esc(desc)}" />`,
          `<meta property="og:url" content="${esc(canonical)}" />`,
          `<meta name="twitter:title" content="${esc(title)}" />`,
          `<meta name="twitter:description" content="${esc(desc)}" />`,
          `<link rel="canonical" href="${esc(canonical)}" />`,
        ].join('\n    ');
        const patched = html
          .replace(/<title>[\s\S]*?<\/title>/i, '')
          .replace(/<meta\s+property="og:(?:title|description|url)"[^>]*\/?>/gi, '')
          .replace(/<meta\s+name="twitter:(?:title|description)"[^>]*\/?>/gi, '')
          .replace('</head>', `    ${metaBlock}\n  </head>`);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(patched);
        return;
      }
      res.sendFile(indexPath);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`A Year of Us v3.4.0 server listening on http://localhost:${PORT}`);
  });
  const countdownHub = attachCountdownWebSocketServer(server, app);
  const countdownScheduler = app.locals?.countdownScheduler as CountdownSchedulerService | undefined;
  countdownScheduler?.start(15_000);

  const shutdown = (signal: string) => {
    clearInterval(sweepTimer);
    countdownScheduler?.stop();
    countdownHub?.close();
    console.log(`Received ${signal}; shutting down gracefully...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

// Only auto-start when run directly (not when imported by unit tests)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  startServer().catch(error => {
    console.error('Failed to start A Year of Us server:', error);
    process.exit(1);
  });
}
