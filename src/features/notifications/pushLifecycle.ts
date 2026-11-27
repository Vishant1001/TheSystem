import type { BrowserSubscription, PushBrowser } from '../../platform';

/**
 * This browser's Web Push subscription over its whole life (N4): enable,
 * keep in sync (the browser may rotate or drop it), disable, and release it on
 * sign-out. Everything is injected, so the rules are tested without a browser
 * (pushLifecycle.test.ts).
 *
 * The record kept in the browser says which hunter this app subscribed the
 * browser for, and with which endpoint. It is what lets the app tell its own
 * subscription (keep, follow rotations) from a leftover one (drop).
 */
export interface DeviceRecord {
  userId: string;
  endpoint: string;
}

export interface DeviceRecordStore {
  read: () => DeviceRecord | null;
  write: (record: DeviceRecord | null) => void;
}

export interface PushServer {
  /** register_push_subscription: idempotent, moves the endpoint to the caller. */
  register: (subscription: BrowserSubscription, deviceLabel: string) => Promise<void>;
  /** Deletes the caller's row for this endpoint (RLS owner delete). */
  removeByEndpoint: (endpoint: string) => Promise<void>;
}

export interface PushLifecycleDeps {
  browser: PushBrowser;
  store: DeviceRecordStore;
  server: PushServer;
  /** The VAPID public key the subscription must be made with. */
  serverKey: string;
  deviceLabel: string;
}

export type ThisDevice = { receiving: true; endpoint: string } | { receiving: false };

const OFF: ThisDevice = { receiving: false };

/** A subscription made with another key cannot be used: drop it. */
async function usableSubscription(deps: PushLifecycleDeps): Promise<BrowserSubscription | null> {
  const existing = await deps.browser.current();
  if (existing === null) return null;
  if (existing.serverKey !== null && existing.serverKey !== deps.serverKey) {
    await existing.unsubscribe();
    return null;
  }
  return existing;
}

async function registerFor(
  deps: PushLifecycleDeps,
  userId: string,
  subscription: BrowserSubscription,
): Promise<ThisDevice> {
  await deps.server.register(subscription, deps.deviceLabel);
  deps.store.write({ userId, endpoint: subscription.endpoint });
  return { receiving: true, endpoint: subscription.endpoint };
}

/** The hunter switched this device on (permission already granted). */
export async function enableThisDevice(
  deps: PushLifecycleDeps,
  userId: string,
): Promise<ThisDevice> {
  const subscription =
    (await usableSubscription(deps)) ?? (await deps.browser.subscribe(deps.serverKey));
  return registerFor(deps, userId, subscription);
}

/**
 * On every app start with permission granted. Follows a rotated or dropped
 * subscription for the hunter who enabled it; a subscription the app did not
 * make for this hunter is a leftover and is dropped, so a browser never keeps
 * delivering one hunter's notifications to another.
 */
export async function syncThisDevice(deps: PushLifecycleDeps, userId: string): Promise<ThisDevice> {
  const record = deps.store.read();
  const existing = await usableSubscription(deps);

  if (record === null || record.userId !== userId) {
    if (existing !== null) await existing.unsubscribe();
    if (record !== null) deps.store.write(null);
    return OFF;
  }
  // Enabled by this hunter: re-subscribe if the browser dropped it, and
  // register again if the endpoint changed (rotation).
  const subscription = existing ?? (await deps.browser.subscribe(deps.serverKey));
  if (subscription.endpoint === record.endpoint && existing !== null) {
    return { receiving: true, endpoint: subscription.endpoint };
  }
  return registerFor(deps, userId, subscription);
}

/** The hunter switched this device off: no more pushes here. */
export async function disableThisDevice(deps: PushLifecycleDeps): Promise<ThisDevice> {
  const existing = await deps.browser.current();
  if (existing !== null) {
    await deps.server.removeByEndpoint(existing.endpoint);
    await existing.unsubscribe();
  }
  deps.store.write(null);
  return OFF;
}

/**
 * Before sign-out (N2 approval: the endpoint must not stay with the hunter
 * who leaves). The browser subscription is always ended, even if the server
 * cannot be reached: a dead endpoint answers 410 and send-push then deletes
 * the row. A server failure is rethrown after the browser side is done.
 */
export async function releaseOnSignOut(deps: PushLifecycleDeps): Promise<void> {
  const existing = await deps.browser.current();
  deps.store.write(null);
  if (existing === null) return;
  try {
    await deps.server.removeByEndpoint(existing.endpoint);
  } finally {
    await existing.unsubscribe();
  }
}
