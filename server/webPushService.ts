import fs from 'node:fs/promises';
import path from 'node:path';
import * as webpush from 'web-push';
import type { ParticipantPushSubscriptionRecord } from '../src/types/countdown.ts';

export interface WebPushPayload {
  title: string;
  body: string;
  tag: string;
  url?: string;
  eventId?: string;
  celebrationId?: string;
  milestone?: string;
  timestamp?: number;
}

export interface WebPushSendResult {
  ok: boolean;
  statusCode?: number;
  expired?: boolean;
  error?: string;
}

export type WebPushTransport = (
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: { p256dh: string; auth: string };
  },
  payloadJson: string,
  options: {
    TTL: number;
    urgency: 'very-low' | 'low' | 'normal' | 'high';
    vapidDetails: { subject: string; publicKey: string; privateKey: string };
  }
) => Promise<{ statusCode: number }>;

interface StoredVapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
  createdAt: string;
}

export class WebPushService {
  private readonly keyFile: string;
  private readonly transport: WebPushTransport;
  private vapid: StoredVapidKeys | null = null;
  private initPromise: Promise<StoredVapidKeys> | null = null;
  private readonly sourceMode: 'env' | 'generated' | 'unknown' = 'unknown';
  private resolvedSource: 'env' | 'generated' = 'generated';

  constructor(options?: { dataDir?: string; transport?: WebPushTransport }) {
    const baseDir = options?.dataDir || path.resolve(process.cwd(), '.ayou-data');
    this.keyFile = path.join(baseDir, 'vapid.json');
    this.transport =
      options?.transport ||
      (async (subscription, payloadJson, sendOptions) => {
        const res = await webpush.sendNotification(subscription, payloadJson, sendOptions);
        return { statusCode: res.statusCode || 201 };
      });
    void this.sourceMode;
  }

  async ensureInitialized(): Promise<{ publicKey: string; subject: string; source: 'env' | 'generated' }> {
    if (!this.initPromise) {
      this.initPromise = this.loadOrGenerateVapidKeys();
    }
    const keys = await this.initPromise;
    return { publicKey: keys.publicKey, subject: keys.subject, source: this.resolvedSource };
  }

  private async loadOrGenerateVapidKeys(): Promise<StoredVapidKeys> {
    const envPub = (process.env.WEB_PUSH_VAPID_PUBLIC_KEY || process.env.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || '').trim();
    const envPriv = (process.env.WEB_PUSH_VAPID_PRIVATE_KEY || '').trim();
    const envSub = (process.env.WEB_PUSH_SUBJECT || 'mailto:notifications@ayearofus.app').trim();

    if (envPub && envPriv) {
      this.resolvedSource = 'env';
      this.vapid = {
        publicKey: envPub,
        privateKey: envPriv,
        subject: envSub.startsWith('mailto:') || envSub.startsWith('https://') ? envSub : 'mailto:notifications@ayearofus.app',
        createdAt: new Date().toISOString(),
      };
      return this.vapid;
    }

    await fs.mkdir(path.dirname(this.keyFile), { recursive: true });
    try {
      const raw = await fs.readFile(this.keyFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredVapidKeys>;
      if (parsed.publicKey && parsed.privateKey) {
        this.resolvedSource = 'generated';
        this.vapid = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject: parsed.subject || 'mailto:notifications@ayearofus.app',
          createdAt: parsed.createdAt || new Date().toISOString(),
        };
        return this.vapid;
      }
    } catch {
      // Generate fresh persisted VAPID pair for this deployment
    }

    const generated = webpush.generateVAPIDKeys();
    const stored: StoredVapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSub.startsWith('mailto:') || envSub.startsWith('https://') ? envSub : 'mailto:notifications@ayearofus.app',
      createdAt: new Date().toISOString(),
    };
    await fs.writeFile(this.keyFile, JSON.stringify(stored, null, 2), { mode: 0o600 });
    this.resolvedSource = 'generated';
    this.vapid = stored;
    return stored;
  }

  async getPublicKeyInfo(): Promise<{ configured: boolean; publicKey: string; subject: string; source: 'env' | 'generated' }> {
    const info = await this.ensureInitialized();
    return {
      configured: Boolean(info.publicKey),
      publicKey: info.publicKey,
      subject: info.subject,
      source: info.source,
    };
  }

  async sendNotification(
    sub: ParticipantPushSubscriptionRecord,
    payload: WebPushPayload,
    options?: { ttlSec?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high' }
  ): Promise<WebPushSendResult> {
    if (!sub.active) {
      return { ok: false, expired: true, statusCode: 410, error: 'Subscription is inactive.' };
    }
    if (!this.vapid) {
      await this.ensureInitialized();
    }
    if (!this.vapid) {
      return { ok: false, error: 'VAPID keys are not initialized.' };
    }

    const body = JSON.stringify({
      title: payload.title,
      body: payload.body,
      tag: payload.tag,
      url: payload.url || '/',
      eventId: payload.eventId,
      celebrationId: payload.celebrationId,
      milestone: payload.milestone,
      timestamp: payload.timestamp || Date.now(),
    });

    try {
      const res = await this.transport(
        {
          endpoint: sub.endpoint,
          expirationTime: sub.expirationTime ?? null,
          keys: sub.keys,
        },
        body,
        {
          TTL: options?.ttlSec ?? 3600 * 6,
          urgency: options?.urgency ?? 'high',
          vapidDetails: {
            subject: this.vapid.subject,
            publicKey: this.vapid.publicKey,
            privateKey: this.vapid.privateKey,
          },
        }
      );
      return { ok: true, statusCode: res.statusCode };
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: number })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : undefined;
      const expired = statusCode === 404 || statusCode === 410;
      const message = error instanceof Error ? error.message : 'Web Push delivery failed.';
      return {
        ok: false,
        statusCode,
        expired,
        error: message.slice(0, 300),
      };
    }
  }
}

export function isValidPushEndpointUrl(endpoint: unknown): boolean {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
