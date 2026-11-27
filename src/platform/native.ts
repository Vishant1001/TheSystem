import { App } from '@capacitor/app';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type {
  NativeRestTimerRequest,
  NativeRestTimerState,
  PermissionStatus,
  Platform,
} from './types';

/**
 * The native Android implementation (ADR-12). The APK never registers a
 * service worker or a Web Push subscription (step 0): notifications are
 * local. The rest timer is the app's own plugin (android/.../resttimer).
 */

interface RestTimerPlugin {
  show: (request: NativeRestTimerRequest) => Promise<void>;
  clear: () => Promise<void>;
  current: () => Promise<{ timer: NativeRestTimerState | null }>;
  addListener: ((
    event: 'changed',
    handler: (event: { timer: NativeRestTimerState | null }) => void,
  ) => Promise<PluginListenerHandle>) &
    ((
      event: 'route',
      handler: (event: { route: string }) => void,
    ) => Promise<PluginListenerHandle>);
}

const RestTimer = registerPlugin<RestTimerPlugin>('RestTimer');

/** Android: "prompt-with-rationale" still means "ask", after the explanation. */
function toStatus(display: string): PermissionStatus {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'prompt';
}

/** Removes a listener once it is registered (registration is async). */
function unlistenLater(handle: Promise<PluginListenerHandle>): () => void {
  return () => {
    void handle.then((registered) => registered.remove());
  };
}

export const nativePlatform: Platform = {
  kind: 'native',
  notifications: {
    delivery: 'local',
    permission: async () => toStatus((await LocalNotifications.checkPermissions()).display),
    requestPermission: async () =>
      toStatus((await LocalNotifications.requestPermissions()).display),
  },
  push: {
    availability: () => 'unsupported',
    serverKey: null,
    browser: {
      current: () => Promise.resolve(null),
      subscribe: () => Promise.reject(new Error('PUSH_UNAVAILABLE')),
    },
  },
  restTimer: {
    show: (request) => RestTimer.show(request),
    clear: () => RestTimer.clear(),
    current: async () => (await RestTimer.current()).timer,
    onChange: (handler) =>
      unlistenLater(
        RestTimer.addListener('changed', (event) => {
          handler(event.timer);
        }),
      ),
  },
  app: {
    onBackButton: (handler) =>
      unlistenLater(
        App.addListener('backButton', (event) => {
          handler(event.canGoBack);
        }),
      ),
    exit: () => {
      void App.exitApp();
    },
    onRoute: (handler) =>
      unlistenLater(
        RestTimer.addListener('route', (event) => {
          handler(event.route);
        }),
      ),
  },
};
