import crypto from 'node:crypto';
import type {
  CelebrationDelivery,
  CountdownEvent,
  CountdownMemberRecord,
  ParticipantPushSubscriptionRecord,
  ScheduledNotificationRecord,
} from '../src/types/countdown.ts';
import {
  computeParticipantArrivalUtcMs,
  computeReminderScheduleTimestamps,
  isValidIanaTimeZone,
  isWithinQuietHours,
} from '../src/lib/countdowns/countdownEngine.ts';
import {
  inferOccasionType,
  resolveGoodwillMessageSnapshot,
  resolveReminderCopy,
} from '../src/lib/countdowns/goodwillEngine.ts';
import type { CountdownRealtimeHub } from './countdownRealtime.ts';
import type { CountdownStore } from './countdownStore.ts';
import type { WebPushService } from './webPushService.ts';

export interface SchedulerTickSummary {
  ranAt: string;
  eventsEvaluated: number;
  participantsEvaluated: number;
  remindersCreated: number;
  remindersDelivered: number;
  remindersRetried: number;
  remindersFailed: number;
  celebrationsCreated: number;
  pushSent: number;
  pushFailed: number;
  pushExpired: number;
}

export class CountdownSchedulerService {
  private readonly store: CountdownStore;
  private readonly pushService: WebPushService;
  private realtimeHub?: CountdownRealtimeHub;
  private timer: NodeJS.Timeout | null = null;
  private runningTick = false;
  private lastTickSummary: SchedulerTickSummary | null = null;

  constructor(options: {
    store: CountdownStore;
    pushService: WebPushService;
    realtimeHub?: CountdownRealtimeHub;
  }) {
    this.store = options.store;
    this.pushService = options.pushService;
    this.realtimeHub = options.realtimeHub;
  }

  attachRealtimeHub(hub: CountdownRealtimeHub): void {
    this.realtimeHub = hub;
  }

  getLastTickSummary(): SchedulerTickSummary | null {
    return this.lastTickSummary;
  }

  isRunning(): boolean {
    return Boolean(this.timer);
  }

  start(intervalMs = 15_000): void {
    if (this.timer) return;
    // Run an initial sweep soon after boot without blocking startup
    setTimeout(() => {
      void this.tick().catch(() => {});
    }, 1500).unref();
    this.timer = setInterval(() => {
      void this.tick().catch(() => {});
    }, Math.max(5_000, intervalMs));
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private getEffectivePrefs(member: CountdownMemberRecord, event: CountdownEvent) {
    const fallbackTz = isValidIanaTimeZone(member.timeZone)
      ? member.timeZone!
      : isValidIanaTimeZone(event.timeZone)
        ? event.timeZone
        : 'UTC';
    const base = member.notificationPrefs;
    return {
      enabled: base ? base.enabled : member.notificationsEnabled !== false,
      channels: {
        inApp: base?.channels?.inApp ?? true,
        webPush: base?.channels?.webPush ?? true,
      },
      milestones: {
        confirmation: base?.milestones?.confirmation ?? true,
        '1d': base?.milestones?.['1d'] ?? true,
        '1h': base?.milestones?.['1h'] ?? true,
        '10m': base?.milestones?.['10m'] ?? true,
        '1m': base?.milestones?.['1m'] ?? true,
        arrival: base?.milestones?.arrival ?? true,
      },
      quietHoursEnabled: base?.quietHoursEnabled ?? false,
      quietHoursStart: base?.quietHoursStart ?? 22,
      quietHoursEnd: base?.quietHoursEnd ?? 7,
      timeZone: base?.timeZone && isValidIanaTimeZone(base.timeZone) ? base.timeZone : fallbackTz,
    };
  }

  private async dispatchPushToParticipant(
    participantId: string,
    payload: {
      title: string;
      body: string;
      tag: string;
      url: string;
      eventId: string;
      celebrationId?: string;
      milestone: string;
    }
  ): Promise<{
    state: 'not-subscribed' | 'sent' | 'failed' | 'expired';
    sent: number;
    failed: number;
    expired: number;
    lastError?: string;
  }> {
    const subs = await this.store.listActivePushSubscriptionsForParticipant(participantId);
    if (subs.length === 0) {
      return { state: 'not-subscribed', sent: 0, failed: 0, expired: 0 };
    }

    let sent = 0;
    let failed = 0;
    let expired = 0;
    let lastError: string | undefined;

    for (const sub of subs) {
      const result = await this.pushService.sendNotification(sub, payload, {
        urgency: payload.milestone === 'arrival' || payload.milestone === '1m' ? 'high' : 'normal',
      });
      if (result.ok) {
        sent += 1;
        await this.store.markPushSubscriptionResult(sub.id, { ok: true });
      } else if (result.expired) {
        expired += 1;
        lastError = result.error || 'Subscription expired';
        await this.store.markPushSubscriptionResult(sub.id, {
          ok: false,
          expired: true,
          error: lastError,
        });
      } else {
        failed += 1;
        lastError = result.error || 'Web Push failed';
        await this.store.markPushSubscriptionResult(sub.id, {
          ok: false,
          expired: false,
          error: lastError,
        });
        await this.store.recordOperationalError({
          scope: 'web-push',
          severity: 'warn',
          eventId: payload.eventId,
          participantId,
          message: `Push delivery failed for ${payload.milestone} (${payload.eventId}).`,
          details: lastError,
        });
      }
    }

    const state: 'sent' | 'failed' | 'expired' =
      sent > 0 ? 'sent' : expired === subs.length ? 'expired' : 'failed';
    return { state, sent, failed, expired, lastError };
  }

  /**
   * Immediately records and dispatches an idempotent participation confirmation notification
   * (in-app + live WebSocket + Web Push if subscribed).
   */
  async sendJoinConfirmation(
    event: CountdownEvent,
    membership: CountdownMemberRecord,
    nowMs = Date.now()
  ): Promise<ScheduledNotificationRecord | null> {
    await this.store.init();
    const prefs = this.getEffectivePrefs(membership, event);
    if (!prefs.enabled || !prefs.milestones.confirmation) {
      return null;
    }

    const arrival = computeParticipantArrivalUtcMs(event, prefs.timeZone, nowMs);
    const deliveryKey = `${event.id}:${membership.participantId}:confirmation:${arrival.occurrenceKey}`;
    const existing = this.store.findScheduledNotificationByKey(deliveryKey);
    if (existing) return existing;

    const copy = resolveReminderCopy({
      event,
      milestone: 'confirmation',
      participantName: membership.displayName,
      participantTimeZone: arrival.effectiveTimeZone,
      arrivalUtcMs: arrival.targetInstantMs,
    });

    const nowIso = new Date(nowMs).toISOString();
    let pushState: 'not-subscribed' | 'sent' | 'failed' | 'expired' = 'not-subscribed';
    let pushError: string | undefined;
    if (prefs.channels.webPush) {
      const pushRes = await this.dispatchPushToParticipant(membership.participantId, {
        title: copy.headline,
        body: copy.body,
        tag: deliveryKey,
        url: `/#countdown=${encodeURIComponent(event.slug || event.id)}`,
        eventId: event.id,
        milestone: 'confirmation',
      });
      pushState = pushRes.state;
      pushError = pushRes.lastError;
    }

    const record: ScheduledNotificationRecord = {
      id: `notif-${crypto.randomBytes(6).toString('hex')}`,
      deliveryKey,
      eventId: event.id,
      eventTitle: event.title,
      participantId: membership.participantId,
      participantTimeZone: arrival.effectiveTimeZone,
      occurrenceKey: arrival.occurrenceKey,
      milestone: 'confirmation',
      scheduledForUtc: nowIso,
      headline: copy.headline,
      body: copy.body,
      channel: pushState === 'sent' ? 'web-push' : 'in-app',
      status: pushState === 'failed' ? 'failed' : 'delivered',
      attempts: 1,
      maxAttempts: 3,
      nextRetryAt: pushState === 'failed' ? new Date(nowMs + 60_000).toISOString() : undefined,
      lastError: pushError,
      deliveredAt: nowIso,
      read: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await this.store.upsertScheduledNotification(record);

    this.realtimeHub?.broadcastToParticipant(membership.participantId, {
      type: 'notification:received',
      notification: record,
      serverNowMs: nowMs,
    });

    return record;
  }

  /**
   * Authoritative background scheduler tick.
   * Safe to run repeatedly — every reminder and celebration delivery uses a deterministic
   * idempotent delivery key persisted in CountdownStore.
   */
  async tick(nowMs = Date.now()): Promise<SchedulerTickSummary> {
    if (this.runningTick) {
      return (
        this.lastTickSummary || {
          ranAt: new Date(nowMs).toISOString(),
          eventsEvaluated: 0,
          participantsEvaluated: 0,
          remindersCreated: 0,
          remindersDelivered: 0,
          remindersRetried: 0,
          remindersFailed: 0,
          celebrationsCreated: 0,
          pushSent: 0,
          pushFailed: 0,
          pushExpired: 0,
        }
      );
    }

    this.runningTick = true;
    const summary: SchedulerTickSummary = {
      ranAt: new Date(nowMs).toISOString(),
      eventsEvaluated: 0,
      participantsEvaluated: 0,
      remindersCreated: 0,
      remindersDelivered: 0,
      remindersRetried: 0,
      remindersFailed: 0,
      celebrationsCreated: 0,
      pushSent: 0,
      pushFailed: 0,
      pushExpired: 0,
    };

    try {
      await this.store.init();
      const allEvents = this.store.getAllRawEvents();
      const nowIso = new Date(nowMs).toISOString();

      for (const event of allEvents) {
        if (event.lifecycleStatus !== 'published') continue;
        summary.eventsEvaluated += 1;
        const members = this.store.getEventMemberRecords(event.id);
        for (const member of members) {
          if (member.status === 'unsubscribed') continue;
          summary.participantsEvaluated += 1;

          try {
            await this.processParticipantForEvent(event, member, nowMs, nowIso, summary);
          } catch (err) {
            await this.store.recordOperationalError({
              scope: 'scheduler',
              severity: 'error',
              eventId: event.id,
              participantId: member.participantId,
              message: `Scheduler failed for participant ${member.participantId} on ${event.id}.`,
              details: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }

      // Process scheduled retries for recoverable push failures
      const retryQueue = this.store.listRetryableScheduledNotifications(nowMs);
      for (const item of retryQueue) {
        summary.remindersRetried += 1;
        const pushRes = await this.dispatchPushToParticipant(item.participantId, {
          title: item.headline,
          body: item.body,
          tag: item.deliveryKey,
          url: `/#countdown=${encodeURIComponent(item.eventId)}`,
          eventId: item.eventId,
          milestone: item.milestone,
        });
        summary.pushSent += pushRes.sent;
        summary.pushFailed += pushRes.failed;
        summary.pushExpired += pushRes.expired;

        const nextAttempts = item.attempts + 1;
        if (pushRes.state === 'sent') {
          await this.store.upsertScheduledNotification({
            ...item,
            status: 'delivered',
            channel: 'web-push',
            attempts: nextAttempts,
            nextRetryAt: undefined,
            lastError: undefined,
            deliveredAt: item.deliveredAt || nowIso,
            updatedAt: nowIso,
          });
          summary.remindersDelivered += 1;
        } else if (pushRes.state === 'expired' || pushRes.state === 'not-subscribed') {
          await this.store.upsertScheduledNotification({
            ...item,
            status: pushRes.state === 'expired' ? 'expired' : 'delivered',
            attempts: nextAttempts,
            nextRetryAt: undefined,
            lastError: pushRes.lastError,
            updatedAt: nowIso,
          });
        } else {
          const backoffMs = Math.min(30 * 60_000, 60_000 * Math.pow(2, nextAttempts));
          const exhaust = nextAttempts >= item.maxAttempts;
          await this.store.upsertScheduledNotification({
            ...item,
            status: 'failed',
            attempts: nextAttempts,
            nextRetryAt: exhaust ? undefined : new Date(nowMs + backoffMs).toISOString(),
            lastError: pushRes.lastError,
            updatedAt: nowIso,
          });
          summary.remindersFailed += 1;
        }
      }
    } finally {
      this.runningTick = false;
      this.lastTickSummary = summary;
    }

    return summary;
  }

  private async processParticipantForEvent(
    event: CountdownEvent,
    member: CountdownMemberRecord,
    nowMs: number,
    nowIso: string,
    summary: SchedulerTickSummary
  ): Promise<void> {
    const prefs = this.getEffectivePrefs(member, event);
    const arrival = computeParticipantArrivalUtcMs(event, prefs.timeZone, nowMs);
    if (arrival.isInvalidDate || !Number.isFinite(arrival.targetInstantMs)) return;

    // Keep cached arrival metadata in sync if event timing mode or timezone shifted
    if (member.arrivalUtc !== arrival.arrivalUtc || member.occurrenceKey !== arrival.occurrenceKey) {
      await this.store.updateMemberArrivalMeta(event.id, member.participantId, {
        timeZone: arrival.effectiveTimeZone,
        arrivalUtc: arrival.arrivalUtc,
        occurrenceKey: arrival.occurrenceKey,
      });
    }

    const joinedAtMs = Date.parse(member.joinedAt) || nowMs;
    const schedule = computeReminderScheduleTimestamps(arrival.targetInstantMs, joinedAtMs);
    const quietNow =
      prefs.quietHoursEnabled &&
      isWithinQuietHours(nowMs, arrival.effectiveTimeZone, prefs.quietHoursStart, prefs.quietHoursEnd);

    for (const entry of schedule) {
      if (nowMs < entry.scheduledForMs) continue; // not due yet

      const deliveryKey = `${event.id}:${member.participantId}:${entry.milestone}:${arrival.occurrenceKey}`;
      const existing = this.store.findScheduledNotificationByKey(deliveryKey);

      // Handle arrival milestone separately via permanent CelebrationDelivery + notification
      if (entry.milestone === 'arrival') {
        await this.ensureCelebrationDelivery(event, member, arrival, prefs, nowMs, nowIso, summary);
        continue;
      }

      if (existing) continue; // idempotent: never duplicate

      // Skip reminders disabled by participant
      if (!prefs.enabled || !prefs.milestones[entry.milestone]) {
        await this.store.upsertScheduledNotification({
          id: `notif-${crypto.randomBytes(6).toString('hex')}`,
          deliveryKey,
          eventId: event.id,
          eventTitle: event.title,
          participantId: member.participantId,
          participantTimeZone: arrival.effectiveTimeZone,
          occurrenceKey: arrival.occurrenceKey,
          milestone: entry.milestone,
          scheduledForUtc: entry.scheduledForUtc,
          headline: `${entry.milestone} reminder skipped`,
          body: 'Disabled in participant reminder preferences.',
          channel: 'in-app',
          status: 'skipped',
          attempts: 0,
          maxAttempts: 3,
          read: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        continue;
      }

      // If this pre-arrival reminder is stale (its arrival already happened), skip spamming it
      if (nowMs >= arrival.targetInstantMs) {
        await this.store.upsertScheduledNotification({
          id: `notif-${crypto.randomBytes(6).toString('hex')}`,
          deliveryKey,
          eventId: event.id,
          eventTitle: event.title,
          participantId: member.participantId,
          participantTimeZone: arrival.effectiveTimeZone,
          occurrenceKey: arrival.occurrenceKey,
          milestone: entry.milestone,
          scheduledForUtc: entry.scheduledForUtc,
          headline: `${entry.milestone} reminder skipped`,
          body: 'The event arrival moment has already passed.',
          channel: 'in-app',
          status: 'skipped',
          attempts: 0,
          maxAttempts: 3,
          read: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        continue;
      }

      // Respect quiet hours for non-urgent pre-arrival reminders (1d, 1h)
      if (quietNow && (entry.milestone === '1d' || entry.milestone === '1h')) {
        const copy = resolveReminderCopy({
          event,
          milestone: entry.milestone,
          participantName: member.displayName,
          participantTimeZone: arrival.effectiveTimeZone,
          arrivalUtcMs: arrival.targetInstantMs,
        });
        const deferred: ScheduledNotificationRecord = {
          id: `notif-${crypto.randomBytes(6).toString('hex')}`,
          deliveryKey,
          eventId: event.id,
          eventTitle: event.title,
          participantId: member.participantId,
          participantTimeZone: arrival.effectiveTimeZone,
          occurrenceKey: arrival.occurrenceKey,
          milestone: entry.milestone,
          scheduledForUtc: entry.scheduledForUtc,
          headline: copy.headline,
          body: copy.body,
          channel: 'in-app',
          status: 'deferred-quiet-hours',
          attempts: 1,
          maxAttempts: 3,
          deliveredAt: nowIso,
          read: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await this.store.upsertScheduledNotification(deferred);
        summary.remindersCreated += 1;
        this.realtimeHub?.broadcastToParticipant(member.participantId, {
          type: 'notification:received',
          notification: deferred,
          serverNowMs: nowMs,
        });
        continue;
      }

      const copy = resolveReminderCopy({
        event,
        milestone: entry.milestone,
        participantName: member.displayName,
        participantTimeZone: arrival.effectiveTimeZone,
        arrivalUtcMs: arrival.targetInstantMs,
      });

      let pushState: 'not-subscribed' | 'sent' | 'failed' | 'expired' = 'not-subscribed';
      let pushError: string | undefined;
      if (prefs.channels.webPush) {
        const pushRes = await this.dispatchPushToParticipant(member.participantId, {
          title: copy.headline,
          body: copy.body,
          tag: deliveryKey,
          url: `/#countdown=${encodeURIComponent(event.slug || event.id)}`,
          eventId: event.id,
          milestone: entry.milestone,
        });
        pushState = pushRes.state;
        pushError = pushRes.lastError;
        summary.pushSent += pushRes.sent;
        summary.pushFailed += pushRes.failed;
        summary.pushExpired += pushRes.expired;
      }

      const record: ScheduledNotificationRecord = {
        id: `notif-${crypto.randomBytes(6).toString('hex')}`,
        deliveryKey,
        eventId: event.id,
        eventTitle: event.title,
        participantId: member.participantId,
        participantTimeZone: arrival.effectiveTimeZone,
        occurrenceKey: arrival.occurrenceKey,
        milestone: entry.milestone,
        scheduledForUtc: entry.scheduledForUtc,
        headline: copy.headline,
        body: copy.body,
        channel: pushState === 'sent' ? 'web-push' : 'in-app',
        status: pushState === 'failed' ? 'failed' : 'delivered',
        attempts: 1,
        maxAttempts: 3,
        nextRetryAt: pushState === 'failed' ? new Date(nowMs + 60_000).toISOString() : undefined,
        lastError: pushError,
        deliveredAt: nowIso,
        read: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await this.store.upsertScheduledNotification(record);
      summary.remindersCreated += 1;
      if (record.status === 'delivered') summary.remindersDelivered += 1;
      else if (record.status === 'failed') summary.remindersFailed += 1;

      this.realtimeHub?.broadcastToParticipant(member.participantId, {
        type: 'notification:received',
        notification: record,
        serverNowMs: nowMs,
      });
    }
  }

  private async ensureCelebrationDelivery(
    event: CountdownEvent,
    member: CountdownMemberRecord,
    arrival: ReturnType<typeof computeParticipantArrivalUtcMs>,
    prefs: ReturnType<CountdownSchedulerService['getEffectivePrefs']>,
    nowMs: number,
    nowIso: string,
    summary: SchedulerTickSummary
  ): Promise<CelebrationDelivery | null> {
    const celebKey = `${event.id}:${member.participantId}:${arrival.occurrenceKey}`;
    const existing = this.store.findCelebrationByKey(celebKey);
    if (existing) return existing;

    // Resolve non-blocking deterministic goodwill message snapshot
    const messageSnapshot = resolveGoodwillMessageSnapshot({
      event,
      participantName: member.displayName,
      participantTimeZone: arrival.effectiveTimeZone,
      arrivalUtcMs: arrival.targetInstantMs,
      occurrenceKey: arrival.occurrenceKey,
      preparedPersonal: member.preparedPersonalMessage || null,
      nowIso,
    });

    const celebrationId = `celeb-${crypto.randomBytes(8).toString('hex')}`;
    const celebration: CelebrationDelivery = {
      id: celebrationId,
      deliveryKey: celebKey,
      eventId: event.id,
      eventTitle: event.title,
      eventSlug: event.slug,
      occasionType: inferOccasionType(event),
      themeId: event.visual.themeId,
      occurrenceKey: arrival.occurrenceKey,
      participantId: member.participantId,
      participantName: member.displayName,
      participantTimeZone: arrival.effectiveTimeZone,
      arrivalUtc: arrival.arrivalUtc,
      deliveredAt: nowIso,
      saved: false,
      sharedCount: 0,
      message: messageSnapshot,
      deliveryState: {
        inApp: 'delivered',
        liveWs: 'pending',
        webPush: prefs.enabled && prefs.channels.webPush && prefs.milestones.arrival ? 'pending' : 'disabled',
        lastUpdatedAt: nowIso,
      },
    };

    // Persist celebration FIRST so dismissing a push notification never deletes the message
    await this.store.upsertCelebrationDelivery(celebration);
    await this.store.updateMemberCelebrationDelivered(event.id, member.participantId, nowIso);
    summary.celebrationsCreated += 1;

    // Notify connected real-time clients immediately
    const wsDeliveredCount =
      this.realtimeHub?.broadcastToParticipant(member.participantId, {
        type: 'celebration:arrived',
        celebration,
        serverNowMs: nowMs,
      }) || 0;
    celebration.deliveryState.liveWs = wsDeliveredCount > 0 ? 'sent' : 'no-active-client';

    // Dispatch Web Push for arrival if enabled
    const notifKey = `${event.id}:${member.participantId}:arrival:${arrival.occurrenceKey}`;
    const copy = resolveReminderCopy({
      event,
      milestone: 'arrival',
      participantName: member.displayName,
      participantTimeZone: arrival.effectiveTimeZone,
      arrivalUtcMs: arrival.targetInstantMs,
    });

    let pushError: string | undefined;
    if (prefs.enabled && prefs.channels.webPush && prefs.milestones.arrival) {
      const pushRes = await this.dispatchPushToParticipant(member.participantId, {
        title: copy.headline,
        body: copy.body,
        tag: celebKey,
        url: `/?view=inbox&celebration=${encodeURIComponent(celebration.id)}`,
        eventId: event.id,
        celebrationId: celebration.id,
        milestone: 'arrival',
      });
      celebration.deliveryState.webPush = pushRes.state;
      pushError = pushRes.lastError;
      summary.pushSent += pushRes.sent;
      summary.pushFailed += pushRes.failed;
      summary.pushExpired += pushRes.expired;
    }

    celebration.deliveryState.lastUpdatedAt = new Date().toISOString();
    await this.store.upsertCelebrationDelivery(celebration);

    if (!this.store.findScheduledNotificationByKey(notifKey)) {
      const notif: ScheduledNotificationRecord = {
        id: `notif-${crypto.randomBytes(6).toString('hex')}`,
        deliveryKey: notifKey,
        eventId: event.id,
        eventTitle: event.title,
        participantId: member.participantId,
        participantTimeZone: arrival.effectiveTimeZone,
        occurrenceKey: arrival.occurrenceKey,
        milestone: 'arrival',
        scheduledForUtc: arrival.arrivalUtc,
        headline: copy.headline,
        body: copy.body,
        channel: celebration.deliveryState.webPush === 'sent' ? 'web-push' : wsDeliveredCount > 0 ? 'live-ws' : 'in-app',
        status: celebration.deliveryState.webPush === 'failed' ? 'failed' : 'delivered',
        attempts: 1,
        maxAttempts: 3,
        nextRetryAt:
          celebration.deliveryState.webPush === 'failed'
            ? new Date(nowMs + 60_000).toISOString()
            : undefined,
        lastError: pushError,
        deliveredAt: nowIso,
        read: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await this.store.upsertScheduledNotification(notif);
      summary.remindersCreated += 1;
      if (notif.status === 'delivered') summary.remindersDelivered += 1;
      else if (notif.status === 'failed') summary.remindersFailed += 1;

      this.realtimeHub?.broadcastToParticipant(member.participantId, {
        type: 'notification:received',
        notification: notif,
        serverNowMs: nowMs,
      });
    }

    this.realtimeHub?.broadcastAdminOverviewDirty(event);
    return celebration;
  }

  // Helper used by unit tests / admin trigger checks
  async listRetryable(nowMs = Date.now()): Promise<ScheduledNotificationRecord[]> {
    await this.store.init();
    return this.store.listRetryableScheduledNotifications(nowMs);
  }
}

export function getParticipantPushStatus(subs: ParticipantPushSubscriptionRecord[]) {
  const active = subs.filter(s => s.active);
  return {
    subscribed: active.length > 0,
    activeCount: active.length,
    expiredCount: subs.length - active.length,
  };
}
