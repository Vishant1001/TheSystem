import { z } from 'zod';
import { systemCopy } from '../../copy/system';
import { supabase } from '../../lib/supabase';
import { platform } from '../../platform';
import { deviceLabel } from './deviceLabel';
import {
  disableThisDevice,
  enableThisDevice,
  releaseOnSignOut,
  syncThisDevice,
  type DeviceRecord,
  type DeviceRecordStore,
  type PushLifecycleDeps,
  type PushServer,
  type ThisDevice,
} from './pushLifecycle';

/** The lifecycle wired to the real browser, Supabase and localStorage. */

export const PUSH_DEVICE_STORAGE_KEY = 'the-system.push-device';
/** Sign-out never waits longer than this for the server to drop the row. */
const SIGN_OUT_RELEASE_MS = 4000;

const recordSchema = z.object({ userId: z.string(), endpoint: z.string() });

const store: DeviceRecordStore = {
  read: (): DeviceRecord | null => {
    try {
      const raw = window.localStorage.getItem(PUSH_DEVICE_STORAGE_KEY);
      if (raw === null) return null;
      const parsed = recordSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      // Storage blocked or corrupt: behave as if this app never subscribed here.
      return null;
    }
  },
  write: (record) => {
    if (record === null) window.localStorage.removeItem(PUSH_DEVICE_STORAGE_KEY);
    else window.localStorage.setItem(PUSH_DEVICE_STORAGE_KEY, JSON.stringify(record));
  },
};

const server: PushServer = {
  register: async (subscription, label) => {
    const { error } = await supabase.rpc('register_push_subscription', {
      p_endpoint: subscription.endpoint,
      p_p256dh: subscription.p256dh,
      p_auth: subscription.auth,
      p_device_label: label,
    });
    if (error) throw error;
  },
  removeByEndpoint: async (endpoint) => {
    const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    if (error) throw error;
  },
};

function deps(): PushLifecycleDeps | null {
  if (platform.push.availability() !== 'available' || platform.push.serverKey === null) {
    return null;
  }
  return {
    browser: platform.push.browser,
    store,
    server,
    serverKey: platform.push.serverKey,
    deviceLabel: deviceLabel(navigator.userAgent, systemCopy.notificationSettings.unnamedDevice),
  };
}

const OFF: ThisDevice = { receiving: false };

/** Can this device hold a subscription right now (supported, configured, allowed)? */
export async function canReceiveHere(): Promise<boolean> {
  return deps() !== null && (await platform.notifications.permission()) === 'granted';
}

export async function enableHere(userId: string): Promise<ThisDevice> {
  const wired = deps();
  if (wired === null) throw new Error('PUSH_UNAVAILABLE');
  return enableThisDevice(wired, userId);
}

export async function syncHere(userId: string): Promise<ThisDevice> {
  const wired = deps();
  if (wired === null || !(await canReceiveHere())) return OFF;
  return syncThisDevice(wired, userId);
}

export async function disableHere(): Promise<ThisDevice> {
  const wired = deps();
  if (wired === null) return OFF;
  return disableThisDevice(wired);
}

/**
 * Called by signOut() before the session ends. Never blocks sign-out: it
 * gives up after a few seconds, and a failure only delays the row's removal
 * (the browser side is always ended, so send-push prunes it on its next 410).
 */
export async function releaseHereOnSignOut(): Promise<void> {
  const wired = deps();
  if (wired === null) return;
  const timeout = new Promise<void>((resolve) => {
    setTimeout(resolve, SIGN_OUT_RELEASE_MS);
  });
  await Promise.race([releaseOnSignOut(wired).catch(() => undefined), timeout]);
}
