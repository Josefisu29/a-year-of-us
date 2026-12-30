export type RemotePushResult = {
  subscription: PushSubscription;
  registeredWithSender: boolean;
  source?: 'env' | 'generated' | 'client-env';
};

export type RemotePushConfiguration = {
  vapidPublicKey: string;
  subscriptionEndpoint: string;
};

export type RemotePushServerStatus = {
  subscribed: boolean;
  activeCount: number;
  expiredCount: number;
  vapidConfigured: boolean;
  permission: NotificationPermission | 'unsupported';
  supported: boolean;
};

export function getRemotePushConfiguration(): RemotePushConfiguration {
  return {
    vapidPublicKey: (import.meta.env.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || '').trim(),
    subscriptionEndpoint: (import.meta.env.VITE_PUSH_SUBSCRIPTION_URL || '').trim(),
  };
}

export function isRemotePushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    typeof Notification !== 'undefined'
  );
}

function decodeVapidKey(value: string): Uint8Array {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function getValidatedEndpoint(value: string): string {
  const endpoint = new URL(value, window.location.origin);
  if (endpoint.protocol !== 'https:' && endpoint.origin !== window.location.origin) {
    throw new Error('The push registration endpoint must use HTTPS or the same origin.');
  }
  return endpoint.toString();
}

export async function fetchServerVapidPublicKey(): Promise<{
  configured: boolean;
  publicKey: string;
  source?: 'env' | 'generated' | 'client-env';
}> {
  const clientEnv = getRemotePushConfiguration().vapidPublicKey;
  try {
    const res = await fetch('/api/countdowns/push/vapid-key', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { configured?: boolean; publicKey?: string; source?: 'env' | 'generated' };
      if (data.configured && data.publicKey) {
        return { configured: true, publicKey: data.publicKey, source: data.source || 'generated' };
      }
    }
  } catch {
    // Fall back to client env if offline / serverless
  }
  if (clientEnv) {
    return { configured: true, publicKey: clientEnv, source: 'client-env' };
  }
  return { configured: false, publicKey: '' };
}

export async function getExistingRemotePushSubscription(): Promise<PushSubscription | null> {
  if (!isRemotePushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration ? registration.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

export async function getRemotePushServerStatus(participantId?: string): Promise<RemotePushServerStatus> {
  const supported = isRemotePushSupported();
  const permission: NotificationPermission | 'unsupported' =
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const vapid = await fetchServerVapidPublicKey();
  if (!participantId) {
    const localSub = await getExistingRemotePushSubscription();
    return {
      subscribed: Boolean(localSub),
      activeCount: localSub ? 1 : 0,
      expiredCount: 0,
      vapidConfigured: vapid.configured,
      permission,
      supported,
    };
  }
  try {
    const res = await fetch('/api/countdowns/push/status', {
      cache: 'no-store',
      headers: { 'X-Participant-Id': participantId },
    });
    if (res.ok) {
      const data = (await res.json()) as { subscribed: boolean; activeCount: number; expiredCount: number };
      return {
        ...data,
        vapidConfigured: vapid.configured,
        permission,
        supported,
      };
    }
  } catch {
    // Fall back to browser state
  }
  const localSub = await getExistingRemotePushSubscription();
  return {
    subscribed: Boolean(localSub),
    activeCount: localSub ? 1 : 0,
    expiredCount: 0,
    vapidConfigured: vapid.configured,
    permission,
    supported,
  };
}

export async function subscribeForRemotePush(participantId?: string): Promise<RemotePushResult> {
  if (!isRemotePushSupported()) {
    throw new Error(
      'Web Push requires a supported browser, an installed service worker and a secure HTTPS connection.'
    );
  }
  const config = getRemotePushConfiguration();
  const vapid = await fetchServerVapidPublicKey();
  if (!vapid.configured || !vapid.publicKey) {
    throw new Error('Remote push is not configured on this backend yet.');
  }

  if (Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error('Notification permission was denied. You will still receive all in-app reminders and celebration messages.');
    }
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(vapid.publicKey) as BufferSource,
    });
  }

  let registeredWithSender = false;

  // Register with built-in A Year of Us Express Web Push sender
  if (participantId) {
    const res = await fetch('/api/countdowns/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Participant-Id': participantId,
      },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Push server rejected subscription (HTTP ${res.status}).`);
    }
    registeredWithSender = true;
  } else if (config.subscriptionEndpoint) {
    const endpoint = getValidatedEndpoint(config.subscriptionEndpoint);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({
        application: 'a-year-of-us',
        version: 1,
        subscription: subscription.toJSON(),
        createdAt: new Date().toISOString(),
      }),
    });
    if (!response.ok) {
      throw new Error(`The push sender rejected this device registration (HTTP ${response.status}).`);
    }
    registeredWithSender = true;
  }

  return { subscription, registeredWithSender, source: vapid.source };
}

export async function unsubscribeFromRemotePush(participantId?: string): Promise<void> {
  const subscription = await getExistingRemotePushSubscription();
  if (!subscription) return;
  const config = getRemotePushConfiguration();

  if (participantId) {
    try {
      await fetch('/api/countdowns/push/unsubscribe', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-Participant-Id': participantId,
        },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
    } catch {
      // Proceed with local unsubscribe even if offline
    }
  } else if (config.subscriptionEndpoint) {
    try {
      await fetch(getValidatedEndpoint(config.subscriptionEndpoint), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ application: 'a-year-of-us', endpoint: subscription.endpoint }),
      });
    } catch {
      // Proceed with local unsubscribe
    }
  }

  await subscription.unsubscribe();
}

export async function exportRemotePushSubscription(): Promise<string | null> {
  const subscription = await getExistingRemotePushSubscription();
  if (!subscription) return null;
  return JSON.stringify(
    {
      format: 'a-year-of-us-web-push-subscription',
      version: 1,
      application: 'a-year-of-us',
      exportedAt: new Date().toISOString(),
      subscription: subscription.toJSON(),
    },
    null,
    2
  );
}
