export type RemotePushResult = {
  subscription: PushSubscription;
  registeredWithSender: boolean;
};

export type RemotePushConfiguration = {
  vapidPublicKey: string;
  subscriptionEndpoint: string;
};

export function getRemotePushConfiguration(): RemotePushConfiguration {
  return {
    vapidPublicKey: (import.meta.env.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || '').trim(),
    subscriptionEndpoint: (import.meta.env.VITE_PUSH_SUBSCRIPTION_URL || '').trim(),
  };
}

export function isRemotePushSupported(): boolean {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && typeof Notification !== 'undefined';
}

function decodeVapidKey(value: string): Uint8Array {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - normalised.length % 4) % 4);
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

export async function getExistingRemotePushSubscription(): Promise<PushSubscription | null> {
  if (!isRemotePushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration ? registration.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

export async function subscribeForRemotePush(): Promise<RemotePushResult> {
  if (!isRemotePushSupported()) {
    throw new Error('Web Push requires a supported browser, an installed service worker and a secure HTTPS connection.');
  }
  const config = getRemotePushConfiguration();
  if (!config.vapidPublicKey) {
    throw new Error('Remote push is not configured yet. Add VITE_WEB_PUSH_VAPID_PUBLIC_KEY to the deployment environment.');
  }
  if (Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notification permission was not granted.');
  }
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeVapidKey(config.vapidPublicKey) as BufferSource,
  });

  let registeredWithSender = false;
  if (config.subscriptionEndpoint) {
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
      throw new Error(`The push sender rejected this device registration (HTTP ${response.status}). The subscription remains on this device and can be exported.`);
    }
    registeredWithSender = true;
  }

  return { subscription, registeredWithSender };
}

export async function unsubscribeFromRemotePush(): Promise<void> {
  const subscription = await getExistingRemotePushSubscription();
  if (!subscription) return;
  const config = getRemotePushConfiguration();
  if (config.subscriptionEndpoint) {
    try {
      await fetch(getValidatedEndpoint(config.subscriptionEndpoint), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ application: 'a-year-of-us', endpoint: subscription.endpoint }),
      });
    } catch {
      // Local unsubscribe still proceeds; the server should expire inactive subscriptions.
    }
  }
  await subscription.unsubscribe();
}

export async function exportRemotePushSubscription(): Promise<string | null> {
  const subscription = await getExistingRemotePushSubscription();
  if (!subscription) return null;
  return JSON.stringify({
    format: 'a-year-of-us-web-push-subscription',
    version: 1,
    application: 'a-year-of-us',
    exportedAt: new Date().toISOString(),
    subscription: subscription.toJSON(),
  }, null, 2);
}
