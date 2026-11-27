import { App } from '@capacitor/app';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type {
  GameNotification,
  ReliabilityStatus,
  ReliabilityTarget,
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

interface ReliabilityPlugin {
  status: () => Promise<ReliabilityStatus>;
  open: (options: { target: ReliabilityTarget }) => Promise<void>;
}

const Reliability = registerPlugin<ReliabilityPlugin>('Reliability');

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

/** The game notifications' Android channel: alerting, default sound. */
const GAME_CHANNEL = 'game';
/** Marks the app's scheduled game notifications among everything pending. */
const GAME_KIND = 'game';
/** The status-bar icon shared with the rest timer (res/drawable/ic_stat_system.xml). */
const SMALL_ICON = 'ic_stat_system';

async function scheduleGame(items: readonly GameNotification[]): Promise<void> {
  const wanted = new Set(items.map((item) => item.id));
  const { notifications: pending } = await LocalNotifications.getPending();
  const stale = pending.filter(
    (scheduled) =>
      (scheduled.extra as { kind?: string } | undefined)?.kind === GAME_KIND &&
      !wanted.has(scheduled.id),
  );
  if (stale.length > 0) {
    await LocalNotifications.cancel({ notifications: stale.map(({ id }) => ({ id })) });
  }
  if (items.length === 0) return;
  await LocalNotifications.createChannel({
    id: GAME_CHANNEL,
    name: items[0]?.channelName ?? GAME_CHANNEL,
    importance: 4,
    vibration: true,
  });
  // Same id = replaced in place, so re-planning never duplicates.
  await LocalNotifications.schedule({
    notifications: items.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      channelId: GAME_CHANNEL,
      smallIcon: SMALL_ICON,
      // Exact (USE_EXACT_ALARM) and allowed in Doze: a warning must be on time.
      schedule: { at: item.at, allowWhileIdle: true },
      extra: { kind: GAME_KIND, route: item.route },
    })),
  });
}

export const nativePlatform: Platform = {
  kind: 'native',
  notifications: {
    delivery: 'local',
    permission: async () => toStatus((await LocalNotifications.checkPermissions()).display),
    requestPermission: async () =>
      toStatus((await LocalNotifications.requestPermissions()).display),
    scheduleGame,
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
  reliability: {
    status: () => Reliability.status(),
    open: (target) => Reliability.open({ target }),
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
    // Rest notifications (the app's plugin) and game notifications
    // (local-notifications, which also keeps a tap that launched the app
    // until a listener registers).
    onRoute: (handler) => {
      const rest = unlistenLater(
        RestTimer.addListener('route', (event) => {
          handler(event.route);
        }),
      );
      const game = unlistenLater(
        LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
          const route = (action.notification.extra as { route?: unknown } | undefined)?.route;
          if (typeof route === 'string') handler(route);
        }),
      );
      return () => {
        rest();
        game();
      };
    },
  },
};
