import type { PublishedAnimationConfig } from '../../celebration-animations/core/types';
import type {
  CountdownEvent,
  CountdownNotificationPrefs,
  CountdownNotificationRecord,
  CountdownWish,
} from '../../types/countdown';
import { applyServerClockSample, getBackendMountedHint, setBackendMountedHint } from './countdownClock';

export interface CountdownRealtimeEventMessage {
  type:
    | 'hello:ack'
    | 'clock:sync'
    | 'clock:pong'
    | 'subscribed'
    | 'error'
    | 'catalog:upsert'
    | 'catalog:remove'
    | 'catalog:synced'
    | 'event:updated'
    | 'event:deleted'
    | 'event:revoked'
    | 'event:presence'
    | 'event:reaction'
    | 'wish:added'
    | 'wish:updated'
    | 'wish:deleted'
    | 'group:updated'
    | 'invitations:updated'
    | 'animations:updated'
    | 'admin:overview_dirty'
    | 'celebration:arrived'
    | 'celebration:updated'
    | 'notification:received'
    | 'participant:updated'
    | 'hosted:updated';
  serverNowMs?: number;
  clientSentMs?: number;
  scope?: string;
  eventId?: string;
  shareId?: string;
  hosted?: {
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
  };
  wishId?: string;
  liveViewers?: number;
  event?: CountdownEvent;
  wish?: CountdownWish;
  metrics?: CountdownEvent['metrics'];
  countryBreakdown?: { countryCode: string; count: number }[];
  recentParticipants?: { displayName: string; countryCode?: string; joinedAt: string }[];
  stageReactions?: Record<string, number>;
  reactionCounts?: Record<string, number>;
  totalReactions?: number;
  emoji?: string;
  groupId?: string;
  config?: PublishedAnimationConfig;
  membershipChangedFor?: { participantId: string; action: 'joined' | 'left' };
  code?: string;
  message?: string;
  passcodeProtected?: boolean;
  [key: string]: unknown;
}

export type LocalCountdownSignal =
  | { kind: 'saved-ids'; savedIds: string[] }
  | { kind: 'notif-prefs'; prefs: CountdownNotificationPrefs }
  | { kind: 'notif-log'; records: CountdownNotificationRecord[] }
  | { kind: 'catalog-upsert'; event: CountdownEvent }
  | { kind: 'catalog-remove'; eventId: string }
  | {
      kind: 'event-updated';
      event: CountdownEvent;
      countryBreakdown?: { countryCode: string; count: number }[];
      recentParticipants?: { displayName: string; countryCode?: string; joinedAt: string }[];
      membershipChangedFor?: { participantId: string; action: 'joined' | 'left' };
    }
  | { kind: 'event-deleted'; eventId: string }
  | { kind: 'wish-added'; eventId: string; wish: CountdownWish; metrics?: CountdownEvent['metrics'] }
  | { kind: 'wish-updated'; eventId: string; wish: CountdownWish; metrics?: CountdownEvent['metrics'] }
  | { kind: 'wish-deleted'; eventId: string; wishId: string; metrics?: CountdownEvent['metrics'] }
  | {
      kind: 'stage-reaction';
      eventId: string;
      emoji: string;
      reactionCounts: Record<string, number>;
      totalReactions: number;
      metrics?: CountdownEvent['metrics'];
    }
  | { kind: 'animations-updated'; config: PublishedAnimationConfig }
  | { kind: 'mine-dirty' };

interface RealtimeCredentials {
  participantId: string;
  ownerMap: Record<string, string>;
  inviteTokens: Record<string, string>;
  passcodeTokens: Record<string, string>;
  adminToken: string;
}

const CHANNEL_NAME = 'ayou_countdown_realtime_v1';
const instanceId = `tab_${Math.random().toString(36).slice(2, 10)}`;

let credentials: RealtimeCredentials = {
  participantId: '',
  ownerMap: {},
  inviteTokens: {},
  passcodeTokens: {},
  adminToken: '',
};

let ws: WebSocket | null = null;
let wsConnecting = false;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let clockSyncTimer: ReturnType<typeof setInterval> | null = null;
let backendProbePromise: Promise<boolean> | null = null;
let broadcastChannel: BroadcastChannel | null = null;
let hasCompletedInitialConnect = false;

interface SubscriptionEntry {
  scope: 'catalog' | 'event' | 'mine' | 'animations' | 'admin' | 'hosted';
  eventId?: string;
  shareId?: string;
  inviteToken?: string;
  passcodeToken?: string;
  groupId?: string;
  onMessage: (msg: CountdownRealtimeEventMessage) => void;
  onResync?: () => void;
}

const activeSubs = new Set<SubscriptionEntry>();
const localSyncListeners = new Set<(signal: LocalCountdownSignal) => void>();

function ensureBroadcastChannel(): void {
  if (broadcastChannel || typeof window === 'undefined' || typeof BroadcastChannel !== 'function') {
    return;
  }
  try {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    broadcastChannel.onmessage = (ev: MessageEvent) => {
      const payload = ev.data as { senderId?: string; signal?: LocalCountdownSignal } | undefined;
      if (!payload || payload.senderId === instanceId || !payload.signal) return;
      for (const listener of Array.from(localSyncListeners)) {
        try {
          listener(payload.signal);
        } catch {
          // ignore
        }
      }
    };
  } catch {
    broadcastChannel = null;
  }
}

export function emitLocalSyncSignal(signal: LocalCountdownSignal, options?: { broadcast?: boolean }): void {
  ensureBroadcastChannel();
  for (const listener of Array.from(localSyncListeners)) {
    try {
      listener(signal);
    } catch {
      // ignore
    }
  }
  if (options?.broadcast !== false && broadcastChannel) {
    try {
      broadcastChannel.postMessage({ senderId: instanceId, signal });
    } catch {
      // ignore
    }
  }
}

export function subscribeLocalSync(listener: (signal: LocalCountdownSignal) => void): () => void {
  ensureBroadcastChannel();
  localSyncListeners.add(listener);
  return () => {
    localSyncListeners.delete(listener);
  };
}

function sendFrame(payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }
}

function sendHello(): void {
  sendFrame({
    type: 'hello',
    participantId: credentials.participantId,
    ownerMap: credentials.ownerMap,
    inviteTokens: credentials.inviteTokens,
    passcodeTokens: credentials.passcodeTokens,
    adminToken: credentials.adminToken,
  });
}

function sendSubscribeForEntry(entry: SubscriptionEntry): void {
  sendFrame({
    type: 'subscribe',
    scope: entry.scope,
    eventId: entry.eventId,
    shareId: entry.shareId,
    inviteToken: entry.inviteToken,
    passcodeToken: entry.passcodeToken,
    groupId: entry.groupId,
  });
}

function hasOtherSubForEvent(eventId: string, excluding?: SubscriptionEntry): boolean {
  for (const entry of activeSubs) {
    if (entry !== excluding && entry.scope === 'event' && entry.eventId === eventId) {
      return true;
    }
  }
  return false;
}

function hasOtherSubForHosted(shareId: string, excluding?: SubscriptionEntry): boolean {
  for (const entry of activeSubs) {
    if (entry !== excluding && entry.scope === 'hosted' && entry.shareId === shareId) {
      return true;
    }
  }
  return false;
}

function hasOtherSubForScope(scope: SubscriptionEntry['scope'], excluding?: SubscriptionEntry): boolean {
  for (const entry of activeSubs) {
    if (entry !== excluding && entry.scope === scope) {
      return true;
    }
  }
  return false;
}

async function probeBackendAvailable(): Promise<boolean> {
  const hint = getBackendMountedHint();
  if (hint && Date.now() - hint.checkedAtMs < 30_000) {
    return hint.available;
  }
  if (backendProbePromise) return backendProbePromise;
  backendProbePromise = (async () => {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const contentType = res.headers?.get?.('content-type') || '';
      const text = await res.text().catch(() => '');
      const isHtml =
        contentType.toLowerCase().includes('text/html') ||
        text.trimStart().slice(0, 32).toLowerCase().startsWith('<!doctype');
      if (res.ok && !isHtml) {
        const json = JSON.parse(text) as { ok?: boolean };
        const ok = Boolean(json?.ok);
        setBackendMountedHint(ok);
        return ok;
      }
      const available = res.status >= 500;
      setBackendMountedHint(available);
      return available;
    } catch {
      setBackendMountedHint(false);
      return false;
    } finally {
      backendProbePromise = null;
    }
  })();
  return backendProbePromise;
}

function scheduleReconnect(): void {
  if (reconnectTimer !== null || activeSubs.size === 0) return;
  const delay = Math.min(10_000, 1000 * Math.pow(2, reconnectAttempt));
  reconnectAttempt = Math.min(4, reconnectAttempt + 1);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (activeSubs.size > 0) {
      void ensureConnected();
    }
  }, delay);
}

async function ensureConnected(): Promise<void> {
  if (typeof window === 'undefined' || typeof WebSocket !== 'function') return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  if (wsConnecting) return;

  wsConnecting = true;
  try {
    const mounted = await probeBackendAvailable();
    if (!mounted) {
      return;
    }
    if (activeSubs.size === 0) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/countdowns`;
    const socket = new WebSocket(url);
    ws = socket;

    socket.onopen = () => {
      const wasReconnect = hasCompletedInitialConnect;
      hasCompletedInitialConnect = true;
      reconnectAttempt = 0;

      sendHello();
      sendFrame({ type: 'clock:sync', clientSentMs: Date.now() });

      const sentScopes = new Set<string>();
      for (const entry of activeSubs) {
        const key = `${entry.scope}:${entry.eventId || entry.shareId || ''}`;
        if (!sentScopes.has(key)) {
          sentScopes.add(key);
          sendSubscribeForEntry(entry);
        }
        if (wasReconnect && entry.onResync) {
          try {
            entry.onResync();
          } catch {
            // ignore
          }
        }
      }

      if (!clockSyncTimer) {
        clockSyncTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            sendFrame({ type: 'clock:sync', clientSentMs: Date.now() });
          }
        }, 30_000);
      }
    };

    socket.onmessage = ev => {
      let msg: CountdownRealtimeEventMessage | null = null;
      try {
        const parsed = JSON.parse(String(ev.data)) as unknown;
        if (parsed && typeof parsed === 'object') {
          msg = parsed as CountdownRealtimeEventMessage;
        }
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (
        (msg.type === 'clock:pong' || msg.type === 'clock:sync') &&
        typeof msg.serverNowMs === 'number'
      ) {
        const sentMs = typeof msg.clientSentMs === 'number' ? msg.clientSentMs : Date.now();
        applyServerClockSample(sentMs, msg.serverNowMs, Date.now());
        return;
      }

      for (const entry of Array.from(activeSubs)) {
        try {
          entry.onMessage(msg);
        } catch {
          // isolate subscriber failures
        }
      }
    };

    socket.onclose = () => {
      if (ws === socket) {
        ws = null;
      }
      if (clockSyncTimer !== null) {
        clearInterval(clockSyncTimer);
        clockSyncTimer = null;
      }
      if (activeSubs.size > 0) {
        scheduleReconnect();
      }
    };

    socket.onerror = () => {
      // onclose handles cleanup and backoff
    };
  } finally {
    wsConnecting = false;
  }
}

export function updateRealtimeCredentials(
  patch: Partial<{
    participantId: string;
    ownerMap: Record<string, string>;
    inviteTokens: Record<string, string>;
    passcodeTokens: Record<string, string>;
    adminToken: string;
  }>
): void {
  let changed = false;
  if (typeof patch.participantId === 'string' && patch.participantId !== credentials.participantId) {
    credentials.participantId = patch.participantId;
    changed = true;
  }
  if (patch.ownerMap) {
    credentials.ownerMap = { ...credentials.ownerMap, ...patch.ownerMap };
    changed = true;
  }
  if (patch.inviteTokens) {
    credentials.inviteTokens = { ...credentials.inviteTokens, ...patch.inviteTokens };
    changed = true;
  }
  if (patch.passcodeTokens) {
    credentials.passcodeTokens = { ...credentials.passcodeTokens, ...patch.passcodeTokens };
    changed = true;
  }
  if (typeof patch.adminToken === 'string' && patch.adminToken !== credentials.adminToken) {
    credentials.adminToken = patch.adminToken;
    changed = true;
  }
  if (changed && ws && ws.readyState === WebSocket.OPEN) {
    sendHello();
  }
}

function addSubscription(entry: SubscriptionEntry): () => void {
  activeSubs.add(entry);
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendHello();
    sendSubscribeForEntry(entry);
  } else {
    void ensureConnected();
  }

  return () => {
    activeSubs.delete(entry);
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (entry.scope === 'event' && entry.eventId) {
        if (!hasOtherSubForEvent(entry.eventId, entry)) {
          sendFrame({ type: 'unsubscribe', scope: 'event', eventId: entry.eventId });
        }
      } else if (entry.scope === 'hosted' && entry.shareId) {
        if (!hasOtherSubForHosted(entry.shareId, entry)) {
          sendFrame({ type: 'unsubscribe', scope: 'hosted', shareId: entry.shareId });
        }
      } else if (!hasOtherSubForScope(entry.scope, entry)) {
        sendFrame({ type: 'unsubscribe', scope: entry.scope });
      }
    }
    if (activeSubs.size === 0) {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (clockSyncTimer !== null) {
        clearInterval(clockSyncTimer);
        clockSyncTimer = null;
      }
      if (ws) {
        const current = ws;
        ws = null;
        try {
          current.close();
        } catch {
          // ignore
        }
      }
    }
  };
}

export function subscribeCatalogRealtime(
  onMessage: (msg: CountdownRealtimeEventMessage) => void,
  onResync?: () => void
): () => void {
  return addSubscription({ scope: 'catalog', onMessage, onResync });
}

export function subscribeEventRealtime(
  eventId: string,
  options: {
    inviteToken?: string;
    passcodeToken?: string;
    groupId?: string;
    onMessage: (msg: CountdownRealtimeEventMessage) => void;
    onResync?: () => void;
  }
): () => void {
  if (options.inviteToken) {
    updateRealtimeCredentials({ inviteTokens: { [eventId]: options.inviteToken } });
  }
  if (options.passcodeToken) {
    updateRealtimeCredentials({ passcodeTokens: { [eventId]: options.passcodeToken } });
  }
  return addSubscription({
    scope: 'event',
    eventId,
    inviteToken: options.inviteToken,
    passcodeToken: options.passcodeToken,
    groupId: options.groupId,
    onMessage: options.onMessage,
    onResync: options.onResync,
  });
}

export function subscribeMineRealtime(
  participantId: string,
  onMessage: (msg: CountdownRealtimeEventMessage) => void,
  onResync?: () => void
): () => void {
  updateRealtimeCredentials({ participantId });
  return addSubscription({ scope: 'mine', onMessage, onResync });
}

export function subscribeAnimationsRealtime(
  onMessage: (msg: CountdownRealtimeEventMessage) => void,
  onResync?: () => void
): () => void {
  return addSubscription({ scope: 'animations', onMessage, onResync });
}

export function subscribeAdminRealtime(
  onMessage: (msg: CountdownRealtimeEventMessage) => void,
  onResync?: () => void
): () => void {
  return addSubscription({ scope: 'admin', onMessage, onResync });
}

export function subscribeHostedRealtime(
  shareIds: string[],
  onMessage: (msg: CountdownRealtimeEventMessage) => void,
  onResync?: () => void
): () => void {
  const uniqueIds = Array.from(
    new Set(shareIds.map(id => String(id || '').trim()).filter(id => /^[a-zA-Z0-9_-]{4,128}$/.test(id)))
  );
  if (uniqueIds.length === 0) return () => {};
  const unsubs = uniqueIds.map(shareId =>
    addSubscription({
      scope: 'hosted',
      shareId,
      onMessage,
      onResync,
    })
  );
  return () => {
    unsubs.forEach(fn => fn());
  };
}
