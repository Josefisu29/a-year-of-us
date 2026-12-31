import crypto from 'node:crypto';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import type { PublishedAnimationConfig } from '../src/celebration-animations/core/types.ts';
import type { CountdownEvent, CountdownWish } from '../src/types/countdown.ts';
import { type CountdownStore, isValidSafeCountdownId } from './countdownStore.ts';

export type CountdownRealtimeScope = 'catalog' | 'event' | 'mine' | 'animations' | 'admin' | 'hosted';

export interface SocketClientSession {
  socketId: string;
  participantId: string;
  viewerId: string;
  ownerMap: Record<string, string>;
  inviteTokens: Record<string, string>;
  passcodeTokens: Record<string, string>;
  adminToken: string;
  subscribedCatalog: boolean;
  subscribedAnimations: boolean;
  subscribedAdmin: boolean;
  subscribedMineId: string | null;
  subscribedEvents: Map<string, string | undefined>; // canonicalEventId -> optional selected groupId
  subscribedHostedIds: Set<string>;
  alive: boolean;
}

export interface HostedRealtimeUpdate {
  shareId: string;
  status: string;
  version?: number;
  passwordProtected?: boolean;
  expiresAt?: string;
  revokedAt?: string;
  updatedAt?: string;
  mediaCount?: number;
  deleted?: boolean;
  action: 'published' | 'media_uploaded' | 'revoked' | 'republished' | 'password_updated' | 'deleted';
}

const SAFE_HOSTED_SHARE_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

export interface RealtimeOutboundMessage {
  type: string;
  serverNowMs?: number;
  [key: string]: unknown;
}

function sanitizeTokenMap(raw: unknown, maxEntries = 100): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, maxEntries)) {
    if (isValidSafeCountdownId(k) && typeof v === 'string' && v.trim() && v.length <= 256) {
      out[k] = v.trim();
    }
  }
  return out;
}

function isPublicPublished(event: CountdownEvent): boolean {
  return event.privacy === 'public' && event.lifecycleStatus === 'published';
}

export class CountdownRealtimeHub {
  private readonly store: CountdownStore;
  private wss: WebSocketServer | null = null;
  private readonly sessions = new Map<WebSocket, SocketClientSession>();
  // Active WebSocket presence refcounts: `${eventId}::${viewerId}` -> number of open subscribed sockets
  private readonly viewerRefCounts = new Map<string, number>();
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(store: CountdownStore) {
    this.store = store;
  }

  attachToServer(server: HttpServer): WebSocketServer {
    if (this.wss) return this.wss;
    const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
    this.wss = wss;

    wss.on('connection', (ws: WebSocket) => {
      this.handleConnection(ws);
    });

    server.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
      let pathname = '';
      try {
        pathname = new URL(req.url || '/', 'http://localhost').pathname;
      } catch {
        pathname = '';
      }
      if (pathname !== '/ws/countdowns') {
        return;
      }
      wss.handleUpgrade(req, socket, head, client => {
        wss.emit('connection', client, req);
      });
    });

    if (!this.sweepTimer) {
      this.sweepTimer = setInterval(() => {
        this.runHeartbeatSweep();
      }, 15_000);
      this.sweepTimer.unref();
    }

    return wss;
  }

  close(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    if (this.wss) {
      for (const ws of this.sessions.keys()) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      this.wss.close();
      this.wss = null;
    }
    this.sessions.clear();
    this.viewerRefCounts.clear();
  }

  private createSession(): SocketClientSession {
    const socketId = `ws_${crypto.randomBytes(6).toString('hex')}`;
    return {
      socketId,
      participantId: '',
      viewerId: socketId,
      ownerMap: {},
      inviteTokens: {},
      passcodeTokens: {},
      adminToken: '',
      subscribedCatalog: false,
      subscribedAnimations: false,
      subscribedAdmin: false,
      subscribedMineId: null,
      subscribedEvents: new Map(),
      subscribedHostedIds: new Set(),
      alive: true,
    };
  }

  private send(ws: WebSocket, payload: RealtimeOutboundMessage): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(
        JSON.stringify({
          ...payload,
          serverNowMs: payload.serverNowMs ?? Date.now(),
        })
      );
    } catch {
      // ignore closed socket error
    }
  }

  private handleConnection(ws: WebSocket): void {
    const session = this.createSession();
    this.sessions.set(ws, session);
    this.send(ws, { type: 'clock:sync', serverNowMs: Date.now() });

    ws.on('pong', () => {
      session.alive = true;
    });

    ws.on('message', raw => {
      void this.handleClientMessage(ws, session, raw);
    });

    ws.on('close', () => {
      this.cleanupSocket(ws, session);
    });

    ws.on('error', () => {
      this.cleanupSocket(ws, session);
    });
  }

  private cleanupSocket(ws: WebSocket, session: SocketClientSession): void {
    if (!this.sessions.has(ws)) return;
    this.sessions.delete(ws);
    for (const eventId of session.subscribedEvents.keys()) {
      this.releaseEventPresence(eventId, session.viewerId);
    }
    session.subscribedEvents.clear();
    session.subscribedHostedIds.clear();
  }

  private acquireEventPresence(eventId: string, viewerId: string): number {
    const key = `${eventId}::${viewerId}`;
    const prev = this.viewerRefCounts.get(key) || 0;
    this.viewerRefCounts.set(key, prev + 1);
    const liveViewers = this.store.recordHeartbeat(eventId, viewerId);
    if (prev === 0) {
      this.broadcastPresence(eventId, liveViewers);
    }
    return liveViewers;
  }

  private releaseEventPresence(eventId: string, viewerId: string): void {
    const key = `${eventId}::${viewerId}`;
    const prev = this.viewerRefCounts.get(key) || 0;
    if (prev <= 1) {
      this.viewerRefCounts.delete(key);
      const removed = this.store.removeLiveViewer(eventId, viewerId);
      if (removed && removed.removed) {
        this.broadcastPresence(eventId, removed.liveViewers);
      }
    } else {
      this.viewerRefCounts.set(key, prev - 1);
    }
  }

  private buildAccessContext(session: SocketClientSession, eventId: string) {
    const admin = session.adminToken ? this.store.verifyAdminBearerToken(session.adminToken) : null;
    return {
      participantId: session.participantId || undefined,
      ownerSecret: session.ownerMap[eventId],
      inviteToken: session.inviteTokens[eventId],
      passcodeToken: session.passcodeTokens[eventId],
      isAdmin: Boolean(admin),
    };
  }

  private async handleClientMessage(
    ws: WebSocket,
    session: SocketClientSession,
    raw: unknown
  ): Promise<void> {
    let msg: Record<string, unknown> | null = null;
    try {
      const str = typeof raw === 'string' ? raw : Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
      const parsed = JSON.parse(str) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        msg = parsed as Record<string, unknown>;
      }
    } catch {
      this.send(ws, { type: 'error', code: 'INVALID_MESSAGE', message: 'Invalid WebSocket message JSON.' });
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    await this.store.init();

    if (msg.type === 'clock:sync') {
      const clientSentMs = typeof msg.clientSentMs === 'number' ? msg.clientSentMs : Date.now();
      this.send(ws, {
        type: 'clock:pong',
        clientSentMs,
        serverNowMs: Date.now(),
      });
      return;
    }

    if (msg.type === 'hello') {
      const nextParticipant =
        typeof msg.participantId === 'string' && isValidSafeCountdownId(msg.participantId.trim())
          ? msg.participantId.trim()
          : '';
      const nextViewerId = nextParticipant || session.socketId;
      if (nextViewerId !== session.viewerId && session.subscribedEvents.size > 0) {
        const prevViewer = session.viewerId;
        for (const eventId of session.subscribedEvents.keys()) {
          this.releaseEventPresence(eventId, prevViewer);
        }
        session.viewerId = nextViewerId;
        for (const eventId of session.subscribedEvents.keys()) {
          this.acquireEventPresence(eventId, nextViewerId);
        }
      } else {
        session.viewerId = nextViewerId;
      }
      session.participantId = nextParticipant;
      if (msg.ownerMap !== undefined) {
        session.ownerMap = sanitizeTokenMap(msg.ownerMap);
      }
      if (msg.inviteTokens !== undefined) {
        session.inviteTokens = { ...session.inviteTokens, ...sanitizeTokenMap(msg.inviteTokens) };
      }
      if (msg.passcodeTokens !== undefined) {
        session.passcodeTokens = { ...session.passcodeTokens, ...sanitizeTokenMap(msg.passcodeTokens) };
      }
      if (typeof msg.adminToken === 'string') {
        session.adminToken = msg.adminToken.trim();
      }
      const admin = session.adminToken ? this.store.verifyAdminBearerToken(session.adminToken) : null;
      if (session.subscribedAdmin && !admin) {
        session.subscribedAdmin = false;
      }
      if (session.subscribedMineId && session.participantId) {
        session.subscribedMineId = session.participantId;
      }
      this.send(ws, {
        type: 'hello:ack',
        participantId: session.participantId,
        authenticatedAdmin: Boolean(admin),
      });
      return;
    }

    if (msg.type === 'presence:ping') {
      const rawId = typeof msg.eventId === 'string' ? msg.eventId.trim() : '';
      const resolved = this.store.resolveEventRecord(rawId);
      if (resolved && session.subscribedEvents.has(resolved.id)) {
        this.store.recordHeartbeat(resolved.id, session.viewerId);
      }
      return;
    }

    if (msg.type === 'unsubscribe') {
      const scope = String(msg.scope || '');
      if (scope === 'catalog') session.subscribedCatalog = false;
      else if (scope === 'animations') session.subscribedAnimations = false;
      else if (scope === 'admin') session.subscribedAdmin = false;
      else if (scope === 'mine') session.subscribedMineId = null;
      else if (scope === 'event') {
        const rawId = typeof msg.eventId === 'string' ? msg.eventId.trim() : '';
        const canonicalId = this.store.resolveEventRecord(rawId)?.id || rawId;
        if (session.subscribedEvents.has(canonicalId)) {
          session.subscribedEvents.delete(canonicalId);
          this.releaseEventPresence(canonicalId, session.viewerId);
        }
      } else if (scope === 'hosted') {
        const rawShareId = typeof msg.shareId === 'string' ? msg.shareId.trim() : '';
        if (rawShareId) {
          session.subscribedHostedIds.delete(rawShareId);
        } else {
          session.subscribedHostedIds.clear();
        }
      }
      return;
    }

    if (msg.type === 'subscribe') {
      const scope = String(msg.scope || '') as CountdownRealtimeScope;
      if (scope === 'catalog') {
        session.subscribedCatalog = true;
        this.send(ws, { type: 'subscribed', scope: 'catalog' });
        return;
      }
      if (scope === 'animations') {
        session.subscribedAnimations = true;
        this.send(ws, { type: 'subscribed', scope: 'animations' });
        return;
      }
      if (scope === 'mine') {
        if (!session.participantId) {
          this.send(ws, {
            type: 'error',
            scope: 'mine',
            code: 'PARTICIPANT_REQUIRED',
            message: 'Send participantId in hello before subscribing to personal countdowns.',
          });
          return;
        }
        session.subscribedMineId = session.participantId;
        this.send(ws, { type: 'subscribed', scope: 'mine' });
        return;
      }
      if (scope === 'admin') {
        const admin = session.adminToken ? this.store.verifyAdminBearerToken(session.adminToken) : null;
        if (!admin) {
          this.send(ws, {
            type: 'error',
            scope: 'admin',
            code: 'FORBIDDEN',
            message: 'Administrator authentication is required for admin realtime feed.',
          });
          return;
        }
        session.subscribedAdmin = true;
        this.send(ws, { type: 'subscribed', scope: 'admin' });
        return;
      }
      if (scope === 'event') {
        const rawId = typeof msg.eventId === 'string' ? msg.eventId.trim() : '';
        const target = this.store.resolveEventRecord(rawId);
        if (!target) {
          this.send(ws, {
            type: 'error',
            scope: 'event',
            eventId: rawId,
            code: 'NOT_FOUND',
            message: 'Countdown not found.',
          });
          return;
        }
        if (typeof msg.inviteToken === 'string' && msg.inviteToken.trim()) {
          session.inviteTokens[target.id] = msg.inviteToken.trim();
        }
        if (typeof msg.passcodeToken === 'string' && msg.passcodeToken.trim()) {
          session.passcodeTokens[target.id] = msg.passcodeToken.trim();
        }
        if (typeof msg.ownerSecret === 'string' && msg.ownerSecret.trim()) {
          session.ownerMap[target.id] = msg.ownerSecret.trim();
        }
        const ctx = this.buildAccessContext(session, target.id);
        if (!this.store.canAccessEvent(target, ctx)) {
          const hasPasscode = this.store.isPasscodeProtected(target.id);
          this.send(ws, {
            type: 'error',
            scope: 'event',
            eventId: target.id,
            passcodeProtected: hasPasscode,
            code: hasPasscode ? 'PASSCODE_REQUIRED' : 'FORBIDDEN',
            message: hasPasscode
              ? 'This private countdown is passcode-protected.'
              : 'This countdown is private. Ask the host for an invitation link.',
          });
          return;
        }
        const groupId =
          typeof msg.groupId === 'string' && msg.groupId.trim() ? msg.groupId.trim() : undefined;
        const alreadySubscribed = session.subscribedEvents.has(target.id);
        session.subscribedEvents.set(target.id, groupId);
        const liveViewers = alreadySubscribed
          ? this.store.recordHeartbeat(target.id, session.viewerId)
          : this.acquireEventPresence(target.id, session.viewerId);
        this.send(ws, {
          type: 'subscribed',
          scope: 'event',
          eventId: target.id,
          liveViewers,
        });
        return;
      }
      if (scope === 'hosted') {
        const shareId = typeof msg.shareId === 'string' ? msg.shareId.trim() : '';
        if (!SAFE_HOSTED_SHARE_ID_RE.test(shareId)) {
          this.send(ws, {
            type: 'error',
            scope: 'hosted',
            code: 'INVALID_SHARE_ID',
            message: 'A valid hosted shareId is required.',
          });
          return;
        }
        if (session.subscribedHostedIds.size >= 150 && !session.subscribedHostedIds.has(shareId)) {
          this.send(ws, {
            type: 'error',
            scope: 'hosted',
            code: 'SUBSCRIPTION_LIMIT',
            message: 'Too many hosted link subscriptions on this connection.',
          });
          return;
        }
        session.subscribedHostedIds.add(shareId);
        this.send(ws, {
          type: 'subscribed',
          scope: 'hosted',
          shareId,
        });
      }
    }
  }

  private runHeartbeatSweep(): void {
    const expiredPresence = this.store.sweepExpiredLivePresence();
    for (const item of expiredPresence) {
      this.broadcastPresence(item.eventId, item.liveViewers);
    }
    for (const [ws, session] of this.sessions.entries()) {
      if (!session.alive) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        this.cleanupSocket(ws, session);
        continue;
      }
      session.alive = false;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.ping();
        } catch {
          // ignore
        }
      }
    }
  }

  broadcastPresenceUpdate(eventId: string, liveViewers: number): void {
    this.broadcastPresence(eventId, liveViewers);
  }

  private broadcastPresence(eventId: string, liveViewers: number): void {
    const event = this.store.resolveEventRecord(eventId);
    const isPub = event ? isPublicPublished(event) : false;
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const inEvent = session.subscribedEvents.has(eventId);
      const inCatalog = session.subscribedCatalog && isPub;
      const inAdmin = session.subscribedAdmin && Boolean(this.store.verifyAdminBearerToken(session.adminToken));
      if (inEvent || inCatalog || inAdmin) {
        this.send(ws, {
          type: 'event:presence',
          eventId,
          liveViewers,
          serverNowMs,
        });
      }
    }
  }

  broadcastEventCreated(event: CountdownEvent): void {
    const isPub = isPublicPublished(event);
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));
      const isMine = Boolean(session.subscribedMineId && event.ownerId === session.subscribedMineId);
      if (isPub && session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
      }
      if (isMine) {
        this.send(ws, { type: 'event:updated', eventId: event.id, event, serverNowMs });
      }
      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastEventUpdated(
    event: CountdownEvent,
    options?: {
      countryBreakdown?: { countryCode: string; count: number }[];
      recentParticipants?: { displayName: string; countryCode?: string; joinedAt: string }[];
      stageReactions?: Record<string, number>;
      memberIds?: string[];
      membershipChangedFor?: { participantId: string; action: 'joined' | 'left' };
    }
  ): void {
    const isPub = isPublicPublished(event);
    const memberSet = new Set(options?.memberIds || this.store.getEventMemberIds(event.id));
    if (options?.membershipChangedFor?.participantId) {
      memberSet.add(options.membershipChangedFor.participantId);
    }
    const rawEvent = this.store.resolveEventRecord(event.id);
    const serverNowMs = Date.now();

    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));

      if (session.subscribedEvents.has(event.id)) {
        const ctx = this.buildAccessContext(session, event.id);
        const stillAllowed = rawEvent ? this.store.canAccessEvent(rawEvent, ctx) : false;
        if (!stillAllowed) {
          session.subscribedEvents.delete(event.id);
          this.releaseEventPresence(event.id, session.viewerId);
          this.send(ws, {
            type: 'event:revoked',
            eventId: event.id,
            message: 'Access to this countdown is no longer active.',
            serverNowMs,
          });
        } else {
          this.send(ws, {
            type: 'event:updated',
            eventId: event.id,
            event,
            countryBreakdown: options?.countryBreakdown,
            recentParticipants: options?.recentParticipants,
            stageReactions: options?.stageReactions,
            serverNowMs,
          });
        }
      }

      if (session.subscribedCatalog) {
        if (isPub) {
          this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
        } else {
          this.send(ws, { type: 'catalog:remove', eventId: event.id, serverNowMs });
        }
      }

      if (
        session.subscribedMineId &&
        (event.ownerId === session.subscribedMineId || memberSet.has(session.subscribedMineId))
      ) {
        this.send(ws, {
          type: 'event:updated',
          eventId: event.id,
          event,
          membershipChangedFor: options?.membershipChangedFor,
          serverNowMs,
        });
      }

      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastEventDeleted(eventId: string, ownerId?: string, memberIds: string[] = []): void {
    const memberSet = new Set(memberIds);
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));

      if (session.subscribedEvents.has(eventId)) {
        session.subscribedEvents.delete(eventId);
        this.releaseEventPresence(eventId, session.viewerId);
        this.send(ws, { type: 'event:deleted', eventId, serverNowMs });
      }
      if (session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:remove', eventId, serverNowMs });
      }
      if (
        session.subscribedMineId &&
        (ownerId === session.subscribedMineId || memberSet.has(session.subscribedMineId))
      ) {
        this.send(ws, { type: 'event:deleted', eventId, serverNowMs });
      }
      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'catalog:remove', eventId, serverNowMs });
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastWishAdded(wish: CountdownWish, event: CountdownEvent | null): void {
    const safeWish: CountdownWish = { ...wish, reactedByMe: undefined };
    const isPub = event ? isPublicPublished(event) : false;
    const isGroup = safeWish.groupScope === 'group' && Boolean(safeWish.groupId);
    const rawEvent = this.store.resolveEventRecord(safeWish.eventId);
    const serverNowMs = Date.now();

    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));
      const ctx = this.buildAccessContext(session, safeWish.eventId);

      if (session.subscribedEvents.has(safeWish.eventId)) {
        if (isGroup && safeWish.groupId) {
          const canSeeGroup = this.store.canAccessPrivateGroup(safeWish.eventId, safeWish.groupId, ctx);
          if (canSeeGroup) {
            this.send(ws, {
              type: 'wish:added',
              eventId: safeWish.eventId,
              wish: safeWish,
              metrics: event?.metrics,
              serverNowMs,
            });
          }
        } else {
          const isOwnerOrAuthor =
            isAdmin ||
            (rawEvent ? this.store.isEventOwner(rawEvent, ctx.participantId, ctx.ownerSecret) : false) ||
            (Boolean(ctx.participantId) && ctx.participantId === safeWish.authorId);
          const isIntendedRecipient = Boolean(
            ctx.participantId && safeWish.recipientId && ctx.participantId === safeWish.recipientId
          );
          if (safeWish.visibility === 'private' && !isOwnerOrAuthor && !isIntendedRecipient) {
            continue;
          }
          if (safeWish.moderationStatus === 'approved' || isOwnerOrAuthor) {
            this.send(ws, {
              type: 'wish:added',
              eventId: safeWish.eventId,
              wish: safeWish,
              metrics: event?.metrics,
              serverNowMs,
            });
          }
        }
      }

      if (!isGroup && safeWish.moderationStatus === 'approved' && event && isPub && session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
      }

      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastWishUpdated(wish: CountdownWish, event: CountdownEvent | null): void {
    const safeWish: CountdownWish = { ...wish, reactedByMe: undefined };
    const isPub = event ? isPublicPublished(event) : false;
    const isGroup = safeWish.groupScope === 'group' && Boolean(safeWish.groupId);
    const serverNowMs = Date.now();

    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));
      const ctx = this.buildAccessContext(session, safeWish.eventId);

      if (session.subscribedEvents.has(safeWish.eventId)) {
        if (isGroup && safeWish.groupId) {
          if (this.store.canAccessPrivateGroup(safeWish.eventId, safeWish.groupId, ctx)) {
            this.send(ws, {
              type: 'wish:updated',
              eventId: safeWish.eventId,
              wish: safeWish,
              metrics: event?.metrics,
              serverNowMs,
            });
          }
        } else {
          this.send(ws, {
            type: 'wish:updated',
            eventId: safeWish.eventId,
            wish: safeWish,
            metrics: event?.metrics,
            serverNowMs,
          });
        }
      }

      if (!isGroup && event && isPub && session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
      }

      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastWishDeleted(eventId: string, wishId: string, event: CountdownEvent | null): void {
    const isPub = event ? isPublicPublished(event) : false;
    const serverNowMs = Date.now();

    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));

      if (session.subscribedEvents.has(eventId)) {
        this.send(ws, {
          type: 'wish:deleted',
          eventId,
          wishId,
          metrics: event?.metrics,
          serverNowMs,
        });
      }
      if (event && isPub && session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
      }
      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastStageReaction(
    eventId: string,
    emoji: string,
    reactionCounts: Record<string, number>,
    totalReactions: number,
    event: CountdownEvent | null
  ): void {
    const isPub = event ? isPublicPublished(event) : false;
    const serverNowMs = Date.now();

    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));

      if (session.subscribedEvents.has(eventId)) {
        this.send(ws, {
          type: 'event:reaction',
          eventId,
          emoji,
          reactionCounts,
          totalReactions,
          metrics: event?.metrics,
          serverNowMs,
        });
      }
      if (event && isPub && session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:upsert', eventId: event.id, event, serverNowMs });
      }
      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastGroupUpdated(eventId: string, groupId?: string): void {
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (session.subscribedEvents.has(eventId)) {
        const ctx = this.buildAccessContext(session, eventId);
        if (!groupId || this.store.canAccessPrivateGroup(eventId, groupId, ctx)) {
          this.send(ws, {
            type: 'group:updated',
            eventId,
            groupId,
            serverNowMs,
          });
        }
      }
    }
  }

  broadcastInvitationsUpdated(eventId: string): void {
    const rawEvent = this.store.resolveEventRecord(eventId);
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const ctx = this.buildAccessContext(session, eventId);
      const isOwnerOrAdmin =
        ctx.isAdmin ||
        (rawEvent ? this.store.isEventOwner(rawEvent, ctx.participantId, ctx.ownerSecret) : false);
      if (session.subscribedEvents.has(eventId)) {
        if (rawEvent && !this.store.canAccessEvent(rawEvent, ctx)) {
          session.subscribedEvents.delete(eventId);
          this.releaseEventPresence(eventId, session.viewerId);
          this.send(ws, {
            type: 'event:revoked',
            eventId,
            message: 'Your invitation to this countdown was revoked.',
            serverNowMs,
          });
          continue;
        }
        if (isOwnerOrAdmin) {
          this.send(ws, { type: 'invitations:updated', eventId, serverNowMs });
        }
      }
      if (ctx.isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastAnimationsUpdated(config: PublishedAnimationConfig): void {
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (
        session.subscribedAnimations ||
        session.subscribedCatalog ||
        session.subscribedAdmin ||
        session.subscribedEvents.size > 0
      ) {
        this.send(ws, {
          type: 'animations:updated',
          config,
          serverNowMs,
        });
      }
    }
  }

  broadcastCatalogSynced(summary: {
    addedCount: number;
    updatedStoryCount: number;
    totalGeneralEvents: number;
  }): void {
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));
      if (session.subscribedCatalog || session.subscribedAdmin) {
        this.send(ws, {
          type: 'catalog:synced',
          ...summary,
          serverNowMs,
        });
      }
      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
    }
  }

  broadcastAdminOverviewDirty(event?: CountdownEvent | null): void {
    const isPub = event ? isPublicPublished(event) : false;
    const serverNowMs = Date.now();
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const isAdmin = Boolean(session.adminToken && this.store.verifyAdminBearerToken(session.adminToken));
      if (isAdmin && session.subscribedAdmin) {
        this.send(ws, { type: 'admin:overview_dirty', serverNowMs });
      }
      if (event && isPub && session.subscribedCatalog) {
        this.send(ws, { type: 'catalog:upsert', event, serverNowMs });
      }
    }
  }

  broadcastToParticipant(participantId: string, payload: RealtimeOutboundMessage): number {
    if (!participantId) return 0;
    const serverNowMs = payload.serverNowMs ?? Date.now();
    let delivered = 0;
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (session.participantId === participantId || session.subscribedMineId === participantId) {
        this.send(ws, { ...payload, serverNowMs });
        delivered += 1;
      }
    }
    return delivered;
  }

  broadcastHostedUpdated(shareId: string, hosted: HostedRealtimeUpdate): number {
    if (!SAFE_HOSTED_SHARE_ID_RE.test(shareId)) return 0;
    const serverNowMs = Date.now();
    // Explicitly project only non-secret public metadata fields
    const safeUpdate: HostedRealtimeUpdate = {
      shareId,
      status: hosted.status,
      action: hosted.action,
      ...(typeof hosted.version === 'number' ? { version: hosted.version } : {}),
      ...(typeof hosted.passwordProtected === 'boolean'
        ? { passwordProtected: hosted.passwordProtected }
        : {}),
      ...(typeof hosted.expiresAt === 'string' ? { expiresAt: hosted.expiresAt } : {}),
      ...(typeof hosted.revokedAt === 'string' ? { revokedAt: hosted.revokedAt } : {}),
      ...(typeof hosted.updatedAt === 'string' ? { updatedAt: hosted.updatedAt } : {}),
      ...(typeof hosted.mediaCount === 'number' ? { mediaCount: hosted.mediaCount } : {}),
      ...(hosted.deleted ? { deleted: true } : {}),
    };
    let delivered = 0;
    for (const [ws, session] of this.sessions.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (session.subscribedHostedIds.has(shareId)) {
        this.send(ws, {
          type: 'hosted:updated',
          shareId,
          hosted: safeUpdate,
          serverNowMs,
        });
        delivered += 1;
      }
    }
    return delivered;
  }
}
