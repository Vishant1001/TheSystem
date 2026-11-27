import { base64urlToBytes, bytesToBase64url } from './base64url';
import type { BrowserSubscription, PermissionStatus, Platform, PushAvailability } from './types';

/**
 * The web implementation (ADR-12). The service worker is the one vite-plugin-pwa
 * registers; in `npm run dev` there is none, so push reports PUSH_UNAVAILABLE
 * (use `npm run build` + `npm run preview` to try notifications locally).
 */

/** How long to wait for the service worker before giving up. */
const SERVICE_WORKER_WAIT_MS = 5000;

const serverKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim() ?? '';

function hasPushApi(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator
  );
}

function permission(): PermissionStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const value = Notification.permission;
  return value === 'default' ? 'prompt' : value;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<null>((resolve) => {
    setTimeout(() => {
      resolve(null);
    }, SERVICE_WORKER_WAIT_MS);
  });
  const ready = await Promise.race([navigator.serviceWorker.ready, timeout]);
  if (ready === null) throw new Error('PUSH_UNAVAILABLE');
  return ready;
}

function toBrowserSubscription(subscription: PushSubscription): BrowserSubscription {
  const key = (name: PushEncryptionKeyName) => {
    const buffer = subscription.getKey(name);
    return buffer === null ? '' : bytesToBase64url(new Uint8Array(buffer));
  };
  const appKey = subscription.options.applicationServerKey;
  return {
    endpoint: subscription.endpoint,
    p256dh: key('p256dh'),
    auth: key('auth'),
    serverKey: appKey === null ? null : bytesToBase64url(new Uint8Array(appKey)),
    unsubscribe: () => subscription.unsubscribe(),
  };
}

export const webPlatform: Platform = {
  kind: 'web',
  notifications: {
    delivery: 'web-push',
    scheduleGame: () => Promise.resolve(),
    permission: () => Promise.resolve(permission()),
    requestPermission: async () => {
      if (permission() === 'unsupported') return 'unsupported';
      await Notification.requestPermission();
      return permission();
    },
  },
  push: {
    availability: (): PushAvailability => {
      if (!hasPushApi()) return 'unsupported';
      return serverKey === '' ? 'not-configured' : 'available';
    },
    serverKey: serverKey === '' ? null : serverKey,
    browser: {
      current: async () => {
        const existing = await (await registration()).pushManager.getSubscription();
        return existing === null ? null : toBrowserSubscription(existing);
      },
      subscribe: async (key) => {
        const created = await (
          await registration()
        ).pushManager.subscribe({
          // Every push shows a notification (push-handlers.js); browsers require it.
          userVisibleOnly: true,
          applicationServerKey: base64urlToBytes(key),
        });
        return toBrowserSubscription(created);
      },
    },
  },
  // The PWA's rest timer is the in-app bar only (Web Push carries game
  // notifications); NativeRestTimerSync is mounted in the native app only.
  restTimer: {
    show: () => Promise.resolve(),
    clear: () => Promise.resolve(),
    current: () => Promise.resolve(null),
    onChange: () => () => undefined,
  },
  // Android-only: browsers have no alarm or battery settings for a site.
  reliability: {
    status: () => Promise.resolve(null),
    open: () => Promise.resolve(),
  },
  app: {
    // Browsers handle their own back button; push-handlers.js opens routes.
    onBackButton: () => () => undefined,
    exit: () => undefined,
    onRoute: () => () => undefined,
  },
};
